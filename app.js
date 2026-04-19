// modules
const express = require("express");
const dotenv = require("dotenv");
const pg = require("pg");
const bodyParser = require("express");
const session = require("express-session");
const dbResponse = require("pg/lib/query");

// read global variables from config file
dotenv.config();
const PORT = process.env.PORT;

app = express();

app.use(bodyParser.urlencoded({ extended: false }));

// turn on serving static files (required for delivering css to client)
app.use(express.static("public"));

// session
app.use(session({
    secret: "this is a secret",
    cookie: { maxAge: 86400000 },
    resave: false,
    saveUninitialized: true,
}))


// configure template engine
app.set("views", "views");
app.set("view engine", "pug");

// connect database
const conString = process.env.DB_CON_STRING;
console.log(conString);
// configure connection
if(conString == undefined) {
    console.log("ERROR: enviroment variable DB_CON_STRING not set.");
    process.exit(1);
}

const dbConfig = {
    connectionString: conString,
    ssl: { rejectUnauthorized: false }
}

let dbClient = new pg.Client(dbConfig);
dbClient.connect();

// render views

app.get("/login", (req, res) => {
    res.render("login");
})

app.post("/login", async (req, res) => {
    let name = req.body.name;
    let password = req.body.password;

    try{
        const login_query = `SELECT name, password FROM users WHERE name = $1 AND password = $2`;
        const login_result = await dbClient.query(login_query, [name, password]);
        if (login_result.rows.length > 0) {
            console.log("Login successful:", login_result.rows[0]);
            req.session.user = name;
            const id_query= `SELECT user_id FROM users WHERE name = $1`;
            req.session.user_id = (await dbClient.query(id_query, [name])).rows[0]?.user_id;
            res.redirect("/dashboard");
        } else {
            res.render("login", {login_error: "Falsche Login-Daten."});
        }
    } catch (err) {
        console.error("Fehler: ", err);
    }
})

app.get("/logout", async (req, res) => {
    req.session.destroy(function(err){
        console.log("logout successfull");
    });
    res.redirect("/");
});

app.get('/', async (req, res) => {
    if (req.session.user !== undefined) {
        res.redirect("/dashboard");
    }
    else {
        await dbClient.query("SELECT post_id, users.user_id, text, name, profile_pic, others.created FROM others JOIN users ON users.user_id = others.user_id ORDER BY others.created DESC;",
            function (dbError, dbResponse) {
                res.render("landingpage", {others: dbResponse.rows});
            });
    }
});

app.get("/register", async (req, res) => {
    if (req.session.user !== undefined) {
        res.redirect("/dashboard");
    }
    else {
        res.render("register");
    }
})

app.post('/register', async (req, res) => {
    let name = req.body.name;
    let password = req.body.password;
    let birthday = req.body.birthday;

    if (name == null || birthday == null || password == null) {
        res.render('register', {register_error: "Fehler bei der Registrierung"});
    }
    try{
        const name_already_in_use = `SELECT name FROM users WHERE name = $1`
        const username_taken = await dbClient.query(name_already_in_use, [name]);
        if (username_taken.rows.length > 0) {
            res.render('register', {register_error: "Der gewählte Benutzername ist bereits vergeben."});
        }
        else{
            const add_new_user =  `INSERT INTO users (name, birthday, password, profile_pic) VALUES ($1, $2, $3, 'default')`
            await dbClient.query(add_new_user, [name, birthday, password]);
            res.redirect("/login");
        }
    } catch (err){
        console.log(err);
        res.render('register', {register_error: "Datenbankfehler"});
    }

});

app.get('/dashboard', async (req, res) => {
    if (req.session.user !== undefined) {
        let user_id = req.session.user_id;
        result = await dbClient.query("SELECT others.post_id, others.user_id, others.text, others.created, users.profile_pic, users.name FROM others INNER JOIN users ON others.user_id = users.user_id INNER join follows ON others.user_id = follows.followee where follows.follower = $1 ORDER by others.created DESC", [user_id]);
        let others = result.rows;
        res.render("dashboard", {others: others});
    }
    else {
        res.redirect("/login");
    }
});

app.get('/users', async (req, res) => {
    if (req.session.user !== undefined) {
        let user_id = req.session.user_id;
        await dbClient.query(`SELECT profile_pic, name, created, user_id, EXISTS (SELECT 1 FROM follows WHERE follower = $1 AND followee = users.user_id) as is_following FROM users WHERE user_id !=$1 ORDER BY name`, [user_id],
            function (dbError, dbResponse) {
                res.render("users", {users: dbResponse.rows});
            });
    }
    else {
        res.redirect("/login");
    }
});

app.get("/users/:id", async (req, res) => {
    if (req.session.user !== undefined) {
        let user_id = req.params.id;
        let result = await dbClient.query("SELECT * FROM users WHERE user_id=$1", [user_id]);

        if(result.rows.length == 0) {
            res.render("error", {error: "could not find user"});
            return
        }

        let user = result.rows[0];
        result = await dbClient.query("SELECT * FROM others WHERE user_id=$1", [user.user_id]);
        let others = result.rows;

        let follower_count_query = await dbClient.query(`SELECT COUNT(*) AS followers FROM follows WHERE followee = $1`,[user_id]);
        let follower_count = follower_count_query.rows[0].followers;

        let other_count = others.length;

        const following_count_query = await dbClient.query(`SELECT COUNT(*) AS followee FROM follows WHERE follower = $1`,[user_id]);
        let following_count = following_count_query.rows[0].followee;

        res.render("user_profile", {user: user, others: others, follower_count: follower_count, following_count: following_count, other_count: other_count});
    }
    else {
        res.redirect("/login");
    }
});

app.get("/myprofile", async (req, res) => {
    if (req.session.user !== undefined) {
        let user_id = req.session.user_id;
        res.redirect("/users/" + user_id);
    }
    else {
        res.redirect("/login");
    }
})

app.post("/follow", async (req, res) => {
    if(req.session.user !== undefined) {
        let user_id = req.session.user_id;
        let followee_id = req.body.action;

        const follow_user = `INSERT INTO follows (follower, followee) VALUES ($1, $2)`;
        await dbClient.query(follow_user, [user_id, followee_id]);
        res.redirect("/dashboard");

    }
    else {
        res.redirect("/login");
    }
});

app.post("/unfollow", async (req, res) => {
    if(req.session.user !== undefined) {
        let user_id = req.session.user_id;
        let followee_id = req.body.action;

        const unfollow_user = `DELETE FROM follows WHERE follower = $1 AND followee = $2`;
        await dbClient.query(unfollow_user, [user_id, followee_id]);
        res.redirect("/dashboard");
    }
    else {
        res.redirect("/login");
    }
});

app.get("/createOther", async (req, res) => {
    if (req.session.user !== undefined) {
        await dbClient.query("SELECT profile_pic, name, created, user_id FROM users ORDER BY name",
            function (dbError, dbResponse) {
                res.render("create_other", {users: dbResponse.rows});
            });
    }
    else {
        res.redirect("/login");
    }
});

app.post("/createOther", async (req, res) => {
    let other = req.body.text;
    if(other == null){
        res.render("create_other", {create_error: "Bitte gib einen Text für deinen Other ein."});
    }
    try {
        const createOther = `INSERT INTO others (user_id, text) VALUES ($1, $2)`;
        await dbClient.query(createOther, [req.session.user_id, other]);
        res.redirect("/dashboard");
    }catch(err) {
        res.render("create_other", {create_error: "Fehler Datenbank"});
    }
});

app.get("/search", async (req, res) => {
    if (req.session.user !== undefined) {
        let user_id = req.session.user_id;
        let search_result = req.query.search_name;
        console.log(search_result);
        dbClient.query(`SELECT profile_pic, name, created, user_id, EXISTS (SELECT 1 FROM follows WHERE follower = $1 AND followee = users.user_id) as is_following FROM users WHERE name LIKE '%' || $2 || '%'AND user_id !=$1 ORDER BY name`, [user_id, search_result],
            function (dbError, dbResponse) {
                res.render("users", {users: dbResponse.rows});
            });
    }
    else {
        res.redirect("/login");
    }
})


app.listen(PORT, function() {
  console.log(`OTHer is running and listening on port ${PORT}`);
});

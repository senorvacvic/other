// imports csv tables to database

const fs = require("fs");
const csvparser = require("csv-parse");
const pg = require("pg");
const dotenv = require("dotenv");
dotenv.config();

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

// delete users table if it already exists, then create new table
dbClient.query("DROP TABLE IF EXISTS users CASCADE");
dbClient.query("CREATE TABLE users (user_id SERIAL PRIMARY KEY, name VARCHAR NOT NULL, password VARCHAR NOT NULL, birthday TIMESTAMP, profile_pic VARCHAR NOT NULL, bio_text VARCHAR, created TIMESTAMP DEFAULT CURRENT_TIMESTAMP)");

// delete others table if it already exists, then create new table
dbClient.query("DROP TABLE IF EXISTS others");
dbClient.query("CREATE TABLE others (post_id SERIAL PRIMARY KEY, user_id INTEGER REFERENCES users (user_id), text VARCHAR NOT NULL, created TIMESTAMP DEFAULT CURRENT_TIMESTAMP)");

// delete follows table if it already exists, then create new table
dbClient.query("DROP TABLE IF EXISTS follows");
dbClient.query("CREATE TABLE follows (follower INT NOT NULL REFERENCES users, followee INT NOT NULL REFERENCES users, created TIMESTAMP NOT NULL DEFAULT NOW(), PRIMARY KEY(follower, followee))");

// import test data from users.csv and other.csv
const processFile = async () => {
    const users_parser = fs
        .createReadStream(__dirname+"/users.csv")
        .pipe(csvparser.parse())
    for await (const users_record of users_parser) {
        let user = [
            users_record[1],
            users_record[2],
            users_record[3],
            users_record[4],
            users_record[5],
            users_record[6]
    ]
        dbClient.query(`INSERT INTO users (name, password, birthday, profile_pic, bio_text, created) VALUES($1, $2, $3, $4, $5, $6)`, user);
    }
    const others_parser = fs
        .createReadStream(__dirname+"/others.csv")
        .pipe(csvparser.parse())
    for await (const others_record of others_parser) {
        let others = [
            others_record[1],
            others_record[2],
            others_record[3]
        ]
        dbClient.query(`INSERT INTO others (user_id, text, created) VALUES($1, $2, $3)`, others);
    }
};
(async () => {
    await processFile();
}) ();
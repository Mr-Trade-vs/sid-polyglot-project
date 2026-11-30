const session = require("express-session");
const { MongoStore } = require("connect-mongo");
const config = require("../config/env");
const { getMongoClient } = require("../db/mongo");

function createSessionMiddleware() {
    return session({
        name: "cineconecta.sid",
        secret: config.sessionSecret,
        store: MongoStore.create({
            client: getMongoClient(),
            dbName: config.mongo.database,
            collectionName: "app_sessions",
            ttl: config.sessionMaxAgeMs / 1000,
            autoRemove: "native"
        }),
        resave: false,
        saveUninitialized: false,
        rolling: true,
        cookie: {
            httpOnly: true,
            secure: config.nodeEnv === "production",
            sameSite: "lax",
            maxAge: config.sessionMaxAgeMs
        }
    });
}

module.exports = { createSessionMiddleware };


const { MongoClient } = require("mongodb");
const config = require("../config/env");

let client;
let database;
let connecting;

async function openMongoClient() {
    if (client) return client;
    if (!connecting) {
        connecting = (async () => {
            const nextClient = new MongoClient(config.mongo.uri, {
                serverSelectionTimeoutMS: 3000,
                appName: "cineconecta-app"
            });
            await nextClient.connect();
            client = nextClient;
            database = client.db(config.mongo.database);
            return client;
        })().finally(() => { connecting = undefined; });
    }
    return connecting;
}

async function openMongo() {
    await openMongoClient();
    return database;
}

function getMongoClient() {
    if (!client) throw new Error("MongoDB aún no está conectado");
    return client;
}

function getMongoDb() {
    if (!database) throw new Error("MongoDB aún no está conectado");
    return database;
}

async function pingMongo() {
    const db = await openMongo();
    await db.command({ ping: 1 });
    return true;
}

async function closeMongo() {
    if (client) {
        const activeClient = client;
        client = undefined;
        database = undefined;
        await activeClient.close();
    }
}

module.exports = { openMongo, openMongoClient, getMongoClient, getMongoDb, pingMongo, closeMongo };

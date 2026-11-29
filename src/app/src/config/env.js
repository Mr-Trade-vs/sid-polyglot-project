const path = require("node:path");
const dotenv = require("dotenv");

dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

function required(name) {
    const value = process.env[name]?.trim();
    if (!value) throw new Error(`Falta configurar la variable ${name} en el archivo .env`);
    return value;
}

const config = {
    nodeEnv: process.env.NODE_ENV || "development",
    port: Number.parseInt(process.env.APP_PORT || "3000", 10),
    appOrigin: process.env.APP_ORIGIN?.trim() || `http://localhost:${process.env.APP_PORT || "3000"}`,
    sessionSecret: required("SESSION_SECRET"),
    sessionMaxAgeMs: 8 * 60 * 60 * 1000,
    oracle: {
        user: required("ORACLE_USER"),
        password: required("ORACLE_PASSWORD"),
        connectString: required("ORACLE_DSN"),
        poolMin: Number.parseInt(process.env.ORACLE_POOL_MIN || "1", 10),
        poolMax: Number.parseInt(process.env.ORACLE_POOL_MAX || "5", 10),
        poolIncrement: Number.parseInt(process.env.ORACLE_POOL_INCREMENT || "1", 10)
    },
    mongo: { uri: required("MONGO_URI"), database: required("MONGO_DB") }
};

if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
    throw new Error("APP_PORT debe ser un puerto válido entre 1 y 65535");
}
if (config.sessionSecret.length < 32) {
    throw new Error("SESSION_SECRET debe tener al menos 32 caracteres aleatorios");
}
if (config.oracle.poolMin < 0 || config.oracle.poolMax < 1 || config.oracle.poolMin > config.oracle.poolMax) {
    throw new Error("La configuración del pool de Oracle no es válida");
}

module.exports = Object.freeze(config);


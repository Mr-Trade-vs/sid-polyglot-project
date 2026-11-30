const oracledb = require("oracledb");
const config = require("../config/env");

let pool;

async function openOraclePool() {
    if (!pool) {
        pool = await oracledb.createPool({
            user: config.oracle.user,
            password: config.oracle.password,
            connectString: config.oracle.connectString,
            poolMin: config.oracle.poolMin,
            poolMax: config.oracle.poolMax,
            poolIncrement: config.oracle.poolIncrement,
            poolAlias: "cineconecta"
        });
    }
    return pool;
}

async function getOracleConnection() {
    return (await openOraclePool()).getConnection();
}

async function pingOracle() {
    const connection = await getOracleConnection();
    try {
        await connection.execute("SELECT 1 FROM DUAL");
        return true;
    } finally {
        await connection.close();
    }
}

async function closeOraclePool() {
    if (pool) {
        const activePool = pool;
        pool = undefined;
        await activePool.close(10);
    }
}

module.exports = { openOraclePool, getOracleConnection, pingOracle, closeOraclePool };

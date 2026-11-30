const express = require("express");
const config = require("./config/env");
const { openOraclePool, pingOracle, closeOraclePool } = require("./db/oracle");
const { openMongo, pingMongo, closeMongo } = require("./db/mongo");
const { createSessionMiddleware } = require("./middleware/session");
const authRoutes = require("./routes/auth");
const clientRoutes = require("./routes/client");
const catalogRoutes = require("./routes/catalog");
const adminRoutes = require("./routes/admin");
const adminCatalogRoutes = require("./routes/catalog-admin");
const path = require("node:path");

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "32kb" }));

async function start() {
    const connections = await Promise.allSettled([openOraclePool(), openMongo()]);
    const failedConnection = connections.find((result) => result.status === "rejected");
    if (failedConnection) {
        await Promise.allSettled([closeOraclePool(), closeMongo()]);
        throw failedConnection.reason;
    }
    app.use(createSessionMiddleware());
    app.use(express.static(path.join(__dirname, "../public"), { extensions: ["html"] }));
    app.use((request, response, next) => {
        if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) {
            const origin = request.get("Origin");
            if (origin && origin !== config.appOrigin) {
                return response.status(403).json({ error: "Origen no permitido" });
            }
        }
        return next();
    });
    app.get("/health", async (_request, response) => {
        const [oracle, mongo] = await Promise.allSettled([pingOracle(), pingMongo()]);
        const services = {
            oracle: oracle.status === "fulfilled" ? "ok" : "unavailable",
            mongodb: mongo.status === "fulfilled" ? "ok" : "unavailable"
        };
        const healthy = Object.values(services).every((status) => status === "ok");
        response.status(healthy ? 200 : 503).json({ status: healthy ? "ok" : "unavailable", services });
    });
    app.use("/api/auth", authRoutes);
    app.use("/api/client", clientRoutes);
    app.use("/api/client", catalogRoutes);
    app.use("/api/admin/catalog", adminCatalogRoutes);
    app.use("/api/admin", adminRoutes);
    app.use((_request, response) => response.status(404).json({ error: "Ruta no encontrada" }));
    app.use((error, _request, response, _next) => {
        console.error("Error de solicitud:", error.message);
        response.status(503).json({ error: "No fue posible completar la operación" });
    });
    return app.listen(config.port, () => {
        console.log(`CineConecta disponible en http://localhost:${config.port}`);
    });
}

let server;
let shuttingDown = false;

async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Cerrando la aplicación (${signal})...`);
    if (server) await new Promise((resolve) => server.close(resolve));
    await Promise.allSettled([closeOraclePool(), closeMongo()]);
}

process.once("SIGINT", () => shutdown("SIGINT").finally(() => process.exit(0)));
process.once("SIGTERM", () => shutdown("SIGTERM").finally(() => process.exit(0)));

start()
    .then((activeServer) => { server = activeServer; })
    .catch(async (error) => {
        console.error("No se pudo iniciar CineConecta:", error.message);
        await shutdown("startup-error");
        process.exitCode = 1;
    });

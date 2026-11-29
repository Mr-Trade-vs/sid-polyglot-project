const express = require("express");
const rateLimit = require("express-rate-limit");
const oracledb = require("oracledb");
const config = require("../config/env");
const { getOracleConnection } = require("../db/oracle");
const { getMongoDb } = require("../db/mongo");
const { hashPassword, verifyPassword } = require("../auth/passwords");
const { requireAuthenticated } = require("../middleware/authorization");

const router = express.Router();
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 15,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Demasiados intentos. Intenta de nuevo más tarde." }
});

function normalizeEmail(value) {
    if (typeof value !== "string") return null;
    const email = value.trim().toLowerCase();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) return null;
    return email;
}

function passwordValue(value) {
    return typeof value === "string" && value.length >= 1 && value.length <= 128 ? value : null;
}

function validFullName(value) {
    return typeof value === "string" && value.trim().length >= 1 && value.trim().length <= 150;
}

function regenerateSession(request) {
    return new Promise((resolve, reject) => {
        request.session.regenerate((error) => error ? reject(error) : resolve());
    });
}

function saveSession(request) {
    return new Promise((resolve, reject) => {
        request.session.save((error) => error ? reject(error) : resolve());
    });
}

async function establishSession(request, principal) {
    await regenerateSession(request);
    request.session.principal = principal;
    await saveSession(request);
}

router.post("/register", loginLimiter, async (request, response) => {
    const email = normalizeEmail(request.body?.email);
    const fullName = request.body?.full_name;
    const password = passwordValue(request.body?.password);

    if (!email || !validFullName(fullName) || !password || password.length < 10) {
        return response.status(400).json({
            error: "Indica nombre, correo válido y una contraseña de al menos 10 caracteres (máximo 128)"
        });
    }

    const name = fullName.trim();
    const passwordHash = await hashPassword(password);
    let connection;
    let committed = false;
    try {
        connection = await getOracleConnection();
        const result = await connection.execute(
            `INSERT INTO accounts (full_name, email, password_hash, created_at)
             VALUES (:fullName, :email, :passwordHash, CAST(SYS_EXTRACT_UTC(SYSTIMESTAMP) AS TIMESTAMP))
             RETURNING account_id INTO :accountId`,
            {
                fullName: name,
                email,
                passwordHash,
                accountId: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER }
            }
        );
        const accountId = Number(result.outBinds.accountId[0]);
        await connection.commit();
        committed = true;
        await establishSession(request, { role: "client", id: accountId, name });
        return response.status(201).json({ user: { id: accountId, role: "client", name, email } });
    } catch (error) {
        if (connection && !committed) await connection.rollback();
        if (error.errorNum === 1) {
            return response.status(409).json({ error: "No fue posible registrar la cuenta con esos datos" });
        }
        throw error;
    } finally {
        if (connection) await connection.close();
    }
});

router.post("/client/login", loginLimiter, async (request, response) => {
    const email = normalizeEmail(request.body?.email);
    const password = passwordValue(request.body?.password);
    if (!email || !password) return response.status(400).json({ error: "Correo o contraseña inválidos" });

    let connection;
    try {
        connection = await getOracleConnection();
        const result = await connection.execute(
            `SELECT account_id, full_name, password_hash
             FROM accounts WHERE LOWER(email) = :email FETCH FIRST 1 ROWS ONLY`,
            { email },
            { outFormat: oracledb.OUT_FORMAT_OBJECT }
        );
        const account = result.rows[0];
        if (!account || !(await verifyPassword(password, account.PASSWORD_HASH))) {
            return response.status(401).json({ error: "Correo o contraseña incorrectos" });
        }
        const accountId = Number(account.ACCOUNT_ID);
        await establishSession(request, { role: "client", id: accountId, name: account.FULL_NAME });
        return response.json({ user: { id: accountId, role: "client", name: account.FULL_NAME, email } });
    } finally {
        if (connection) await connection.close();
    }
});

router.post("/admin/login", loginLimiter, async (request, response) => {
    const email = normalizeEmail(request.body?.email);
    const password = passwordValue(request.body?.password);
    if (!email || !password) return response.status(400).json({ error: "Correo o contraseña inválidos" });

    const admin = await getMongoDb().collection("admin_users").findOne(
        { email, role: "admin", is_active: true },
        { projection: { name: 1, email: 1, password_hash: 1, role: 1 } }
    );
    if (!admin || !(await verifyPassword(password, admin.password_hash))) {
        return response.status(401).json({ error: "Correo o contraseña incorrectos" });
    }
    const id = admin._id.toHexString();
    await establishSession(request, { role: "admin", id, name: admin.name });
    return response.json({ user: { id, role: "admin", name: admin.name, email: admin.email } });
});

router.get("/me", requireAuthenticated, (request, response) => {
    const principal = request.auth;
    const user = principal.role === "admin"
        ? { id: principal.adminId, role: principal.role, name: principal.displayName, email: principal.email }
        : { id: principal.accountId, role: principal.role, name: principal.displayName };
    return response.json({ user });
});

router.post("/logout", (request, response, next) => {
    if (!request.session) return response.status(204).end();
    request.session.destroy((error) => {
        if (error) return next(error);
        response.clearCookie("cineconecta.sid", {
            httpOnly: true,
            secure: config.nodeEnv === "production",
            sameSite: "lax",
            path: "/"
        });
        return response.status(204).end();
    });
});

module.exports = router;

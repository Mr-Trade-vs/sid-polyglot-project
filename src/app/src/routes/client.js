const crypto = require("node:crypto");
const express = require("express");
const oracledb = require("oracledb");
const { getOracleConnection } = require("../db/oracle");
const { requireClient, requireOwnedProfile } = require("../middleware/authorization");

const router = express.Router();
const allowedAgeRatings = new Set([0, 7, 12, 15, 18]);

router.use(requireClient);

function positiveInteger(value) {
    if (typeof value !== "number" && typeof value !== "string") return null;
    if (typeof value === "string" && !/^\d+$/.test(value)) return null;
    const number = Number(value);
    return Number.isSafeInteger(number) && number > 0 ? number : null;
}

function validName(value) {
    return typeof value === "string" && value.trim().length > 0 && value.trim().length <= 60;
}

function parseAgeRating(value) {
    if (typeof value !== "number" && (typeof value !== "string" || !/^\d+$/.test(value))) return null;
    const rating = Number(value);
    return Number.isInteger(rating) && allowedAgeRatings.has(rating) ? rating : null;
}

function businessError(error, response) {
    const number = Number(error.errorNum);
    const cases = {
        20002: [409, "La cuenta tiene una suscripción incompatible con el período solicitado"],
        20003: [409, "Desactiva perfiles hasta cumplir el máximo del plan"],
        20004: [402, "El pago fue rechazado; no se creó la suscripción"],
        20005: [403, "Se requiere una suscripción vigente"],
        20006: [409, "Se alcanzó el máximo de perfiles activos del plan"],
        20007: [400, "El estado del perfil no es válido"],
        1: [409, "Ya existe un registro con esos datos"],
        1403: [404, "No se encontró el plan o perfil solicitado"]
    };
    const match = cases[number];
    if (!match) return false;
    response.status(match[0]).json({ error: match[1] });
    return true;
}

async function withConnection(operation) {
    const connection = await getOracleConnection();
    try {
        return await operation(connection);
    } finally {
        await connection.close();
    }
}

router.get("/plans", async (_request, response) => {
    const plans = await withConnection(async (connection) => {
        const result = await connection.execute(
            `SELECT plan_id, name, price, max_profiles
             FROM plans ORDER BY price, plan_id`,
            {},
            { outFormat: oracledb.OUT_FORMAT_OBJECT }
        );
        return result.rows.map((row) => ({
            plan_id: Number(row.PLAN_ID),
            name: row.NAME,
            price: Number(row.PRICE),
            max_profiles: Number(row.MAX_PROFILES)
        }));
    });
    return response.json({ plans });
});

router.get("/subscriptions", async (request, response) => {
    const subscriptions = await withConnection(async (connection) => {
        const result = await connection.execute(
            `SELECT s.subscription_id, s.plan_id, pl.name AS plan_name,
                    pl.price AS plan_price, s.starts_at, s.ends_at,
                    CASE
                      WHEN s.starts_at <= CAST(SYS_EXTRACT_UTC(SYSTIMESTAMP) AS TIMESTAMP)
                       AND CAST(SYS_EXTRACT_UTC(SYSTIMESTAMP) AS TIMESTAMP) < s.ends_at
                      THEN 'current'
                      WHEN s.ends_at <= CAST(SYS_EXTRACT_UTC(SYSTIMESTAMP) AS TIMESTAMP)
                      THEN 'expired'
                      ELSE 'upcoming'
                    END AS status,
                    py.payment_id, py.paid_at, py.amount, py.reference
             FROM subscriptions s
             JOIN plans pl ON pl.plan_id = s.plan_id
             LEFT JOIN payments py ON py.subscription_id = s.subscription_id
             WHERE s.account_id = :accountId
             ORDER BY s.starts_at DESC, s.subscription_id DESC`,
            { accountId: request.auth.accountId },
            { outFormat: oracledb.OUT_FORMAT_OBJECT }
        );
        return result.rows.map((row) => ({
            subscription_id: Number(row.SUBSCRIPTION_ID),
            plan_id: Number(row.PLAN_ID),
            plan_name: row.PLAN_NAME,
            plan_price: Number(row.PLAN_PRICE),
            starts_at: row.STARTS_AT,
            ends_at: row.ENDS_AT,
            status: row.STATUS,
            payment: row.PAYMENT_ID == null ? null : {
                payment_id: Number(row.PAYMENT_ID),
                paid_at: row.PAID_AT,
                amount: Number(row.AMOUNT),
                reference: row.REFERENCE
            }
        }));
    });
    return response.json({ subscriptions });
});

router.post("/subscriptions", async (request, response) => {
    const planId = positiveInteger(request.body?.plan_id);
    const approved = request.body?.payment_approved;
    if (!planId || typeof approved !== "boolean") {
        return response.status(400).json({
            error: "Indica un plan_id válido y payment_approved como true o false"
        });
    }

    const reference = `CINE-${crypto.randomUUID()}`;
    let connection;
    try {
        connection = await getOracleConnection();
        const result = await connection.execute(
            `BEGIN
               contract_subscription(
                 p_account_id => :accountId,
                 p_plan_id => :planId,
                 p_payment_approved => :paymentApproved,
                 p_reference => :reference,
                 p_subscription_id => :subscriptionId
               );
             END;`,
            {
                accountId: request.auth.accountId,
                planId,
                paymentApproved: approved ? 1 : 0,
                reference,
                subscriptionId: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER }
            }
        );
        const subscriptionId = Number(result.outBinds.subscriptionId[0]);
        await connection.commit();
        return response.status(201).json({
            subscription_id: subscriptionId,
            payment_reference: reference,
            message: "Pago aprobado y suscripción registrada"
        });
    } catch (error) {
        if (connection) await connection.rollback();
        if (businessError(error, response)) return;
        throw error;
    } finally {
        if (connection) await connection.close();
    }
});

router.get("/profiles", async (request, response) => {
    const profiles = await withConnection(async (connection) => {
        const result = await connection.execute(
            `SELECT profile_id, name, max_age_rating, is_active
             FROM profiles WHERE account_id = :accountId
             ORDER BY is_active DESC, profile_id`,
            { accountId: request.auth.accountId },
            { outFormat: oracledb.OUT_FORMAT_OBJECT }
        );
        return result.rows.map((row) => ({
            profile_id: Number(row.PROFILE_ID),
            name: row.NAME,
            max_age_rating: Number(row.MAX_AGE_RATING),
            is_active: row.IS_ACTIVE === "1"
        }));
    });
    return response.json({ profiles });
});

router.post("/profiles", async (request, response) => {
    const name = request.body?.name;
    const maxAgeRating = parseAgeRating(request.body?.max_age_rating);
    if (!validName(name) || maxAgeRating === null) {
        return response.status(400).json({
            error: "Indica un nombre de hasta 60 caracteres y una clasificación 0, 7, 12, 15 o 18"
        });
    }

    let connection;
    try {
        connection = await getOracleConnection();
        const result = await connection.execute(
            `BEGIN
               create_profile(
                 p_account_id => :accountId,
                 p_name => :name,
                 p_max_age => :maxAgeRating,
                 p_profile_id => :profileId
               );
             END;`,
            {
                accountId: request.auth.accountId,
                name: name.trim(),
                maxAgeRating,
                profileId: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER }
            }
        );
        const profileId = Number(result.outBinds.profileId[0]);
        await connection.commit();
        return response.status(201).json({
            profile: { profile_id: profileId, name: name.trim(), max_age_rating: maxAgeRating, is_active: true }
        });
    } catch (error) {
        if (connection) await connection.rollback();
        if (businessError(error, response)) return;
        throw error;
    } finally {
        if (connection) await connection.close();
    }
});

router.patch("/profiles/:profileId", requireOwnedProfile, async (request, response) => {
    const name = request.body?.name;
    const maxAgeRating = parseAgeRating(request.body?.max_age_rating);
    if (!validName(name) || maxAgeRating === null) {
        return response.status(400).json({
            error: "Indica un nombre de hasta 60 caracteres y una clasificación 0, 7, 12, 15 o 18"
        });
    }

    try {
        await withConnection(async (connection) => {
            await connection.execute(
                `UPDATE profiles
                 SET name = :name, max_age_rating = :maxAgeRating
                 WHERE profile_id = :profileId AND account_id = :accountId`,
                {
                    name: name.trim(),
                    maxAgeRating,
                    profileId: request.profile.profileId,
                    accountId: request.auth.accountId
                }
            );
            await connection.commit();
        });
        return response.json({
            profile: { ...request.profile, name: name.trim(), maxAgeRating }
        });
    } catch (error) {
        if (businessError(error, response)) return;
        throw error;
    }
});

router.patch("/profiles/:profileId/status", requireOwnedProfile, async (request, response) => {
    const active = request.body?.is_active;
    if (typeof active !== "boolean") {
        return response.status(400).json({ error: "is_active debe ser true o false" });
    }

    let connection;
    try {
        connection = await getOracleConnection();
        await connection.execute(
            `BEGIN
               set_profile_active(
                 p_account_id => :accountId,
                 p_profile_id => :profileId,
                 p_active => :active
               );
             END;`,
            {
                accountId: request.auth.accountId,
                profileId: request.profile.profileId,
                active: active ? "1" : "0"
            }
        );
        await connection.commit();
        return response.json({ profile_id: request.profile.profileId, is_active: active });
    } catch (error) {
        if (connection) await connection.rollback();
        if (businessError(error, response)) return;
        throw error;
    } finally {
        if (connection) await connection.close();
    }
});

module.exports = router;



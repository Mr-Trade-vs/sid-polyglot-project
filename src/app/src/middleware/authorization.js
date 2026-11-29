const { ObjectId } = require("mongodb");
const { getOracleConnection } = require("../db/oracle");
const { getMongoDb } = require("../db/mongo");

function unauthorized(response) {
    return response.status(401).json({ error: "La sesión no es válida o ya expiró" });
}

function clearSession(request) {
    if (request.session) request.session.destroy(() => {});
}

async function requireClient(request, response, next) {
    const principal = request.session?.principal;
    if (!principal || principal.role !== "client" || !Number.isSafeInteger(principal.id)) {
        return unauthorized(response);
    }

    let connection;
    try {
        connection = await getOracleConnection();
        const result = await connection.execute(
            "SELECT account_id FROM accounts WHERE account_id = :accountId",
            { accountId: principal.id }
        );
        if (result.rows.length === 0) {
            clearSession(request);
            return unauthorized(response);
        }
        request.auth = { role: "client", accountId: principal.id, displayName: principal.name };
        return next();
    } catch (error) {
        return next(error);
    } finally {
        if (connection) await connection.close();
    }
}

async function requireOwnedProfile(request, response, next) {
    if (request.auth?.role !== "client" || !Number.isSafeInteger(request.auth.accountId)) {
        return unauthorized(response);
    }
    const rawId = request.params.profileId ?? request.body?.profile_id;
    const profileId = typeof rawId === "string" && /^\d+$/.test(rawId)
        ? Number(rawId)
        : rawId;
    if (!Number.isSafeInteger(profileId) || profileId < 1) {
        return response.status(400).json({ error: "Identificador de perfil inválido" });
    }

    let connection;
    try {
        connection = await getOracleConnection();
        const result = await connection.execute(
            `SELECT profile_id, name, max_age_rating, is_active
             FROM profiles
             WHERE profile_id = :profileId AND account_id = :accountId`,
            { profileId, accountId: request.auth.accountId },
            { outFormat: require("oracledb").OUT_FORMAT_OBJECT }
        );
        const profile = result.rows[0];
        if (!profile) return response.status(404).json({ error: "Perfil no encontrado" });
        request.profile = {
            profileId: Number(profile.PROFILE_ID),
            name: profile.NAME,
            maxAgeRating: Number(profile.MAX_AGE_RATING),
            isActive: profile.IS_ACTIVE === "1"
        };
        return next();
    } catch (error) {
        return next(error);
    } finally {
        if (connection) await connection.close();
    }
}

function requireActiveProfile(request, response, next) {
    if (!request.profile) return response.status(404).json({ error: "Perfil no encontrado" });
    if (!request.profile.isActive) return response.status(403).json({ error: "El perfil está inactivo" });
    return next();
}

async function requireCurrentSubscription(request, response, next) {
    if (!request.profile || !request.auth || request.auth.role !== "client") {
        return unauthorized(response);
    }
    let connection;
    try {
        connection = await getOracleConnection();
        const result = await connection.execute(
            `SELECT subscription_id, plan_id
             FROM subscriptions
             WHERE account_id = :accountId
               AND starts_at <= CAST(SYS_EXTRACT_UTC(SYSTIMESTAMP) AS TIMESTAMP)
               AND CAST(SYS_EXTRACT_UTC(SYSTIMESTAMP) AS TIMESTAMP) < ends_at
             ORDER BY starts_at DESC, subscription_id DESC
             FETCH FIRST 1 ROW ONLY`,
            { accountId: request.auth.accountId },
            { outFormat: require("oracledb").OUT_FORMAT_OBJECT }
        );
        const subscription = result.rows[0];
        if (!subscription) {
            return response.status(403).json({ error: "Se requiere una suscripción vigente" });
        }
        request.entitlement = {
            subscriptionId: Number(subscription.SUBSCRIPTION_ID),
            planId: Number(subscription.PLAN_ID)
        };
        return next();
    } catch (error) {
        return next(error);
    } finally {
        if (connection) await connection.close();
    }
}

async function requireAdmin(request, response, next) {
    const principal = request.session?.principal;
    if (!principal || principal.role !== "admin" || !/^[a-f\d]{24}$/i.test(principal.id || "")) {
        return unauthorized(response);
    }

    try {
        const admin = await getMongoDb().collection("admin_users").findOne(
            { _id: new ObjectId(principal.id), role: "admin", is_active: true },
            { projection: { name: 1, email: 1, role: 1 } }
        );
        if (!admin) {
            clearSession(request);
            return unauthorized(response);
        }
        request.auth = {
            role: "admin",
            adminId: admin._id.toHexString(),
            displayName: admin.name,
            email: admin.email
        };
        return next();
    } catch (error) {
        return next(error);
    }
}

async function requireAuthenticated(request, response, next) {
    const role = request.session?.principal?.role;
    if (role === "client") return requireClient(request, response, next);
    if (role === "admin") return requireAdmin(request, response, next);
    return unauthorized(response);
}

module.exports = {
    requireClient,
    requireOwnedProfile,
    requireActiveProfile,
    requireCurrentSubscription,
    requireAdmin,
    requireAuthenticated
};

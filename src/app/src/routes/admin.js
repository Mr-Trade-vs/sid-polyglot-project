const express = require("express");
const oracledb = require("oracledb");
const { getOracleConnection } = require("../db/oracle");
const { getMongoDb } = require("../db/mongo");
const { requireAdmin } = require("../middleware/authorization");

const router = express.Router();

router.use(requireAdmin);

function parseDateRange(query) {
    const fromValue = query.start_date;
    const toValue = query.end_date;
    if (typeof fromValue !== "string" || typeof toValue !== "string") {
        return { error: "Indica fecha inicial y fecha final" };
    }

    const datePattern = /^(\d{4})-(\d{2})-(\d{2})$/;
    const parseDate = (value) => {
        const match = datePattern.exec(value);
        if (!match) return null;
        const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
        if (
            date.getUTCFullYear() !== Number(match[1])
            || date.getUTCMonth() !== Number(match[2]) - 1
            || date.getUTCDate() !== Number(match[3])
        ) return null;
        return date;
    };

    const start = parseDate(fromValue);
    const end = parseDate(toValue);
    if (!start || !end) return { error: "Las fechas deben tener formato válido AAAA-MM-DD" };
    if (start > end) return { error: "La fecha inicial no puede ser posterior a la fecha final" };

    const endExclusive = new Date(end);
    endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
    return { start, endExclusive };
}

function csvValue(value) {
    const text = value == null ? "" : String(value);
    return /[",\r\n]/u.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function sendCsv(response, filename, headers, rows) {
    const lines = [
        headers.map(csvValue).join(","),
        ...rows.map((row) => row.map(csvValue).join(","))
    ];
    response.setHeader("Content-Type", "text/csv; charset=utf-8");
    response.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    return response.send(`\ufeff${lines.join("\r\n")}\r\n`);
}

async function revenueRows(start, endExclusive) {
    const connection = await getOracleConnection();
    try {
        const result = await connection.execute(
            `SELECT pl.plan_id,
                    pl.name,
                    COUNT(DISTINCT py.subscription_id) AS subscription_count,
                    COALESCE(SUM(py.amount), 0) AS total_amount
             FROM plans pl
             LEFT JOIN subscriptions s
               ON s.plan_id = pl.plan_id
             LEFT JOIN payments py
               ON py.subscription_id = s.subscription_id
              AND py.paid_at >= :startDate
              AND py.paid_at < :endDate
             GROUP BY pl.plan_id, pl.name
             ORDER BY pl.plan_id`,
            { startDate: start, endDate: endExclusive },
            { outFormat: oracledb.OUT_FORMAT_OBJECT }
        );
        return result.rows.map((row) => ({
            plan_id: Number(row.PLAN_ID),
            plan_name: row.NAME,
            subscription_count: Number(row.SUBSCRIPTION_COUNT),
            total_income: Number(row.TOTAL_AMOUNT)
        }));
    } finally {
        await connection.close();
    }
}

async function consumptionRows(start, endExclusive) {
    const pipeline = [
        { $match: { started_at: { $gte: start, $lt: endExclusive } } },
        { $match: { profile_id: { $ne: null } } },
        {
            $group: {
                _id: {
                    plan_id: "$plan_id",
                    content_type: "$content_type",
                    profile_id: "$profile_id"
                },
                seconds: { $sum: "$watched_sec" }
            }
        },
        {
            $group: {
                _id: {
                    plan_id: "$_id.plan_id",
                    content_type: "$_id.content_type"
                },
                seconds: { $sum: "$seconds" },
                profiles: { $sum: 1 }
            }
        },
        { $sort: { "_id.plan_id": 1, "_id.content_type": 1 } }
    ];
    const consumption = await getMongoDb().collection("playback_sessions").aggregate(pipeline).toArray();

    const connection = await getOracleConnection();
    let planNames = new Map();
    try {
        const result = await connection.execute(
            "SELECT plan_id, name FROM plans",
            {},
            { outFormat: oracledb.OUT_FORMAT_OBJECT }
        );
        planNames = new Map(result.rows.map((row) => [Number(row.PLAN_ID), row.NAME]));
    } finally {
        await connection.close();
    }

    return consumption.map((row) => {
        const planId = Number(row._id.plan_id);
        const seconds = Number(row.seconds);
        return {
            plan_id: planId,
            plan_name: planNames.get(planId) || null,
            content_type: row._id.content_type,
            watched_seconds: seconds,
            watched_minutes: seconds / 60,
            profile_count: Number(row.profiles)
        };
    });
}

router.get("/reports/revenue", async (request, response, next) => {
    const range = parseDateRange(request.query);
    if (range.error) return response.status(400).json({ error: range.error });
    try {
        const rows = await revenueRows(range.start, range.endExclusive);
        return response.json({ start_date: request.query.start_date, end_date: request.query.end_date, rows });
    } catch (error) {
        return next(error);
    }
});

router.get("/reports/revenue.csv", async (request, response, next) => {
    const range = parseDateRange(request.query);
    if (range.error) return response.status(400).json({ error: range.error });
    try {
        const rows = await revenueRows(range.start, range.endExclusive);
        return sendCsv(
            response,
            "ingresos-por-plan.csv",
            ["Plan", "Suscripciones adquiridas", "Total recaudado"],
            rows.map((row) => [row.plan_name, row.subscription_count, row.total_income])
        );
    } catch (error) {
        return next(error);
    }
});

router.get("/reports/consumption", async (request, response, next) => {
    const range = parseDateRange(request.query);
    if (range.error) return response.status(400).json({ error: range.error });
    try {
        const rows = await consumptionRows(range.start, range.endExclusive);
        return response.json({ start_date: request.query.start_date, end_date: request.query.end_date, rows });
    } catch (error) {
        return next(error);
    }
});

router.get("/reports/consumption.csv", async (request, response, next) => {
    const range = parseDateRange(request.query);
    if (range.error) return response.status(400).json({ error: range.error });
    try {
        const rows = await consumptionRows(range.start, range.endExclusive);
        return sendCsv(
            response,
            "consumo-por-plan.csv",
            ["Plan", "Tipo de contenido", "Minutos visualizados", "Perfiles distintos que iniciaron reproducciones"],
            rows.map((row) => [row.plan_name || `Plan ${row.plan_id}`, row.content_type, row.watched_minutes, row.profile_count])
        );
    } catch (error) {
        return next(error);
    }
});

module.exports = router;

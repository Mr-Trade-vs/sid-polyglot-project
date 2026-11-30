const express = require("express");
const { ObjectId } = require("mongodb");
const { getMongoDb } = require("../db/mongo");
const {
    requireClient, requireOwnedProfile, requireActiveProfile, requireCurrentSubscription
} = require("../middleware/authorization");

const router = express.Router();
const types = new Set(["movie", "series", "documentary"]);

router.use(requireClient);

function parseObjectId(value) {
    return typeof value === "string" && /^[a-f\d]{24}$/i.test(value) ? new ObjectId(value) : null;
}

function pageOptions(query) {
    const page = query.page === undefined ? 1 : Number(query.page);
    const limit = query.limit === undefined ? 20 : Number(query.limit);
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 50) return null;
    return { page, limit, skip: (page - 1) * limit };
}

function visibleContent(profile) {
    return { status: "published", age_rating: { $lte: profile.maxAgeRating } };
}

function seriesPiece(content, episodeId) {
    if (content.type !== "series") return episodeId == null;
    if (!episodeId) return false;
    return content.seasons?.some((season) => season.episodes?.some(
        (episode) => episode.episode_id.equals(episodeId)
    )) === true;
}

function durationFor(content, episodeId) {
    if (!episodeId) return content.duration_sec;
    for (const season of content.seasons || []) {
        const episode = season.episodes?.find((entry) => entry.episode_id.equals(episodeId));
        if (episode) return episode.duration_sec;
    }
    return null;
}

function playbackResponse(session) {
    return {
        session_id: session._id.toHexString(),
        content_id: session.content_id.toHexString(),
        episode_id: session.episode_id?.toHexString() || null,
        status: session.status,
        state: session.play_state || "playing",
        position_sec: session.last_position_sec,
        duration_sec: session.duration_sec,
        watched_sec: session.watched_sec,
        completed: session.completed
    };
}

// Every profile scoped endpoint checks the account/profile link in Oracle,
// the active flag, and a current subscription before reading/writing MongoDB.
router.use("/profiles/:profileId", requireOwnedProfile, requireActiveProfile, requireCurrentSubscription);

router.get("/profiles/:profileId/catalog", async (request, response) => {
    const page = pageOptions(request.query);
    if (!page) return response.status(400).json({ error: "Paginación inválida (limit máximo: 50)" });
    const filter = visibleContent(request.profile);
    const { q, type, genre, year, language } = request.query;
    if (q !== undefined) {
        if (typeof q !== "string" || q.trim().length < 2 || q.length > 100) return response.status(400).json({ error: "El texto de búsqueda debe tener entre 2 y 100 caracteres" });
        filter.$text = { $search: q.trim() };
    }
    if (type !== undefined) {
        if (!types.has(type)) return response.status(400).json({ error: "Tipo de contenido inválido" });
        filter.type = type;
    }
    if (genre !== undefined) {
        if (typeof genre !== "string" || !genre.trim() || genre.length > 60) return response.status(400).json({ error: "Género inválido" });
        filter.genres = genre.trim();
    }
    if (year !== undefined) {
        const parsedYear = Number(year);
        if (!Number.isInteger(parsedYear) || parsedYear < 1888 || parsedYear > new Date().getUTCFullYear() + 2) return response.status(400).json({ error: "Año inválido" });
        filter.release_year = parsedYear;
    }
    if (language !== undefined) {
        if (typeof language !== "string" || !/^[a-z]{2}(?:-[A-Z]{2})?$/i.test(language)) return response.status(400).json({ error: "Idioma inválido (usa un código como es o es-CO)" });
        const value = language.toLowerCase();
        filter.$and = [...(filter.$and || []), { $or: [{ audio_languages: value }, { subtitle_languages: value }] }];
    }
    const contents = getMongoDb().collection("contents");
    const [items, total] = await Promise.all([
        contents.find(filter, { projection: { seasons: 0, cast: 0, interviewees: 0, sources: 0 } })
            .sort({ release_year: -1, _id: 1 }).skip(page.skip).limit(page.limit).toArray(),
        contents.countDocuments(filter)
    ]);
    return response.json({ items, page: page.page, limit: page.limit, total });
});

router.get("/profiles/:profileId/catalog/:contentId", async (request, response) => {
    const contentId = parseObjectId(request.params.contentId);
    if (!contentId) return response.status(400).json({ error: "Identificador de contenido inválido" });
    const content = await getMongoDb().collection("contents").findOne({ _id: contentId, ...visibleContent(request.profile) });
    if (!content) return response.status(404).json({ error: "Contenido no disponible para este perfil" });
    return response.json({ content });
});

router.get("/profiles/:profileId/my-list", async (request, response) => {
    const { accountId } = request.auth;
    const profileId = request.profile.profileId;
    const items = await getMongoDb().collection("my_list_items").aggregate([
        { $match: { account_id: accountId, profile_id: profileId } },
        { $sort: { added_at: -1, _id: 1 } },
        { $lookup: { from: "contents", localField: "content_id", foreignField: "_id", as: "content" } },
        { $unwind: { path: "$content", preserveNullAndEmptyArrays: true } },
        { $set: { age_allowed: { $lte: ["$content.age_rating", request.profile.maxAgeRating] } } },
        { $project: {
            _id: 1, added_at: 1, content_id: 1,
            available: { $and: [
                { $eq: ["$content.status", "published"] },
                "$age_allowed"
            ] },
            content: { $cond: ["$age_allowed", {
                _id: "$content._id", type: "$content.type", title: "$content.title",
                synopsis: "$content.synopsis", release_year: "$content.release_year",
                genres: "$content.genres", age_rating: "$content.age_rating", cover_url: "$content.cover_url",
                status: "$content.status"
            }, null] }
        } }
    ]).toArray();
    return response.json({ items });
});

router.post("/profiles/:profileId/my-list", async (request, response) => {
    const contentId = parseObjectId(request.body?.content_id);
    if (!contentId) return response.status(400).json({ error: "content_id debe ser un ObjectId válido" });
    const content = await getMongoDb().collection("contents").findOne({ _id: contentId, ...visibleContent(request.profile) }, { projection: { _id: 1 } });
    if (!content) return response.status(404).json({ error: "Contenido no disponible para este perfil" });
    const now = new Date();
    const result = await getMongoDb().collection("my_list_items").updateOne(
        { account_id: request.auth.accountId, profile_id: request.profile.profileId, content_id: contentId },
        { $setOnInsert: { account_id: request.auth.accountId, profile_id: request.profile.profileId, content_id: contentId, added_at: now } },
        { upsert: true }
    );
    return response.status(result.upsertedCount ? 201 : 200).json({ content_id: contentId.toHexString(), added: true });
});

router.delete("/profiles/:profileId/my-list/:contentId", async (request, response) => {
    const contentId = parseObjectId(request.params.contentId);
    if (!contentId) return response.status(400).json({ error: "Identificador de contenido inválido" });
    const result = await getMongoDb().collection("my_list_items").deleteOne({
        account_id: request.auth.accountId, profile_id: request.profile.profileId, content_id: contentId
    });
    if (!result.deletedCount) return response.status(404).json({ error: "El contenido no estaba en Mi lista" });
    return response.status(204).end();
});

router.get("/profiles/:profileId/continue-watching", async (request, response) => {
    const items = await getMongoDb().collection("playback_progress").aggregate([
        { $match: { account_id: request.auth.accountId, profile_id: request.profile.profileId, completed: false } },
        { $sort: { updated_at: -1, _id: 1 } },
        { $lookup: { from: "contents", localField: "content_id", foreignField: "_id", as: "content" } },
        { $unwind: "$content" },
        { $match: { "content.status": "published", "content.age_rating": { $lte: request.profile.maxAgeRating } } },
        { $limit: 20 },
        { $project: {
            content_id: 1, content_type: 1, episode_id: 1, position_sec: 1, duration_sec: 1, updated_at: 1,
            content: { _id: "$content._id", type: "$content.type", title: "$content.title", cover_url: "$content.cover_url" }
        } }
    ]).toArray();
    return response.json({ items });
});

router.post("/profiles/:profileId/playback", async (request, response) => {
    const contentId = parseObjectId(request.body?.content_id);
    const episodeId = request.body?.episode_id == null ? null : parseObjectId(request.body.episode_id);
    if (!contentId || (request.body?.episode_id != null && !episodeId)) return response.status(400).json({ error: "Identificador de contenido o episodio inválido" });
    const db = getMongoDb();
    const content = await db.collection("contents").findOne({ _id: contentId, ...visibleContent(request.profile) });
    if (!content || !seriesPiece(content, episodeId)) return response.status(404).json({ error: "Contenido o episodio no disponible para este perfil" });
    const duration = durationFor(content, episodeId);
    if (!Number.isSafeInteger(duration) || duration < 1) return response.status(409).json({ error: "El contenido no tiene una duración válida" });
    const viewer = { account_id: request.auth.accountId, profile_id: request.profile.profileId, content_id: contentId, episode_id: episodeId };
    const previous = await db.collection("playback_progress").findOne(viewer);
    const startPosition = previous && !previous.completed ? Math.min(previous.position_sec, duration - 1) : 0;
    const now = new Date();
    const session = {
        ...viewer,
        content_type: content.type,
        duration_sec: duration,
        completed: false,
        subscription_id: request.entitlement.subscriptionId,
        plan_id: request.entitlement.planId,
        status: "open",
        play_state: "playing",
        started_at: now,
        last_event_at: now,
        ended_at: null,
        start_position_sec: startPosition,
        last_position_sec: startPosition,
        watched_sec: 0,
        end_reason: null
    };
    const inserted = await db.collection("playback_sessions").insertOne(session);
    session._id = inserted.insertedId;
    await db.collection("playback_progress").updateOne(
        viewer,
        {
            $set: { ...viewer, content_type: content.type, duration_sec: duration, completed: false, position_sec: startPosition, last_session_id: inserted.insertedId, updated_at: now }
        },
        { upsert: true }
    );
    return response.status(201).json({ session: playbackResponse(session) });
});

router.post("/profiles/:profileId/playback/:sessionId/events", async (request, response) => {
    const sessionId = parseObjectId(request.params.sessionId);
    const action = request.body?.action;
    const allowedActions = new Set(["pause", "resume", "tick", "advance", "finish", "exit"]);
    if (!sessionId || !allowedActions.has(action)) return response.status(400).json({ error: "Sesión o acción inválida" });
    const db = getMongoDb();
    const scope = { _id: sessionId, account_id: request.auth.accountId, profile_id: request.profile.profileId };
    const session = await db.collection("playback_sessions").findOne(scope);
    if (!session) return response.status(404).json({ error: "Sesión no encontrada" });
    if (session.status !== "open") return response.status(409).json({ error: "La sesión ya está cerrada" });
    const now = new Date(Math.max(Date.now(), session.last_event_at.getTime() + 1));
    const idleMs = now.getTime() - session.last_event_at.getTime();
    if (idleMs >= 5 * 60 * 1000) {
        const completed = session.completed || session.last_position_sec >= session.duration_sec * 0.9;
        await db.collection("playback_sessions").updateOne({ ...scope, status: "open", last_event_at: session.last_event_at }, {
            $set: { status: "closed", ended_at: session.last_event_at, end_reason: "timeout", completed, play_state: "paused" }
        });
        await db.collection("playback_progress").updateOne(
            { account_id: session.account_id, profile_id: session.profile_id, content_id: session.content_id, episode_id: session.episode_id, last_session_id: sessionId },
            { $set: { completed, updated_at: session.last_event_at } }
        );
        return response.status(409).json({ error: "La sesión se cerró por inactividad" });
    }

    let position = session.last_position_sec;
    let watched = session.watched_sec;
    let state = session.play_state || "playing";
    let status = "open";
    let reason = null;
    let completed = session.completed;
    const updates = { last_event_at: now };
    const elapsed = state === "playing" ? Math.max(0, Math.min(30, Math.floor(idleMs / 1000))) : 0;
    if (action === "pause") {
        watched += elapsed;
        position = Math.min(session.duration_sec, position + elapsed);
        state = "paused";
    }
    if (action === "resume") state = "playing";
    if (action === "tick") {
        if (state !== "playing") return response.status(409).json({ error: "No se acumula reproducción mientras está pausada" });
        watched += elapsed;
        position = Math.min(session.duration_sec, position + elapsed);
    }
    if (action === "advance") {
        if (typeof request.body?.position_sec !== "number" || !Number.isSafeInteger(request.body.position_sec) || request.body.position_sec < 0 || request.body.position_sec > session.duration_sec) {
            return response.status(400).json({ error: "position_sec debe estar entre cero y la duración" });
        }
        watched += elapsed;
        position = request.body.position_sec;
    }
    if (action === "finish") { watched += elapsed; position = session.duration_sec; completed = true; status = "closed"; reason = "finished"; }
    if (action === "exit") { watched += elapsed; position = Math.min(session.duration_sec, position + elapsed); status = "closed"; reason = "exit"; }
    if (position >= session.duration_sec * 0.9) completed = true;
    if (completed && status === "open") { status = "closed"; reason = "finished"; }
    Object.assign(updates, {
        last_position_sec: position, watched_sec: watched, play_state: state,
        completed, status, ended_at: status === "closed" ? now : null,
        end_reason: status === "closed" ? (reason || "finished") : null
    });
    const changed = await db.collection("playback_sessions").updateOne(
        { ...scope, status: "open", last_event_at: session.last_event_at },
        { $set: updates }
    );
    if (changed.modifiedCount !== 1) return response.status(409).json({ error: "La sesión cambió por otra solicitud; vuelve a consultar el progreso" });
    await db.collection("playback_progress").updateOne(
        { account_id: session.account_id, profile_id: session.profile_id, content_id: session.content_id, episode_id: session.episode_id, last_session_id: sessionId },
        { $set: { position_sec: position, completed, updated_at: now } }
    );
    return response.json({ session: playbackResponse({ ...session, ...updates, _id: sessionId }) });
});

module.exports = router;

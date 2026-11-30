const express = require("express");
const { ObjectId } = require("mongodb");
const { getMongoDb } = require("../db/mongo");
const { requireAdmin } = require("../middleware/authorization");

const router = express.Router();
const contentTypes = new Set(["movie", "series", "documentary"]);
const ageRatings = new Set([0, 7, 12, 15, 18]);

class ContentValidationError extends Error {}

function invalid(message) {
    throw new ContentValidationError(message);
}

function isRecord(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function text(value, field) {
    if (typeof value !== "string" || !value.trim()) invalid(`${field} es obligatorio`);
    return value.trim();
}

function integer(value, field, minimum = 0) {
    if (!Number.isSafeInteger(value) || value < minimum) invalid(`${field} debe ser un número entero válido`);
    return value;
}

function stringArray(value, field) {
    if (!Array.isArray(value) || value.some((item) => typeof item !== "string" || !item.trim())) {
        invalid(`${field} debe ser una lista de textos válidos`);
    }
    return value.map((item) => item.trim());
}

function objectArray(value, field, optionalProperty) {
    if (!Array.isArray(value)) invalid(`${field} debe ser una lista JSON`);
    return value.map((item, index) => {
        if (!isRecord(item)) invalid(`${field}[${index}] debe ser un objeto`);
        const normalized = { name: text(item.name, `${field}[${index}].name`) };
        if (item[optionalProperty] !== undefined) {
            normalized[optionalProperty] = text(item[optionalProperty], `${field}[${index}].${optionalProperty}`);
        }
        return normalized;
    });
}

function objectId(value, field) {
    if (value instanceof ObjectId) return value;
    if (typeof value === "string" && /^[a-f\d]{24}$/i.test(value)) return new ObjectId(value);
    invalid(`${field} no es un ObjectId válido`);
}

function normalizeSeasons(value) {
    if (!Array.isArray(value)) invalid("seasons debe ser una lista JSON");
    return value.map((season, seasonIndex) => {
        if (!isRecord(season)) invalid(`seasons[${seasonIndex}] debe ser un objeto`);
        if (!Array.isArray(season.episodes)) invalid(`seasons[${seasonIndex}].episodes debe ser una lista`);
        return {
            number: integer(season.number, `seasons[${seasonIndex}].number`, 1),
            description: text(season.description, `seasons[${seasonIndex}].description`),
            episodes: season.episodes.map((episode, episodeIndex) => {
                const field = `seasons[${seasonIndex}].episodes[${episodeIndex}]`;
                if (!isRecord(episode)) invalid(`${field} debe ser un objeto`);
                return {
                    episode_id: episode.episode_id === undefined
                        ? new ObjectId()
                        : objectId(episode.episode_id, `${field}.episode_id`),
                    number: integer(episode.number, `${field}.number`, 1),
                    title: text(episode.title, `${field}.title`),
                    synopsis: text(episode.synopsis, `${field}.synopsis`),
                    duration_sec: integer(episode.duration_sec, `${field}.duration_sec`, 1)
                };
            })
        };
    });
}

function normalizeContent(body) {
    if (!isRecord(body)) invalid("El contenido debe ser un objeto");
    if (!contentTypes.has(body.type)) invalid("El tipo debe ser movie, series o documentary");
    if (!ageRatings.has(body.age_rating)) invalid("La clasificación debe ser 0, 7, 12, 15 o 18");

    const genres = stringArray(body.genres, "genres");
    if (new Set(genres).size !== genres.length) invalid("genres no puede contener valores repetidos");

    const content = {
        type: body.type,
        title: text(body.title, "title"),
        synopsis: text(body.synopsis, "synopsis"),
        release_year: integer(body.release_year, "release_year", 1),
        genres,
        production_countries: stringArray(body.production_countries, "production_countries"),
        audio_languages: stringArray(body.audio_languages, "audio_languages"),
        subtitle_languages: stringArray(body.subtitle_languages, "subtitle_languages"),
        age_rating: body.age_rating,
        cover_url: text(body.cover_url, "cover_url")
    };

    if (body.duration_sec !== undefined) {
        content.duration_sec = integer(body.duration_sec, "duration_sec", 1);
    }
    if (body.directors !== undefined) content.directors = stringArray(body.directors, "directors");
    if (body.topics !== undefined) content.topics = stringArray(body.topics, "topics");
    if (body.cast !== undefined) content.cast = objectArray(body.cast, "cast", "character");
    if (body.interviewees !== undefined) content.interviewees = objectArray(body.interviewees, "interviewees", "role");
    if (body.sources !== undefined) content.sources = objectArray(body.sources, "sources", "kind");
    if (body.seasons !== undefined) content.seasons = normalizeSeasons(body.seasons);

    if (body.type === "movie" && (
        content.duration_sec === undefined || content.directors === undefined || content.cast === undefined
    )) invalid("Película requiere duration_sec, directors y cast");
    if (body.type === "documentary" && (
        content.duration_sec === undefined || content.directors === undefined || content.topics === undefined
    )) invalid("Documentary requiere duration_sec, directors y topics");
    if (body.type === "series" && content.seasons === undefined) invalid("Series requiere seasons");

    return content;
}

function parseId(value) {
    return typeof value === "string" && /^[a-f\d]{24}$/i.test(value) ? new ObjectId(value) : null;
}

function validationResponse(error, response) {
    if (!(error instanceof ContentValidationError)) return false;
    response.status(400).json({ error: error.message });
    return true;
}

router.use(requireAdmin);

router.get("/", async (_request, response) => {
    const contents = await getMongoDb().collection("contents")
        .find({})
        .sort({ title: 1, _id: 1 })
        .toArray();
    return response.json({ contents });
});

router.post("/", async (request, response, next) => {
    let content;
    try {
        content = normalizeContent(request.body);
    } catch (error) {
        if (validationResponse(error, response)) return;
        return next(error);
    }

    const now = new Date();
    const document = {
        ...content,
        status: "draft",
        created_at: now,
        updated_at: now,
        schema_version: 1
    };
    const result = await getMongoDb().collection("contents").insertOne(document);
    return response.status(201).json({ content: { ...document, _id: result.insertedId } });
});

router.get("/:contentId", async (request, response) => {
    const id = parseId(request.params.contentId);
    if (!id) return response.status(400).json({ error: "Identificador de contenido inválido" });
    const content = await getMongoDb().collection("contents").findOne({ _id: id });
    if (!content) return response.status(404).json({ error: "Contenido no encontrado" });
    return response.json({ content });
});

router.put("/:contentId", async (request, response, next) => {
    const id = parseId(request.params.contentId);
    if (!id) return response.status(400).json({ error: "Identificador de contenido inválido" });

    let content;
    try {
        content = normalizeContent(request.body);
    } catch (error) {
        if (validationResponse(error, response)) return;
        return next(error);
    }

    const collection = getMongoDb().collection("contents");
    const current = await collection.findOne({ _id: id }, { projection: { _id: 1 } });
    if (!current) return response.status(404).json({ error: "Contenido no encontrado" });

    await collection.updateOne({ _id: id }, { $set: { ...content, updated_at: new Date() } });
    const updated = await collection.findOne({ _id: id });
    return response.json({ content: updated });
});

router.patch("/:contentId/publish", async (request, response, next) => {
    const id = parseId(request.params.contentId);
    if (!id) return response.status(400).json({ error: "Identificador de contenido inválido" });
    const collection = getMongoDb().collection("contents");
    const content = await collection.findOne({ _id: id });
    if (!content) return response.status(404).json({ error: "Contenido no encontrado" });
    if (content.status === "published") return response.json({ content });

    try {
        normalizeContent(content);
    } catch (error) {
        if (validationResponse(error, response)) return;
        return next(error);
    }

    const now = new Date();
    await collection.updateOne(
        { _id: id },
        { $set: { status: "published", published_at: now, updated_at: now }, $unset: { retired_at: "" } }
    );
    return response.json({ content: await collection.findOne({ _id: id }) });
});

router.patch("/:contentId/retire", async (request, response) => {
    const id = parseId(request.params.contentId);
    if (!id) return response.status(400).json({ error: "Identificador de contenido inválido" });
    const collection = getMongoDb().collection("contents");
    const content = await collection.findOne({ _id: id });
    if (!content) return response.status(404).json({ error: "Contenido no encontrado" });
    if (content.status === "retired") return response.json({ content });

    const now = new Date();
    await collection.updateOne(
        { _id: id },
        { $set: { status: "retired", retired_at: now, updated_at: now } }
    );
    return response.json({ content: await collection.findOne({ _id: id }) });
});

module.exports = router;

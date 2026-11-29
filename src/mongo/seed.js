(() => {
    // Supply a hash for a test password in the format expected by the backend.
    // The standalone mongosh exposes process.env; Compass' embedded shell does not.
    const adminHash = (typeof process !== "undefined"
        ? process.env?.CINECONECTA_TEST_ADMIN_HASH
        : undefined) || globalThis.CINECONECTA_TEST_ADMIN_HASH;
    if (!adminHash || !/^\$(argon2id\$|2[aby]\$)/.test(adminHash)) {
        throw new Error("Define CINECONECTA_TEST_ADMIN_HASH (variable de entorno o globalThis en Compass) con un hash Argon2id o bcrypt de prueba.");
    }

    // Provisional Oracle IDs. Align these two records with the relational seed.
    const viewers = [
        { account_id: 310, profile_id: 1042, subscription_id: 5581, plan_id: 2 },
        { account_id: 311, profile_id: 1043, subscription_id: 5582, plan_id: 1 }
    ].map(record => Object.fromEntries(
        Object.entries(record).map(([key, value]) => [key, NumberInt(value)])
    ));

    const oid = (suffix) => ObjectId("6741a0f2c3b1e2a4d5f6" + suffix);
    const createdAt = ISODate("2026-11-01T13:00:00Z");
    const common = {
        synopsis: "Contenido ficticio para pruebas", release_year: NumberInt(2026),
        genres: ["Drama"], production_countries: ["CO"],
        audio_languages: ["es"], subtitle_languages: ["en"],
        cover_url: "https://example.org/cover.jpg", status: "published",
        created_at: createdAt, updated_at: createdAt, published_at: createdAt,
        schema_version: NumberInt(1)
    };
    const episode = {
        episode_id: oid("0101"), number: NumberInt(1), title: "Huellas",
        synopsis: "Un testigo cambia su versión", duration_sec: NumberInt(2940)
    };
    const movie = {
        ...common, _id: oid("0001"), type: "movie", title: "La última cosecha",
        age_rating: NumberInt(15), duration_sec: NumberInt(6420),
        directors: ["Marcela Ríos"], cast: [{ name: "Andrés Paz", character: "Julián" }]
    };
    const series = {
        ...common, _id: oid("0002"), type: "series", title: "Ríos de niebla",
        age_rating: NumberInt(12),
        seasons: [{ number: NumberInt(1), description: "La desaparición", episodes: [episode] }]
    };
    const documentary = {
        ...common, _id: oid("0003"), type: "documentary", title: "Voces del Pacífico",
        age_rating: NumberInt(7), duration_sec: NumberInt(5280),
        directors: ["Tomás Alonso"], topics: ["Música tradicional"]
    };

    const publicationDate = (daysAgo) => new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
    const extraMovies = [
        { id: "1001", title: "Mapa de ceniza", year: 2025, age: 12, duration: 5940, genres: ["Drama", "Misterio"], countries: ["CO"], audio: ["es"], subtitles: ["en", "es"], director: "Lucía Pardo" },
        { id: "1002", title: "Las luces de abril", year: 2026, age: 7, duration: 5520, genres: ["Romance", "Comedia"], countries: ["CO", "MX"], audio: ["es"], subtitles: ["en"], director: "Nicolás Vera" },
        { id: "1003", title: "Frecuencia fantasma", year: 2024, age: 15, duration: 6660, genres: ["Ciencia ficción", "Suspenso"], countries: ["CO"], audio: ["es", "en"], subtitles: ["es", "fr"], director: "Marina Sol" },
        { id: "1004", title: "La casa del viento", year: 2026, age: 0, duration: 4980, genres: ["Familia", "Aventura"], countries: ["CO"], audio: ["es"], subtitles: ["en", "pt"], director: "Samuel Ríos" },
        { id: "1005", title: "Aguas profundas", year: 2023, age: 18, duration: 7200, genres: ["Thriller", "Misterio"], countries: ["CO", "AR"], audio: ["es"], subtitles: ["en"], director: "Elena Cruz" },
        { id: "1006", title: "Un verano prestado", year: 2025, age: 12, duration: 5400, genres: ["Comedia", "Drama"], countries: ["CO"], audio: ["es", "pt"], subtitles: ["en"], director: "Tomás León" },
        { id: "1007", title: "El último faro", year: 2026, age: 7, duration: 5700, genres: ["Aventura", "Familia"], countries: ["CO", "ES"], audio: ["es"], subtitles: ["en", "fr"], director: "Andrea Gil" },
        { id: "1008", title: "Cartas a ninguna parte", year: 2022, age: 15, duration: 6180, genres: ["Drama", "Romance"], countries: ["CO"], audio: ["es"], subtitles: ["en"], director: "Julián Mora" },
        { id: "1009", title: "Código Quetzal", year: 2024, age: 12, duration: 6360, genres: ["Acción", "Aventura"], countries: ["CO", "MX"], audio: ["es", "en"], subtitles: ["es"], director: "Paula Navas" },
        { id: "1010", title: "Jardín de papel", year: 2021, age: 0, duration: 4620, genres: ["Animación", "Familia"], countries: ["CO"], audio: ["es"], subtitles: ["en", "it"], director: "Felipe Luna" },
        { id: "1011", title: "Noche de luciérnagas", year: 2025, age: 15, duration: 6060, genres: ["Fantasía", "Drama"], countries: ["CO", "CL"], audio: ["es"], subtitles: ["en", "pt"], director: "Sara Beltrán" },
        { id: "1012", title: "La ruta del cacao", year: 2020, age: 7, duration: 5100, genres: ["Historia", "Aventura"], countries: ["CO"], audio: ["es", "fr"], subtitles: ["en"], director: "Mateo Roldán" }
    ].map((item, index) => {
        const publishedAt = publicationDate(4 + index * 7);
        return {
            ...common,
            _id: oid(item.id), type: "movie", title: item.title,
            synopsis: `Película ficticia de ${item.genres.join(" y ").toLowerCase()} para probar el catálogo.`,
            release_year: NumberInt(item.year), genres: item.genres,
            production_countries: item.countries, audio_languages: item.audio,
            subtitle_languages: item.subtitles, age_rating: NumberInt(item.age),
            duration_sec: NumberInt(item.duration), directors: [item.director],
            cast: [{ name: `Reparto de ${item.title}`, character: "Protagonista" }],
            cover_url: `https://example.org/covers/${item.id}.jpg`,
            created_at: publishedAt, updated_at: publishedAt, published_at: publishedAt
        };
    });

    const extraSeries = [
        { id: "1021", episodeId: "2021", title: "Estación Boreal", year: 2026, age: 12, genres: ["Ciencia ficción", "Drama"], audio: ["es", "en"], subtitles: ["es", "fr"], director: "Inés Vega" },
        { id: "1022", episodeId: "2022", title: "Barrio de leyendas", year: 2025, age: 7, genres: ["Comedia", "Familia"], audio: ["es"], subtitles: ["en", "pt"], director: "David Solano" },
        { id: "1023", episodeId: "2023", title: "Turno de noche", year: 2024, age: 15, genres: ["Thriller", "Drama"], audio: ["es"], subtitles: ["en"], director: "Camila Reyes" },
        { id: "1024", episodeId: "2024", title: "Pequeños exploradores", year: 2026, age: 0, genres: ["Aventura", "Animación"], audio: ["es", "pt"], subtitles: ["en"], director: "Óscar Peña" },
        { id: "1025", episodeId: "2025", title: "La última entrevista", year: 2023, age: 18, genres: ["Misterio", "Suspenso"], audio: ["es", "en"], subtitles: ["es"], director: "Laura Mesa" },
        { id: "1026", episodeId: "2026", title: "Cocina de origen", year: 2025, age: 7, genres: ["Cultura", "Familia"], audio: ["es", "fr"], subtitles: ["en", "es"], director: "Santiago Ruiz" }
    ].map((item, index) => {
        const publishedAt = publicationDate(8 + index * 11);
        return {
            ...common,
            _id: oid(item.id), type: "series", title: item.title,
            synopsis: `Serie ficticia de ${item.genres.join(" y ").toLowerCase()} para probar catálogo y episodios.`,
            release_year: NumberInt(item.year), genres: item.genres,
            production_countries: ["CO"], audio_languages: item.audio,
            subtitle_languages: item.subtitles, age_rating: NumberInt(item.age),
            seasons: [{
                number: NumberInt(1), description: "Temporada de prueba",
                episodes: [
                    { episode_id: oid(item.episodeId), number: NumberInt(1), title: "Primer capítulo", synopsis: "Inicio de la historia.", duration_sec: NumberInt(2700) },
                    { episode_id: oid(String(Number(item.episodeId) + 100)), number: NumberInt(2), title: "Nuevas pistas", synopsis: "La historia continúa.", duration_sec: NumberInt(2820) }
                ]
            }],
            cover_url: `https://example.org/covers/${item.id}.jpg`,
            created_at: publishedAt, updated_at: publishedAt, published_at: publishedAt
        };
    });

    const extraDocumentaries = [
        { id: "1031", title: "Semillas del mañana", year: 2026, age: 0, duration: 4680, genres: ["Naturaleza", "Ciencia"], topics: ["Agricultura", "Biodiversidad"], audio: ["es"], subtitles: ["en", "pt"], director: "Daniela Campo" },
        { id: "1032", title: "El ritmo de la montaña", year: 2025, age: 7, duration: 5160, genres: ["Música", "Cultura"], topics: ["Música", "Comunidades"], audio: ["es", "pt"], subtitles: ["en"], director: "Rafael Pinto" },
        { id: "1033", title: "Océanos invisibles", year: 2024, age: 0, duration: 4920, genres: ["Naturaleza", "Ciencia"], topics: ["Océanos", "Conservación"], audio: ["en"], subtitles: ["es", "fr"], director: "Valentina Mar" },
        { id: "1034", title: "Voces de la frontera", year: 2026, age: 12, duration: 5340, genres: ["Historia", "Cultura"], topics: ["Migración", "Memoria"], audio: ["es"], subtitles: ["en", "pt"], director: "Miguel Ríos" },
        { id: "1035", title: "El juego de todos", year: 2023, age: 7, duration: 4800, genres: ["Deporte", "Historia"], topics: ["Fútbol", "Identidad"], audio: ["es", "en"], subtitles: ["es"], director: "Clara Torres" },
        { id: "1036", title: "Sabores de casa", year: 2022, age: 0, duration: 4500, genres: ["Cocina", "Cultura"], topics: ["Cocina", "Tradición"], audio: ["es", "it"], subtitles: ["en", "fr"], director: "Emilio Pardo" }
    ].map((item, index) => {
        const publishedAt = publicationDate(12 + index * 13);
        return {
            ...common,
            _id: oid(item.id), type: "documentary", title: item.title,
            synopsis: `Documental ficticio sobre ${item.topics.join(" y ").toLowerCase()}.`,
            release_year: NumberInt(item.year), genres: item.genres,
            production_countries: ["CO"], audio_languages: item.audio,
            subtitle_languages: item.subtitles, age_rating: NumberInt(item.age),
            duration_sec: NumberInt(item.duration), directors: [item.director], topics: item.topics,
            cover_url: `https://example.org/covers/${item.id}.jpg`,
            created_at: publishedAt, updated_at: publishedAt, published_at: publishedAt
        };
    });

    const fixtures = {
        contents: [movie, series, documentary, ...extraMovies, ...extraSeries, ...extraDocumentaries],
        my_list_items: [],
        playback_sessions: [],
        playback_progress: [],
        admin_users: [{
            _id: oid("0501"), email: "catalogo@cineconecta.example",
            name: "Administración de prueba", password_hash: adminHash,
            role: "admin", is_active: true, created_at: createdAt
        }]
    };
    const playbackCases = [
        { viewer: viewers[0], content: series, episode, position: 1800, watched: 1500 },
        { viewer: viewers[1], content: documentary, episode: null, position: 5280, watched: 5280 }
    ];
    for (const [index, sample] of playbackCases.entries()) {
        const { viewer, content, episode, position, watched } = sample;
        const { account_id, profile_id, subscription_id, plan_id } = viewer;
        const contentReference = { account_id, profile_id, content_id: content._id };
        const duration = (episode ?? content).duration_sec;
        const startedAt = ISODate("2026-11-12T01:00:00Z");
        const endedAt = new Date(startedAt.getTime() + position * 1000);
        const completed = position === Number(duration);
        const activity = {
            ...contentReference, content_type: content.type,
            episode_id: episode?.episode_id ?? null, duration_sec: duration, completed
        };
        const sessionId = oid("030" + index);

        fixtures.my_list_items.push({
            ...contentReference, _id: oid("020" + index), added_at: createdAt
        });
        fixtures.playback_sessions.push({
            ...activity, _id: sessionId, subscription_id, plan_id,
            status: "closed", started_at: startedAt, last_event_at: endedAt,
            ended_at: endedAt, start_position_sec: NumberInt(0),
            last_position_sec: NumberInt(position), watched_sec: NumberInt(watched),
            end_reason: completed ? "finished" : "exit"
        });
        fixtures.playback_progress.push({
            ...activity, _id: oid("040" + index), position_sec: NumberInt(position),
            last_session_id: sessionId, updated_at: endedAt
        });
    }

    // Run after collections.js and indexes.js. Repeating the seed avoids duplicate fixtures.
    for (const [name, documents] of Object.entries(fixtures)) {
        const collection = db.getCollection(name);
        const result = collection.bulkWrite(documents.map(({ _id, ...fields }) => ({
            updateOne: { filter: { _id }, update: { $setOnInsert: fields }, upsert: true }
        })));
        print(name + ": " + result.upsertedCount + " documentos nuevos.");
    }
})();

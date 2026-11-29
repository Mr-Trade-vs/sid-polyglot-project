# CineConecta - Índices de las consultas principales

Justificación de los índices de los dos motores. Las comparaciones antes y después están en [`doc/oracle/optimizacion.md`](oracle/optimizacion.md) y [`doc/mongodb/optimizacion.md`](mongodb/optimizacion.md).

## Oracle

Script: `src/sql/optimization/03_indices.sql` (más los índices que crean las llaves primarias y las restricciones únicas del modelo).

| Índice | Columnas | Consulta que sirve | Justificación |
|---|---|---|---|
| PK de cada tabla | id | Búsquedas por id | Lo crea la llave primaria |
| `UX_accounts_email_ci` | email sin distinguir mayúsculas | Registro y login | Correo único sin importar mayúsculas |
| `UX_profiles_name_ci` | cuenta + nombre sin distinguir mayúsculas | Crear o renombrar un perfil | Nombre único dentro de la cuenta |
| Único de `payments.subscription_id` | `subscription_id` | Pago de una suscripción | Exactamente un pago por suscripción |
| `ix_subs_account_period` | `account_id, ends_at, starts_at` | Suscripción vigente; validación de solapamientos en `contract_subscription` y en `trg_compound_subscriptions`; plan vigente al iniciar una sesión | Igualdad por cuenta y luego el rango de fechas. También indexa la FK, lo que evita bloqueos de tabla al modificar `accounts`. Medido en `doc/oracle/optimizacion.md` |
| `ix_subs_plan` | `plan_id` | Informe de ingresos por plan (join) | Indexa la FK y evita bloqueos de tabla al modificar `plans` |
| `ix_payments_paid_at` | `paid_at, subscription_id, amount` | Informe de ingresos con filtro de fechas | Rango por fecha de pago; con `subscription_id` y `amount` dentro del índice, el informe no necesita leer la tabla |
| `ix_profiles_account_active` | `account_id, is_active` | Contar los perfiles activos de una cuenta | Regla del máximo de perfiles del plan (`create_profile` y `contract_subscription`) |

## MongoDB

Script: `src/mongo/indexes.js`.

| Colección | Índice | Claves | Consulta que sirve |
|---|---|---|---|
| `contents` | `catalog_by_year` | `status, release_year: -1, _id` | Catálogo publicado sin filtros, paginado por año |
| `contents` | `catalog_by_type` | `status, type, release_year: -1, _id` | Filtro por tipo |
| `contents` | `catalog_by_genre` | `status, genres, release_year: -1, _id` | Filtro por género |
| `contents` | `catalog_by_audio` | `status, audio_languages, release_year: -1, _id` | Filtro por idioma de audio |
| `contents` | `catalog_by_subtitles` | `status, subtitle_languages, release_year: -1, _id` | Filtro por idioma de subtítulos |
| `contents` | `catalog_title_text` | `title` (texto, español) | Búsqueda por título |
| `my_list_items` | `list_unique_content` (único) | `profile_id, content_id` | Mi lista sin duplicados dentro de un perfil |
| `my_list_items` | `list_recent` | `profile_id, added_at: -1` | Mostrar Mi lista |
| `playback_sessions` | `sessions_consumption` | `started_at, plan_id, content_type, profile_id, watched_sec` | Informe de consumo por plan y tipo con filtro de fechas. Medido en `doc/mongodb/optimizacion.md` |
| `playback_sessions` | `sessions_history` | `profile_id, started_at: -1` | Historial de sesiones de un perfil |
| `playback_sessions` | `sessions_open_inactivity` (parcial, `status: "open"`) | `last_event_at` | Cerrar sesiones abiertas que quedaron inactivas |
| `playback_progress` | `progress_unique_piece` (único) | `profile_id, content_id, episode_id` | Un solo progreso por perfil y película, documental o episodio |
| `playback_progress` | `progress_continue_watching` | `profile_id, completed, updated_at: -1` | "Continuar viendo" ordenado por actividad reciente |
| `admin_users` | `admin_unique_email` (único) | `email` | Login de administradores |

Criterios aplicados en MongoDB:
- **Regla ESR** (igualdad, orden, rango): las igualdades van primero (`status`, `profile_id`), después el campo de orden y al final los rangos. Así el índice entrega los resultados ya ordenados y no hace falta un `SORT` en memoria.
- **Un solo campo arreglo por índice.** `genres`, `audio_languages` y `subtitle_languages` son arreglos, y MongoDB no permite dos arreglos en un mismo índice compuesto. Por eso hay un índice por filtro y no uno que los combine.
- **`_id` al final de los índices del catálogo**, para que la paginación tenga un orden estable aunque varios contenidos sean del mismo año.
- **Índice cubriente para el informe de consumo.** `sessions_consumption` incluye todos los campos que usa la agregación, así que no lee documentos (0 documentos examinados en la medición).

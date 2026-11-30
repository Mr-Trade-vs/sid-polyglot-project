# Aplicación CineConecta

Aplicación web en Node.js para integrar Oracle (cuentas, perfiles, planes, suscripciones y pagos) con MongoDB (catálogo, Mi lista y actividad). La interfaz estática se sirve desde la misma aplicación; no requiere un servidor web adicional.

## Requisitos y preparación de las bases

- Node.js 20 o superior y npm.
- Oracle accesible desde el equipo y MongoDB 5.0 o superior.
- Esquema Oracle creado y cargado. Usa un usuario con permisos para consultar las tablas y ejecutar los procedimientos que usa la aplicación. Si se usa un usuario de aplicación separado, el dueño del esquema debe adaptar y ejecutar `src/sql/permissions.sql`.
- Base MongoDB inicializada con validadores, índices y contenido de prueba, siguiendo los pasos de la sección “MongoDB” del README raíz.

La aplicación necesita que existan en Oracle `accounts`, `profiles`, `plans`, `subscriptions` y los procedimientos `contract_subscription`, `create_profile` y `set_profile_active`. MongoDB debe tener las colecciones `contents`, `my_list_items`, `playback_sessions`, `playback_progress` y `admin_users`.

## Configuración local

Desde la raíz del repositorio, copia `.env.example` a `.env` y edita el archivo solo en tu equipo. No compartas ni subas `.env`:

```powershell
Copy-Item .env.example .env
```

Completa `ORACLE_USER`, `ORACLE_PASSWORD` y `ORACLE_DSN` con los datos asignados para Oracle. `ORACLE_DSN` tiene el formato `host:puerto/servicio`, por ejemplo `172.16.0.103:1522/ESTUD` en la red interna del curso; desde fuera de esa red se debe usar el host externo que indique el curso.

Para MongoDB local, los valores suelen ser `MONGO_URI=mongodb://localhost:27017` y `MONGO_DB=cineconecta`. Si el servicio local no está iniciado, levántalo antes de arrancar la app. Para Atlas, usa la URI provista para el proyecto, sin publicarla.

Genera un secreto aleatorio de sesión y pon el resultado en `SESSION_SECRET`:

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

`SESSION_SECRET` debe tener al menos 32 caracteres. Mantén `APP_PORT=3000` y `APP_ORIGIN=http://localhost:3000`, salvo que hayas cambiado el puerto. La aplicación lee `.env` desde la raíz del repositorio.

## Instalar y arrancar

En PowerShell, desde la raíz del repositorio:

```powershell
cd src/app
npm ci
npm start
```

Abre [http://localhost:3000](http://localhost:3000). Para detener el servidor, vuelve a la terminal y presiona `Ctrl+C`. `GET /health` muestra el estado de Oracle y MongoDB; ambos deben indicar `ok` para completar los flujos.

En desarrollo también está disponible `npm run dev`, que reinicia Node al cambiar archivos.

## Usuario para la demo

Las cuentas de `src/sql/seed_data.sql` usan el marcador `!DISABLED_TEST_ACCOUNT!` en lugar de un hash de contraseña, por lo que no pueden iniciar sesión directamente. La manera recomendada para probar la interfaz es elegir “Crear cuenta” y registrar una cuenta nueva en el Oracle ya cargado. Por ejemplo, puedes usar el correo ficticio `demo@example.test` y definir una contraseña local de al menos 10 caracteres. No guardes esa contraseña en el repositorio ni en `.env`.

Después de registrarte, contrata un plan desde la interfaz y crea uno o más perfiles. El contenido de MongoDB se carga con `src/mongo/seed.js`; ajusta allí los ids de prueba para que correspondan a las cuentas, perfiles, suscripción y plan del seed Oracle, según la guía del README raíz. Para validar rechazo por suscripción vencida y máximo de perfiles, primero asigna hashes de contraseña a las cuentas fixture de Oracle de forma local y controlada; sus claves no vienen definidas en el repositorio.

Para entrar al panel administrativo, selecciona **Administrador** e inicia sesión con `catalogo@cineconecta.example` y la contraseña que utilizaste al generar `CINECONECTA_TEST_ADMIN_HASH`. El panel permite consultar informes y gestionar documentos de la colección MongoDB `contents`. Los elementos nuevos se guardan como `draft`; desde la lista se pueden editar, publicar o retirar. Retirar cambia el estado a `retired`, no elimina el documento.

Si aparece “Ruta no encontrada” al abrir `/`, comprueba que ejecutaste la app desde `src/app` con los archivos de `public/` presentes. Si la app no inicia o `/health` informa un motor como no disponible, verifica `.env`, el servicio MongoDB, el acceso de red y que el usuario Oracle pueda consultar las tablas requeridas.

## Acceso y permisos

- `POST /api/auth/register`: registra una cuenta cliente en Oracle y la inicia.
- `POST /api/auth/client/login`: autentica una cuenta de `accounts` en Oracle.
- `POST /api/auth/admin/login`: autentica un administrador activo de `admin_users` en MongoDB.
- `GET /api/auth/me`: devuelve la identidad de la sesión después de volver a comprobarla en su base fuente.
- `POST /api/auth/logout`: destruye la sesión.

La interfaz web se sirve desde `/`. Los endpoints administrativos utilizan `requireAdmin`, que comprueba la sesión y vuelve a verificar en MongoDB que el usuario siga activo y tenga el rol `admin`.

### Administración del catálogo e informes

Todas estas rutas requieren una sesión administrativa:

- `GET /api/admin/catalog`: lista el catálogo desde MongoDB.
- `GET /api/admin/catalog/:contentId`: consulta un documento por ObjectId.
- `POST /api/admin/catalog`: registra un documento en `contents` como borrador.
- `PUT /api/admin/catalog/:contentId`: actualiza sus campos editables.
- `PATCH /api/admin/catalog/:contentId/publish`: publica el contenido y registra `published_at`.
- `PATCH /api/admin/catalog/:contentId/retire`: lo retira lógicamente y registra `retired_at`.
- `GET /api/admin/reports/revenue?start_date=AAAA-MM-DD&end_date=AAAA-MM-DD`: informe de ingresos de Oracle.
- `GET /api/admin/reports/revenue.csv?start_date=AAAA-MM-DD&end_date=AAAA-MM-DD`: descarga CSV de ingresos.
- `GET /api/admin/reports/consumption?start_date=AAAA-MM-DD&end_date=AAAA-MM-DD`: informe de consumo combinado de MongoDB y Oracle.
- `GET /api/admin/reports/consumption.csv?start_date=AAAA-MM-DD&end_date=AAAA-MM-DD`: descarga CSV de consumo.

El cuerpo de `POST` y `PUT` sigue el esquema de `contents` definido en `src/mongo/collections.js`. Los campos comunes requeridos son `type`, `title`, `synopsis`, `release_year`, `genres`, `production_countries`, `audio_languages`, `subtitle_languages`, `age_rating` y `cover_url`. Películas requieren además `duration_sec`, `directors` y `cast`; documentales requieren `duration_sec`, `directors` y `topics`; series requieren `seasons`, cada una con `number`, `description` y episodios con `number`, `title`, `synopsis` y `duration_sec`. El backend genera `episode_id` como ObjectId cuando no se proporciona.

Los rangos de fecha deben ser válidos y la fecha final se incluye completa. El contenido solo aparece en el catálogo de clientes cuando está en estado `published`.

Las solicitudes usan JSON. Registro: `{ "full_name": "Nombre Apellido", "email": "persona@example.test", "password": "una-clave-de-10-o-mas" }`. Inicio de sesión: `{ "email": "persona@example.test", "password": "..." }`.

La sesión del lado del servidor se almacena en MongoDB (`app_sessions`) por ocho horas. La cookie es HttpOnly y SameSite=Lax; en producción también requiere HTTPS. Se limita el número de intentos de autenticación. Las contraseñas nuevas se guardan con Argon2id; el verificador admite hashes Argon2id y bcrypt existentes. El identificador y el rol provienen de la sesión, nunca de datos enviados por el navegador.

## Planes, suscripciones y perfiles

Todas las rutas siguientes requieren una sesión de cliente. El servidor obtiene `account_id` de esa sesión; no acepta uno del cuerpo de la solicitud.

- `GET /api/client/plans`: consulta los planes disponibles.
- `GET /api/client/subscriptions`: muestra el historial de suscripciones y pagos de la cuenta autenticada.
- `POST /api/client/subscriptions`: contrata un plan con pago simulado. JSON: `{ "plan_id": 1, "payment_approved": true }`. `false` simula rechazo; no deja registros.
- `GET /api/client/profiles`: lista los perfiles de esa cuenta.
- `POST /api/client/profiles`: crea un perfil. JSON: `{ "name": "Infantil", "max_age_rating": 7 }`.
- `PATCH /api/client/profiles/:profileId`: actualiza el nombre y la clasificación de un perfil propio.
- `PATCH /api/client/profiles/:profileId/status`: activa o desactiva un perfil propio. JSON: `{ "is_active": false }`.

Oracle aplica la transacción de pago y suscripción, la vigencia y los límites del plan mediante `contract_subscription`, `create_profile` y `set_profile_active`. Los errores de negocio se devuelven como respuestas HTTP sin mostrar detalles internos de Oracle.

## Catálogo y actividad en MongoDB

Las rutas de catálogo y actividad reciben el perfil en la URL. El servidor vuelve a comprobar en Oracle que el perfil pertenece a la cuenta autenticada, está activo y tiene una suscripción vigente. MongoDB almacena el catálogo, Mi lista, sesiones y progreso; los identificadores de cuenta, perfil, suscripción y plan se obtienen o verifican en el servidor.

- `GET /api/client/profiles/:profileId/catalog`: catálogo publicado permitido por clasificación. Filtros opcionales: `q`, `type` (`movie`, `series`, `documentary`), `genre`, `year`, `language` (idioma de audio o subtítulos), `page` y `limit` (máximo 50). Ejemplo: `?q=rio&language=es&page=1`.
- `GET /api/client/profiles/:profileId/catalog/:contentId`: detalle del contenido, incluidos temporadas y episodios.
- `GET /api/client/profiles/:profileId/my-list`: lista del perfil con el contenido relacionado; conserva referencias cuyo contenido fue retirado y las devuelve como no disponibles.
- `POST /api/client/profiles/:profileId/my-list`: JSON `{ "content_id": "<ObjectId>" }`. Añadir repetidamente el mismo título es idempotente.
- `DELETE /api/client/profiles/:profileId/my-list/:contentId`: quita la referencia de Mi lista, sin borrar sesiones ni progreso.
- `GET /api/client/profiles/:profileId/continue-watching`: progreso incompleto reciente, excluye contenido retirado, no publicado o fuera de clasificación. Las series se muestran por episodio.
- `POST /api/client/profiles/:profileId/playback`: inicia/reanuda. JSON `{ "content_id": "<ObjectId>", "episode_id": "<ObjectId de episodio>" }`; `episode_id` se omite para películas y documentales. Se registra en `playback_sessions` y actualiza `playback_progress`.
- `POST /api/client/profiles/:profileId/playback/:sessionId/events`: controla la sesión. JSON `{ "action": "pause" }`, `{ "action": "resume" }`, `{ "action": "tick" }`, `{ "action": "advance", "position_sec": 120 }`, `{ "action": "finish" }` o `{ "action": "exit" }`. `tick` calcula el tiempo con el reloj del servidor y no cuenta saltos como tiempo visto. Finalizar o llegar al 90 % marca el progreso como completado; las sesiones sin actividad durante cinco minutos se cierran como `timeout` cuando llega el siguiente evento.

Las escrituras de sesión y progreso se realizan en MongoDB y se mantienen separadas de las operaciones de Oracle; no se intenta una transacción distribuida entre motores. Las respuestas de catálogo omiten episodios en la vista de lista, mientras que el detalle incluye el documento completo.

Los endpoints administrativos usan `requireAdmin`, que vuelve a consultar en MongoDB que el administrador siga activo y tenga el rol `admin`. Si el motor correspondiente falla, se rechaza la operación.

Las cuentas del script de prueba Oracle llevan un marcador deshabilitado en `password_hash`; no permiten iniciar sesión hasta que se les asigne un hash real. El administrador de prueba debe cargarse en MongoDB con un hash Argon2id o bcrypt mediante `CINECONECTA_TEST_ADMIN_HASH`.

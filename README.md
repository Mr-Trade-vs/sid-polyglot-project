# CineConecta - Persistencia políglota (Oracle + MongoDB)

Proyecto de Sistemas Intensivos de Datos 2, Universidad Icesi.

Aplicación web para CineConecta que integra la base relacional de cuentas, perfiles, planes, suscripciones y pagos (Oracle) con un catálogo flexible y la actividad de visualización de cada perfil (MongoDB).

> Las secciones marcadas con **TODO** las completa el frente responsable antes de la sustentación.

## Integrantes

| Integrante | Frente |
|---|---|
| Fredy Alejandro Cifuentes | 1. Oracle y concurrencia |
| Jhon Edwin Escudero | 2. MongoDB |
| Harold Steven Arias Rendon | 3. Aplicación e integración |
| Stevan Andrade | 4. Informes |
| Juan David Soriano Ortiz | 5. Optimización y entrega |

Otros integrantes: Harold Steven Arias Rendon y Stevan Andrade Becerra (TODO: asignar frentes 3 y 4).

## Qué va en cada base

| Oracle (fuente de verdad) | MongoDB |
|---|---|
| `accounts`, `profiles`, `plans`, `subscriptions`, `payments` | `contents`: catálogo de películas, series (temporadas y episodios embebidos) y documentales |
| Contratación: pago y suscripción en una sola transacción (`contract_subscription`) | `my_list_items`: Mi lista |
| Reglas: sin períodos superpuestos, máximo de perfiles, correo único | `playback_sessions`: sesiones de visualización históricas |
| | `playback_progress`: progreso actual ("Continuar viendo") |
| | `admin_users`: administradores, independientes de las cuentas de clientes |

Las referencias entre las dos bases son los ids numéricos de Oracle (`account_id`, `profile_id`, `subscription_id`, `plan_id`) guardados en los documentos de MongoDB. Cada operación escribe en un solo motor: la contratación se resuelve completa en Oracle y la actividad de visualización en MongoDB; la otra base solo se consulta para verificar. Si una base no responde, se rechazan las operaciones que dependen de ella. La justificación completa está en `doc/CineConecta - Modelo de datos NoSQL (MongoDB).pdf`.

## Estructura del repositorio

```
doc/
  CineConecta - Modelo de datos NoSQL (MongoDB).pdf
  indices.md                        justificación de los índices de ambos motores
  oracle/optimizacion.md            antes/después de una consulta en Oracle
  oracle/evidencias/                capturas de planes y mediciones de Oracle
  mongodb/optimizacion.md           antes/después de una consulta en MongoDB
  mongodb/planes-consumo.txt        planes completos de MongoDB
src/
  sql/
    table_creation.sql
    sequence_id_insertion.sql
    constraints.sql
    CompoundTriggerSubscription.sql
    subscription_procedure.sql
    profile_procedure.sql
    permissions.sql
    seed_data.sql
    migrations/                      cambios de esquema para instalaciones existentes
    tests/                          pruebas de validación, concurrencia y rollback
    optimization/                   carga de volumen, consulta antes/después, índices
  mongo/
    collections.js                  colecciones con validadores $jsonSchema
    indexes.js
    seed.js
    examples.js
    verify.js
    benchmark.js
  app/                              aplicación Node.js (integración y autenticación)
```

## Requisitos

- Acceso de red a Oracle ESTUD y el usuario asignado para el proyecto.
- MongoDB Server 5.0 o superior, local o en Atlas. El servidor debe estar iniciado antes de arrancar la aplicación.
- SQL Developer (recomendado para esta guía) o SQL*Plus.
- Node.js 20 o superior y npm.
- MongoDB Shell (`mongosh`) para ejecutar y verificar los scripts Mongo. `mongosh` es independiente del servidor MongoDB. En Windows se puede instalar el MSI oficial o descargar el ZIP oficial. Si se usa ZIP, se puede ejecutar por su ruta completa aunque no esté en el `PATH`.

## Guía paso a paso para ejecutar

Los comandos de esta guía se ejecutan desde la carpeta raíz del repositorio, salvo que se indique otra ubicación. En PowerShell, escribe cada comando por separado; no agregues `\` al final de una línea ni copies el indicador `>>`.

### 1. Comprueba las herramientas y servicios

Abre PowerShell en la raíz del repositorio y comprueba Node y npm:

```powershell
node --version
npm --version
```

Comprueba también que MongoDB Server esté iniciado. Si tienes `mongosh` instalado y añadido al `PATH`:

```powershell
mongosh --version
mongosh "mongodb://localhost:27017/cineconecta" --eval "db.runCommand({ping:1})"
mongosh "mongodb://localhost:27017/cineconecta" --eval "db.version()"
```

El `ping` debe devolver `{ ok: 1 }` y `db.version()` debe mostrar MongoDB 5.0 o superior. Si instalaste MongoDB Shell desde el ZIP y `mongosh` no se reconoce como comando, define la ruta a `mongosh.exe` en esta ventana de PowerShell. Reemplaza la ruta de ejemplo por la carpeta donde lo descomprimiste:

```powershell
$mongoShell = 'C:\ruta\a\mongosh\bin\mongosh.exe'
Test-Path $mongoShell
& $mongoShell --version
& $mongoShell "mongodb://localhost:27017/cineconecta" --eval "db.runCommand({ping:1})"
```

`Test-Path` debe mostrar `True`. La variable `$mongoShell` dura solo durante esa ventana de PowerShell; si abres otra, vuelve a definirla. Para Atlas, reemplaza la URI local por la URI del proyecto y apunta `mongosh` a la base `cineconecta`.

### 2. Crea el archivo local `.env`

La aplicación lee `.env` desde la raíz del repositorio, no desde `src/app`. Crea una copia del ejemplo:

```powershell
Copy-Item .env.example .env
```

Haz esta copia solo la primera vez. Si `.env` ya existe, no la sobrescribas: conserva sus credenciales y edita solo los valores que debas cambiar. Abre `.env` y completa los valores con las credenciales y direcciones de tu equipo:

```dotenv
APP_PORT=3000
APP_ORIGIN=http://localhost:3000
SESSION_SECRET=PEGA_AQUI_UN_SECRETO_ALEATORIO
ORACLE_USER=USUARIO_ORACLE_ASIGNADO
ORACLE_PASSWORD=CONTRASENA_ORACLE_ASIGNADA
ORACLE_DSN=HOST:PUERTO/ESTUD
ORACLE_POOL_MIN=1
ORACLE_POOL_MAX=5
ORACLE_POOL_INCREMENT=1
MONGO_URI=mongodb://localhost:27017
MONGO_DB=cineconecta
```

Genera el valor para `SESSION_SECRET` ejecutando este comando y copia el resultado en `.env`:

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

`ORACLE_DSN` usa el formato `host:puerto/servicio`; usa el host interno o externo que corresponda a tu conexión del curso. Para MongoDB local, asegúrate de que `MONGO_URI` y `MONGO_DB` coincidan con el servicio que iniciaste. No subas `.env` al repositorio ni compartas credenciales. El archivo está ignorado por Git.

Instala también las dependencias Node.js antes de cargar el seed Mongo, porque se usa Argon2 para generar el hash de prueba:

```powershell
Push-Location .\src\app
npm ci
Pop-Location
```

### 3. Crea el esquema y los datos de prueba en Oracle

En SQL Developer, crea o abre una conexión con el usuario Oracle asignado. **Usa esa misma conexión para todos los archivos SQL y configura `ORACLE_USER` con ese usuario**, para que la aplicación vea las tablas y procedimientos.

Abre cada archivo desde **Archivo → Abrir (File → Open)**, verifica que el selector de conexión de la hoja tenga el usuario correcto y ejecútalo con **F5 (Run Script)**. Ejecuta los archivos en este orden, uno por uno:

1. `src/sql/table_creation.sql`
2. `src/sql/sequence_id_insertion.sql`
3. `src/sql/constraints.sql`
4. `src/sql/CompoundTriggerSubscription.sql`
5. `src/sql/subscription_procedure.sql`
6. `src/sql/profile_procedure.sql`
7. `src/sql/optimization/03_indices.sql`
8. `src/sql/seed_data.sql`

El usuario asignado debe tener permisos para crear las tablas, índices, secuencias, triggers y procedimientos. Si Oracle rechaza la creación por privilegios, consulta al administrador del curso. `src/sql/permissions.sql` es una plantilla para un usuario de aplicación separado: **no la ejecutes literalmente**. Si el equipo crea ese usuario, el dueño del esquema debe sustituir `APP_USER`, concederle solo los permisos necesarios y configurar `ORACLE_USER` con ese usuario de aplicación.

Detente si un script muestra errores de compilación. Comprueba los procedimientos con:

```sql
SELECT object_name, status
FROM user_objects
WHERE object_name IN ('CONTRACT_SUBSCRIPTION', 'CREATE_PROFILE', 'SET_PROFILE_ACTIVE')
  AND object_type = 'PROCEDURE';
```

Los tres deben quedar `VALID`. Después de `seed_data.sql`, deben aparecer los planes y las cuentas de prueba. **Ejecuta `seed_data.sql` una sola vez en un esquema limpio**: si se ejecuta de nuevo, las restricciones únicas pueden rechazar los datos duplicados. Si ya lo ejecutaste y tienes dudas, verifica los datos antes de volver a correrlo.

`constraints.sql` limita `max_age_rating` a `0`, `7`, `12`, `15` o `18`. Si ya tenías el esquema creado con una versión anterior de ese archivo, ejecuta una vez `src/sql/migrations/001_profile_age_rating_allowed_values.sql` con el mismo usuario. La migración comprueba los datos existentes antes de reemplazar la restricción.

### 4. Crea las colecciones, índices y catálogo de MongoDB

Desde PowerShell en la raíz del repositorio, ejecuta primero los validadores y después los índices. Si `mongosh` está en el `PATH`:

```powershell
mongosh "mongodb://localhost:27017/cineconecta" --file "src/mongo/collections.js"
mongosh "mongodb://localhost:27017/cineconecta" --file "src/mongo/indexes.js"
```

Si usas el ZIP y definiste `$mongoShell`, usa la misma secuencia con `& $mongoShell`:

```powershell
& $mongoShell "mongodb://localhost:27017/cineconecta" --file "src/mongo/collections.js"
& $mongoShell "mongodb://localhost:27017/cineconecta" --file "src/mongo/indexes.js"
```

El seed crea el catálogo, documentos de actividad de ejemplo y un administrador de prueba. Para que el validador de `admin_users` acepte ese administrador, `seed.js` requiere un hash Argon2id o bcrypt en `CINECONECTA_TEST_ADMIN_HASH`. Como las dependencias se instalaron en el paso 2, puedes generar el hash con una contraseña temporal introducida en el prompt. El hash se guarda solo en la variable de entorno de esta ventana:

```powershell
Push-Location .\src\app
$env:CINECONECTA_TEST_ADMIN_HASH = node -e "const r=require('node:readline/promises').createInterface({input:process.stdin,output:process.stderr});r.question('Contraseña temporal del admin de prueba: ').then(async p=>{console.log(await require('argon2').hash(p));r.close()})"
Pop-Location
```

En el prompt escribe una contraseña temporal de prueba. Luego carga el seed y ejecuta la verificación:

```powershell
mongosh "mongodb://localhost:27017/cineconecta" --file "src/mongo/seed.js"
mongosh "mongodb://localhost:27017/cineconecta" --file "src/mongo/verify.js"
```

Con el ZIP, antepone `& $mongoShell` a cada comando. La verificación debe terminar con `Validación y unicidad verificadas.`. Si usas Compass en lugar de `mongosh`, el seed admite definir `globalThis.CINECONECTA_TEST_ADMIN_HASH` en la consola integrada; `process.env` no está disponible allí.

`seed.js` usa upsert con ids estables: puedes volver a ejecutarlo después de actualizarlo para cargar los nuevos títulos; los documentos existentes no se duplican. La carga incluye 27 contenidos de prueba: 13 películas, 7 series con episodios y 7 documentales, con variedad de géneros, años, idiomas y clasificaciones para probar los filtros. Los ids de actividad de ejemplo son provisionales; al probar perfiles propios, usa la actividad generada desde la aplicación.

### 5. Inicia la aplicación

Con las dependencias ya instaladas en el paso 2, arranca el servidor:

```powershell
cd src/app
npm start
```

Abre `http://localhost:3000`. El indicador de servicios o `http://localhost:3000/health` debe mostrar Oracle y MongoDB como `ok`. Para apagar la aplicación, vuelve a la terminal y presiona `Ctrl+C`. Para reiniciarla después, desde `src/app` ejecuta `npm start` otra vez.

### 6. Inicia una sesión de prueba

En la interfaz, selecciona **Crear cuenta**, registra un correo de prueba que no exista aún y define una contraseña de al menos 10 caracteres. Las cuentas creadas por `seed_data.sql` tienen el marcador `!DISABLED_TEST_ACCOUNT!` y no pueden iniciar sesión hasta que se les asigne un hash localmente.

Después de registrar la cuenta:

1. Contrata un plan con pago aprobado.
2. Crea un perfil y selecciónalo.
3. Busca un título y agrégalo a Mi lista.
4. Reproduce un título, pausa, reanuda, avanza y sal antes de completar para probar “Continuar viendo”.
5. Finaliza otra reproducción para ver cómo queda marcada como completada.

La interfaz también incluye el acceso administrativo. Inicia sesión en la pestaña **Administrador** con `catalogo@cineconecta.example` y la contraseña que usaste al generar el hash del paso 4. Desde el panel puedes consultar los informes con rango de fechas y CSV, y administrar el catálogo MongoDB: registrar películas, series y documentales como borradores, editarlos, publicarlos y retirarlos sin borrarlos físicamente.

### Solución rápida de problemas

- **`ORA-00942`**: comprueba que cargaste las tablas en el mismo esquema indicado por `ORACLE_USER` y que el usuario puede consultarlas.
- **`PLS-00201` al cargar el seed**: confirma que `CREATE_PROFILE` y `SET_PROFILE_ACTIVE` existan y estén `VALID`.
- **`mongosh` no se reconoce**: usa la ruta completa mediante `$mongoShell` o instala el MSI oficial y abre una nueva terminal.
- **Error al conectarse a `localhost:27017`**: inicia el servicio de MongoDB Server y vuelve a probar el `ping`.
- **El seed Mongo pide `CINECONECTA_TEST_ADMIN_HASH`**: genera el hash con el paso 4 en la misma ventana de PowerShell desde la que llamarás `mongosh`.
- **`/health` no indica ambos motores `ok`**: verifica `.env`, el acceso a la red Oracle, que MongoDB esté ejecutándose y que las dos bases estén inicializadas.

Para los endpoints y el resto de la configuración de la app, consulta [`src/app/README.md`](src/app/README.md).

Usuarios incluidos en `src/sql/seed_data.sql` (no tienen contraseña habilitada por defecto):

| Tipo | Usuario | Situación |
|---|---|---|
| Cliente | `vigente@example.test` | Suscripción vigente |
| Cliente | `vencida@example.test` | Suscripción vencida |
| Cliente | `limite@example.test` | Perfiles al máximo del plan |
| Cliente | `concurrencia@example.test` | Prueba de dos contrataciones simultáneas |
| Cliente | `rollback@example.test` | Prueba de fallo entre el pago y la suscripción |
| Cliente | `nueva@example.test` | Cuenta sin suscripción, para el flujo completo |
| Administrador | `catalogo@cineconecta.example` | Catálogo e informes (contraseña local definida al generar el hash de prueba) |

## Guion de la demo (sustentación)

Tener abiertos un cliente SQL y Compass o mongosh para mostrar los datos en las dos bases.

1. Contratar una suscripción con pago aprobado (`nueva@example.test`) y mostrar en Oracle el pago y la suscripción creados juntos.
2. Crear un perfil, buscar con filtros, reproducir (iniciar, pausar, avanzar, finalizar) y mostrar "Continuar viendo". Mostrar en MongoDB la sesión en `playback_sessions` y el progreso en `playback_progress`.
3. Informes de ingresos por plan y de consumo por plan y tipo, con filtro de fechas y exportación a CSV.
4. Rechazos: suscripción vencida (`vencida@`), clasificación no permitida (perfil Infantil) y exceso de perfiles activos (`limite@`).
5. Dos contrataciones simultáneas para `concurrencia@` con las pruebas de `src/sql/tests`. Mostrar en Oracle que no hay períodos superpuestos.
6. Fallo antes de completar el pago y la suscripción (`rollback_test.sql`). Mostrar en Oracle que no quedó ningún registro parcial.

## Optimización e índices

- [`doc/indices.md`](doc/indices.md): justificación de los índices de los dos motores.
- [`doc/oracle/optimizacion.md`](doc/oracle/optimizacion.md): suscripción vigente de una cuenta, antes y después de `ix_subs_account_period`.
- [`doc/mongodb/optimizacion.md`](doc/mongodb/optimizacion.md): informe de consumo, antes y después de `sessions_consumption`.

## Uso de IA generativa

TODO: reflexión del equipo sobre el uso de IA generativa (también va en el PDF de la entrega previa).

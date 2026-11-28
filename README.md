# CineConecta - Persistencia políglota (Oracle + MongoDB)

Proyecto de Sistemas Intensivos de Datos 2, Universidad Icesi.

Aplicación web para CineConecta que integra la base relacional de cuentas, perfiles, planes, suscripciones y pagos (Oracle) con un catálogo flexible y la actividad de visualización de cada perfil (MongoDB).

> Las secciones marcadas con **TODO** las completa el frente responsable antes de la sustentación.

## Integrantes

| Integrante | Frente |
|---|---|
| Fredy Alejandro Cifuentes | 1. Oracle y concurrencia |
| Jhon Edwin Escudero | 2. MongoDB |
| ___ | 3. Aplicación e integración |
| ___ | 4. Informes |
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
    tests/                          pruebas de validación, concurrencia y rollback
    optimization/                   carga de volumen, consulta antes/después, índices
  mongo/
    collections.js                  colecciones con validadores $jsonSchema
    indexes.js
    seed.js
    examples.js
    verify.js
    benchmark.js
  app/                              TODO frente 3: código de la aplicación
```

## Requisitos

- Acceso a Oracle ESTUD con el usuario asignado en el curso.
- MongoDB 5.0 o superior (local o Atlas) y `mongosh`.
- SQL Developer o SQL*Plus.
- TODO frente 3: lenguaje y versión de la aplicación.

## Configuración

No hay contraseñas ni cadenas de conexión en el código. La aplicación las lee de variables de entorno. Copiar `.env.example` a `.env` y llenarlo:

```
ORACLE_USER=
ORACLE_PASSWORD=
ORACLE_DSN=            # host:puerto/ESTUD
MONGO_URI=             # mongodb://localhost:27017 o la cadena de Atlas
MONGO_DB=cineconecta
```

`.env` está en `.gitignore`.

La aplicación no se conecta con el dueño del esquema sino con un usuario con solo los privilegios necesarios (`src/sql/permissions.sql`). TODO frente 2: usuario de MongoDB con rol `readWrite` solo sobre la base `cineconecta`.

Todas las fechas se manejan en UTC (`SYS_EXTRACT_UTC(SYSTIMESTAMP)` en Oracle y `Date` de JavaScript en MongoDB).

## Puesta en marcha

### 1. Base relacional (Oracle)

Con el usuario dueño del esquema, en este orden (TODO frente 1: confirmar el orden):

```
@src/sql/table_creation.sql
@src/sql/sequence_id_insertion.sql
@src/sql/constraints.sql
@src/sql/CompoundTriggerSubscription.sql
@src/sql/subscription_procedure.sql
@src/sql/profile_procedure.sql
@src/sql/optimization/03_indices.sql
@src/sql/permissions.sql
@src/sql/seed_data.sql
```

Pruebas (`src/sql/tests`): `validation_tests.sql`, `rollback_test.sql` y `verify_integrity.sql` se corren en una sesión. Las de concurrencia necesitan dos sesiones abiertas a la vez: `concurrency_session_a.sql` en una y `concurrency_session_b.sql` en la otra (igual con `profile_concurrency_a/b.sql`). TODO frente 1: indicar el paso a paso.

### 2. MongoDB

En este orden (TODO frente 2: confirmar el orden):

```
mongosh "$MONGO_URI" --file src/mongo/collections.js
mongosh "$MONGO_URI" --file src/mongo/indexes.js
mongosh "$MONGO_URI" --file src/mongo/seed.js
mongosh "$MONGO_URI" --file src/mongo/verify.js
```

### 3. Aplicación

```
# TODO frente 3: instalar dependencias y ejecutar
```

La aplicación queda en `http://localhost:____`.

Usuarios de prueba (las cuentas de `seed_data.sql` son `<etiqueta>@example.test`):

| Tipo | Usuario | Situación |
|---|---|---|
| Cliente | `vigente@example.test` | Suscripción vigente |
| Cliente | `vencida@example.test` | Suscripción vencida |
| Cliente | `limite@example.test` | Perfiles al máximo del plan |
| Cliente | `concurrencia@example.test` | Prueba de dos contrataciones simultáneas |
| Cliente | `rollback@example.test` | Prueba de fallo entre el pago y la suscripción |
| Cliente | `nueva@example.test` | Cuenta sin suscripción, para el flujo completo |
| Administrador | TODO frente 2 | Catálogo e informes |

TODO frente 3: contraseñas de prueba. Hoy las cuentas del seed tienen un hash deshabilitado y la aplicación debe asignar hashes reales.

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

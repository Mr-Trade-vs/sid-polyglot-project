# Oracle - Evidencias de optimización

Comparación antes y después de una consulta del motor relacional, como pide el enunciado: datos de prueba, plan de ejecución y mediciones. La comparación del motor documental está en [`doc/mongodb/optimizacion.md`](../mongodb/optimizacion.md), y la justificación de todos los índices en [`doc/indices.md`](../indices.md).

> Los valores marcados con `___` se llenan con la salida de los scripts de `src/sql/optimization`. Las capturas de los planes van en `doc/oracle/evidencias/`.

## 1. Entorno

| | |
|---|---|
| Servidor | Oracle ESTUD (Icesi), versión ___ |
| Esquema | ___ (usuario dueño del esquema) |
| Cliente | SQL Developer ___ / SQL*Plus ___ |
| Fecha de la medición | ___ |

Condiciones para que la comparación sea justa:
- Misma consulta y las mismas 1.000 cuentas antes y después, elegidas de forma determinista (una de cada 20 cuentas de volumen).
- 50 ejecuciones de calentamiento antes de medir, para comparar ambos casos con caché caliente.
- Estadísticas del optimizador recogidas después de la carga y después de crear los índices (`DBMS_STATS`).
- Horas en UTC (`SYS_EXTRACT_UTC(SYSTIMESTAMP)`), igual que `contract_subscription` y `seed_data.sql`.

## 2. Datos de prueba

Los datos de volumen se agregan sobre los datos de la demo (`seed_data.sql`) y se borran con `99_limpiar_volumen.sql` sin tocar los de la demo.

| Tabla | Filas | Cómo se generan |
|---|---|---|
| `accounts` | ___ (20.000 de volumen + las de la demo) | Cuentas `perf_<n>@cineconecta.test` |
| `subscriptions` | ___ (240.000 de volumen) | 12 períodos consecutivos de 30 días por cuenta; la mitad de las cuentas con suscripción vigente y la otra mitad vencida; el plan rota entre los 3 planes |
| `payments` | ___ (240.000 de volumen) | Un pago por suscripción, con el precio del plan |
| Suscripciones vigentes | ___ | |
| Solapamientos | 0 (lo verifica el script) | |

La carga desactiva `trg_compound_subscriptions` mientras inserta, porque el trigger valida cada fila contra toda la tabla y, sin índice, una carga masiva crece de forma cuadrática. Los datos no se solapan por construcción, el script lo comprueba al final y el trigger se vuelve a activar.

## 3. Consulta medida: suscripción vigente de una cuenta

```sql
SELECT s.subscription_id, s.plan_id, s.starts_at, s.ends_at
FROM subscriptions s
WHERE s.account_id = :acc
  AND s.starts_at <= SYS_EXTRACT_UTC(SYSTIMESTAMP)
  AND s.ends_at   >  SYS_EXTRACT_UTC(SYSTIMESTAMP);
```

**Por qué esta consulta.** Es la consulta relacional que más se ejecuta: al crear un perfil (exige suscripción vigente), al contratar (no puede haber otra vigente) y antes de cada reproducción simulada (la verificación que integra las dos bases). La misma forma de búsqueda (`account_id` más un rango de fechas) la usan `contract_subscription` y el trigger de solapamientos en cada contratación. La condición respeta la regla del enunciado: la vigencia incluye el inicio y excluye el fin.

### Antes

El modelo solo indexa las llaves primarias y las restricciones únicas. Oracle no indexa automáticamente las llaves foráneas, así que no hay índice sobre `subscriptions.account_id`.

```
(pegar la salida de DBMS_XPLAN.DISPLAY de 02_consulta_antes.sql)
```

Resultado esperado: `TABLE ACCESS FULL` sobre `SUBSCRIPTIONS`. Para devolver una fila se recorre toda la tabla.

### Índice

```sql
CREATE INDEX ix_subs_account_period ON subscriptions (account_id, ends_at, starts_at);
```

- `account_id` va primero porque es una igualdad: deja solo las suscripciones de esa cuenta (12 en los datos de volumen).
- `ends_at` va segundo porque `ends_at > ahora` descarta todas las vencidas y deja como máximo una fila.
- `starts_at` completa la condición dentro del índice, sin leer la tabla para descartar filas.

### Después

```
(pegar la salida de DBMS_XPLAN.DISPLAY de 04_consulta_despues.sql)
```

Resultado esperado: `INDEX RANGE SCAN` sobre `IX_SUBS_ACCOUNT_PERIOD` y `TABLE ACCESS BY INDEX ROWID BATCHED` para traer `subscription_id` y `plan_id`.

## 4. Mediciones

| | Antes | Después |
|---|---|---|
| Operación principal del plan | TABLE ACCESS FULL | INDEX RANGE SCAN |
| Costo estimado (columna Cost) | ___ | ___ |
| Filas estimadas (columna Rows) | ___ | ___ |
| Tiempo total de 1.000 consultas (ms) | ___ | ___ |
| Promedio por consulta (ms) | ___ | ___ |
| Consistent gets (opcional, con `DISPLAY_CURSOR`) | ___ | ___ |

Conclusión: ___ (por ejemplo: el promedio bajó de X ms a Y ms, Z veces más rápido, y el costo estimado pasó de A a B).

## 5. Cómo reproducir

Con el usuario dueño del esquema, después de crear el esquema completo y cargar `seed_data.sql`. En SQL Developer se ejecuta como script (F5) y en SQL*Plus con `@`:

```
@src/sql/optimization/01_carga_volumen.sql
@src/sql/optimization/02_consulta_antes.sql
@src/sql/optimization/03_indices.sql
@src/sql/optimization/04_consulta_despues.sql
-- opcional al terminar, borra solo los datos de volumen:
@src/sql/optimization/99_limpiar_volumen.sql
```

Si `ix_subs_account_period` ya existe, hay que borrarlo antes de medir el "antes" (`DROP INDEX ix_subs_account_period;`) y volver a crearlo con `03_indices.sql`.

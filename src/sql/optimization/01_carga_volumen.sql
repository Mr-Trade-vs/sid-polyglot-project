-- =====================================================================
-- Frente 5 - Optimización
-- 01_carga_volumen.sql (Oracle)
--
-- Genera cuentas, suscripciones y pagos sintéticos SOLO para medir.
-- Todas las cuentas quedan marcadas con email 'perf_<n>@cineconecta.test'
-- para poder borrarlas con 99_limpiar_volumen.sql.
--
-- Requisitos previos: el esquema completo del frente 1 ya creado y
-- seed_data.sql ejecutado (para que existan los 3 planes).
--
-- Las horas se manejan en UTC, igual que contract_subscription y
-- seed_data.sql: SYS_EXTRACT_UTC(SYSTIMESTAMP).
-- Cada suscripción dura exactamente 30 días, así que cumple
-- ck_subscriptions_duration.
--
-- Volumen por defecto: 20.000 cuentas x 12 suscripciones = 240.000
-- suscripciones y 240.000 pagos. Si la cuota del usuario en ESTUD
-- no alcanza, bajar v_cuentas.
-- =====================================================================

SET SERVEROUTPUT ON
SET TIMING ON

-- El trigger compuesto valida cada fila contra toda la tabla. En una carga
-- masiva (y sin índice por cuenta) eso es O(n^2). Los datos se generan sin
-- solapamientos por construcción: períodos consecutivos de 30 días donde el
-- fin de uno es el inicio del siguiente (permitido porque el fin es excluyente).
ALTER TRIGGER trg_compound_subscriptions DISABLE;

-- ---------------------------------------------------------------------
-- 1. Cuentas
-- ---------------------------------------------------------------------
DECLARE
  v_cuentas CONSTANT PLS_INTEGER := 20000;
BEGIN
  INSERT INTO accounts (full_name, email, password_hash, created_at)
  SELECT 'Cuenta Perf ' || LEVEL,
         'perf_' || LEVEL || '@cineconecta.test',
         -- hash ficticio: estas cuentas nunca inician sesión
         '$2b$12$perfperfperfperfperfpe0000000000000000000000000000000',
         SYS_EXTRACT_UTC(SYSTIMESTAMP) - NUMTODSINTERVAL(400 + MOD(LEVEL, 30), 'DAY')
  FROM dual
  CONNECT BY LEVEL <= v_cuentas;
  DBMS_OUTPUT.PUT_LINE('Cuentas insertadas: ' || SQL%ROWCOUNT);
  COMMIT;
END;
/

-- ---------------------------------------------------------------------
-- 2. Suscripciones
--    - cuentas pares: la última suscripción está vigente (termina en ~15 días)
--    - cuentas impares: todas vencidas (corridas 90 días hacia atrás)
--    - el plan rota entre los planes existentes
-- ---------------------------------------------------------------------
DECLARE
  v_meses CONSTANT PLS_INTEGER := 12;
BEGIN
  INSERT INTO subscriptions (account_id, plan_id, starts_at, ends_at)
  SELECT x.account_id,
         p.plan_id,
         x.base + NUMTODSINTERVAL(x.k * 30, 'DAY'),
         x.base + NUMTODSINTERVAL((x.k + 1) * 30, 'DAY')
  FROM (
         SELECT a.account_id,
                a.n,
                m.k,
                CAST(TRUNC(SYS_EXTRACT_UTC(SYSTIMESTAMP)) AS TIMESTAMP)
                  - NUMTODSINTERVAL((v_meses * 30 - 15)
                                    + CASE WHEN MOD(a.n, 2) = 1 THEN 90 ELSE 0 END, 'DAY')
                  + NUMTODSINTERVAL(MOD(a.n, 24), 'HOUR') AS base
         FROM (SELECT account_id,
                      ROW_NUMBER() OVER (ORDER BY account_id) AS n
               FROM accounts
               WHERE email LIKE 'perf\_%' ESCAPE '\') a
         CROSS JOIN (SELECT LEVEL - 1 AS k FROM dual CONNECT BY LEVEL <= v_meses) m
       ) x
  JOIN (SELECT plan_id,
               ROW_NUMBER() OVER (ORDER BY plan_id) AS rn,
               COUNT(*) OVER () AS cnt
        FROM plans) p
    ON p.rn = MOD(x.n + x.k, p.cnt) + 1;
  DBMS_OUTPUT.PUT_LINE('Suscripciones insertadas: ' || SQL%ROWCOUNT);
  COMMIT;
END;
/

-- ---------------------------------------------------------------------
-- 3. Pagos: exactamente uno por suscripción (regla 1:1 del modelo)
-- ---------------------------------------------------------------------
BEGIN
  INSERT INTO payments (subscription_id, paid_at, amount, reference)
  SELECT s.subscription_id,
         s.starts_at,
         p.price,
         'PERF-' || s.subscription_id
  FROM subscriptions s
  JOIN accounts a ON a.account_id = s.account_id
  JOIN plans    p ON p.plan_id    = s.plan_id
  WHERE a.email LIKE 'perf\_%' ESCAPE '\';
  DBMS_OUTPUT.PUT_LINE('Pagos insertados: ' || SQL%ROWCOUNT);
  COMMIT;
END;
/

ALTER TRIGGER trg_compound_subscriptions ENABLE;

-- ---------------------------------------------------------------------
-- 4. Estadísticas (sin esto el optimizador no sabe el volumen real)
-- ---------------------------------------------------------------------
BEGIN
  DBMS_STATS.GATHER_TABLE_STATS(USER, 'ACCOUNTS',      cascade => TRUE);
  DBMS_STATS.GATHER_TABLE_STATS(USER, 'SUBSCRIPTIONS', cascade => TRUE);
  DBMS_STATS.GATHER_TABLE_STATS(USER, 'PAYMENTS',      cascade => TRUE);
END;
/

-- ---------------------------------------------------------------------
-- 5. Resumen para copiar en doc/optimizacion.md
-- ---------------------------------------------------------------------
SELECT 'accounts' AS tabla, COUNT(*) AS filas FROM accounts
UNION ALL SELECT 'subscriptions', COUNT(*) FROM subscriptions
UNION ALL SELECT 'payments', COUNT(*) FROM payments
UNION ALL
SELECT 'suscripciones vigentes', COUNT(*)
FROM subscriptions
WHERE starts_at <= SYS_EXTRACT_UTC(SYSTIMESTAMP) AND ends_at > SYS_EXTRACT_UTC(SYSTIMESTAMP);

-- Comprobación: no debe haber solapamientos en los datos generados
SELECT COUNT(*) AS solapamientos
FROM subscriptions s1
JOIN subscriptions s2
  ON  s1.account_id = s2.account_id
  AND s1.subscription_id < s2.subscription_id
  AND s1.starts_at < s2.ends_at
  AND s2.starts_at < s1.ends_at;

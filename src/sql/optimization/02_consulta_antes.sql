-- =====================================================================
-- Frente 5 - Optimización
-- 02_consulta_antes.sql (Oracle) - medición SIN índice
--
-- Consulta medida: suscripción vigente de una cuenta.
-- Es la consulta relacional más frecuente de la aplicación: se ejecuta
-- al crear un perfil, al contratar (no puede haber otra vigente) y antes
-- de cada reproducción simulada.
--
-- Vigencia según el enunciado: incluye el inicio y excluye el fin
--   starts_at <= ahora < ends_at
--
-- Ejecutar como script (F5 en SQL Developer, o @ en SQL*Plus).
-- =====================================================================

SET SERVEROUTPUT ON
SET LINESIZE 200
SET PAGESIZE 200
SET VERIFY OFF

-- 0. El índice no debe existir todavía. Si aparece IX_SUBS_ACCOUNT_PERIOD,
--    borrarlo con: DROP INDEX ix_subs_account_period;
SELECT index_name, column_name, column_position
FROM user_ind_columns
WHERE table_name = 'SUBSCRIPTIONS'
ORDER BY index_name, column_position;

-- 1. Plan de ejecución
EXPLAIN PLAN SET STATEMENT_ID = 'VIGENTE_ANTES' FOR
SELECT s.subscription_id, s.plan_id, s.starts_at, s.ends_at
FROM subscriptions s
WHERE s.account_id = :acc
  AND s.starts_at <= SYS_EXTRACT_UTC(SYSTIMESTAMP)
  AND s.ends_at   >  SYS_EXTRACT_UTC(SYSTIMESTAMP);

SELECT plan_table_output
FROM TABLE(DBMS_XPLAN.DISPLAY(NULL, 'VIGENTE_ANTES', 'TYPICAL'));
-- Esperado: TABLE ACCESS FULL sobre SUBSCRIPTIONS

-- 2. Medición (1.000 cuentas)
@@medicion_vigencia.sql "ANTES (sin indice)"

-- 3. Opcional, si el usuario tiene acceso a V$ (rol PLUSTRACE o similar):
--    estadísticas reales de una ejecución (consistent gets, filas por paso)
-- SELECT /*+ GATHER_PLAN_STATISTICS */ s.subscription_id, s.plan_id
-- FROM subscriptions s
-- WHERE s.account_id = (SELECT MIN(account_id) FROM accounts WHERE email LIKE 'perf\_%' ESCAPE '\')
--   AND s.starts_at <= SYS_EXTRACT_UTC(SYSTIMESTAMP) AND s.ends_at > SYS_EXTRACT_UTC(SYSTIMESTAMP);
-- SELECT * FROM TABLE(DBMS_XPLAN.DISPLAY_CURSOR(NULL, NULL, 'ALLSTATS LAST'));

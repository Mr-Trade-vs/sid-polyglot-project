-- =====================================================================
-- Frente 5 - Optimización
-- 04_consulta_despues.sql (Oracle) - medición CON índice
-- Misma consulta y mismas 1.000 cuentas que 02_consulta_antes.sql.
-- =====================================================================

SET SERVEROUTPUT ON
SET LINESIZE 200
SET PAGESIZE 200
SET VERIFY OFF

EXPLAIN PLAN SET STATEMENT_ID = 'VIGENTE_DESPUES' FOR
SELECT s.subscription_id, s.plan_id, s.starts_at, s.ends_at
FROM subscriptions s
WHERE s.account_id = :acc
  AND s.starts_at <= SYS_EXTRACT_UTC(SYSTIMESTAMP)
  AND s.ends_at   >  SYS_EXTRACT_UTC(SYSTIMESTAMP);

SELECT plan_table_output
FROM TABLE(DBMS_XPLAN.DISPLAY(NULL, 'VIGENTE_DESPUES', 'TYPICAL'));
-- Esperado: INDEX RANGE SCAN sobre IX_SUBS_ACCOUNT_PERIOD
--           + TABLE ACCESS BY INDEX ROWID (BATCHED)

@@medicion_vigencia.sql "DESPUES (con ix_subs_account_period)"

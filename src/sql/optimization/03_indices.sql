-- =====================================================================
-- Frente 5 - Optimización
-- 03_indices.sql (Oracle)
--
-- Índices para las consultas principales del motor relacional.
-- La justificación completa está en doc/optimizacion.md.
-- =====================================================================

-- 1. Suscripción vigente de una cuenta y validación de solapamientos.
--    Igualdad en account_id primero; luego ends_at, porque "ends_at > ahora"
--    deja solo la última suscripción de la cuenta; starts_at se resuelve
--    dentro del índice sin ir a la tabla.
--    También indexa la FK subscriptions.account_id (Oracle no indexa FKs solo)
--    y acelera la consulta interna de trg_compound_subscriptions, que busca
--    account_id = x AND starts_at < fin AND ends_at > inicio.
CREATE INDEX ix_subs_account_period
  ON subscriptions (account_id, ends_at, starts_at);

-- 2. FK subscriptions.plan_id: join del informe de ingresos por plan y
--    evita bloqueos de tabla al modificar PLANS.
CREATE INDEX ix_subs_plan
  ON subscriptions (plan_id);

-- 3. Informe de ingresos por plan: filtro por rango de fechas de pago.
--    subscription_id y amount van en el índice para que el informe lea
--    solo el índice (sin acceso a la tabla PAYMENTS).
CREATE INDEX ix_payments_paid_at
  ON payments (paid_at, subscription_id, amount);

-- 4. Regla de máximo de perfiles: contar perfiles activos de una cuenta.
CREATE INDEX ix_profiles_account_active
  ON profiles (account_id, is_active);

BEGIN
  DBMS_STATS.GATHER_TABLE_STATS(USER, 'SUBSCRIPTIONS', cascade => TRUE);
  DBMS_STATS.GATHER_TABLE_STATS(USER, 'PAYMENTS',      cascade => TRUE);
  DBMS_STATS.GATHER_TABLE_STATS(USER, 'PROFILES',      cascade => TRUE);
END;
/

SELECT index_name, table_name, uniqueness, status
FROM user_indexes
WHERE table_name IN ('SUBSCRIPTIONS', 'PAYMENTS', 'PROFILES')
ORDER BY table_name, index_name;

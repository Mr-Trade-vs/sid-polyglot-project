-- =====================================================================
-- Frente 5 - Optimización
-- 99_limpiar_volumen.sql (Oracle)
-- Borra SOLO los datos de volumen (cuentas perf_%). No toca los índices
-- ni los datos sintéticos de la demo.
-- =====================================================================

SET SERVEROUTPUT ON

DELETE FROM payments
WHERE subscription_id IN (SELECT s.subscription_id
                          FROM subscriptions s
                          JOIN accounts a ON a.account_id = s.account_id
                          WHERE a.email LIKE 'perf\_%' ESCAPE '\');

DELETE FROM subscriptions
WHERE account_id IN (SELECT account_id FROM accounts
                     WHERE email LIKE 'perf\_%' ESCAPE '\');

DELETE FROM profiles
WHERE account_id IN (SELECT account_id FROM accounts
                     WHERE email LIKE 'perf\_%' ESCAPE '\');

DELETE FROM accounts
WHERE email LIKE 'perf\_%' ESCAPE '\';

COMMIT;

-- All three anomaly queries should return zero rows.
SELECT a.subscription_id,b.subscription_id AS conflicting_id FROM subscriptions a JOIN subscriptions b
 ON a.account_id=b.account_id AND a.subscription_id<b.subscription_id
 AND a.starts_at<b.ends_at AND b.starts_at<a.ends_at;
SELECT s.subscription_id FROM subscriptions s LEFT JOIN payments p ON p.subscription_id=s.subscription_id
 GROUP BY s.subscription_id HAVING COUNT(p.payment_id)<>1;
SELECT a.account_id FROM accounts a JOIN subscriptions s ON s.account_id=a.account_id JOIN plans p ON p.plan_id=s.plan_id
 WHERE s.starts_at<=CAST(SYS_EXTRACT_UTC(SYSTIMESTAMP) AS TIMESTAMP) AND CAST(SYS_EXTRACT_UTC(SYSTIMESTAMP) AS TIMESTAMP)<s.ends_at
 AND (SELECT COUNT(*) FROM profiles f WHERE f.account_id=a.account_id AND f.is_active='1')>p.max_profiles;
SELECT a.email,COUNT(DISTINCT s.subscription_id) AS subscriptions,COUNT(p.payment_id) AS payments
 FROM accounts a LEFT JOIN subscriptions s ON s.account_id=a.account_id LEFT JOIN payments p ON p.subscription_id=s.subscription_id
 WHERE a.email IN ('concurrencia@example.test','rollback@example.test') GROUP BY a.email;

-- Disable autocommit. Run this block in connection A; do NOT commit yet.
SET SERVEROUTPUT ON
DECLARE a NUMBER; p NUMBER; s NUMBER;
BEGIN
 SELECT account_id INTO a FROM accounts WHERE email='concurrencia@example.test';
 SELECT plan_id INTO p FROM plans WHERE name='Basico';
 contract_subscription(a,p,1,'CONCURRENT-A',s);
 DBMS_OUTPUT.PUT_LINE('Inserted subscription '||s||'; transaction still open');
END;
/
-- Now execute session B in a separate connection. When B is waiting,
-- execute COMMIT separately in A (select only that statement and Ctrl+Enter).

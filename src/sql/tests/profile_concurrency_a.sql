-- Run after seed, before any other test modifies vigente account.
SET SERVEROUTPUT ON
DECLARE a NUMBER; f NUMBER;
BEGIN
 SELECT account_id INTO a FROM accounts WHERE email='vigente@example.test';
 create_profile(a,'Concurrent A',12,f);
 DBMS_OUTPUT.PUT_LINE('Holding last available slot: '||f);
END;
/
-- Run profile_concurrency_b.sql in independent session B; then COMMIT in A.

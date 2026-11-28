SET SERVEROUTPUT ON
DECLARE a NUMBER; p NUMBER; s NUMBER;
BEGIN
 SELECT account_id INTO a FROM accounts WHERE email='concurrencia@example.test';
 SELECT plan_id INTO p FROM plans WHERE name='Basico';
 contract_subscription(a,p,1,'CONCURRENT-B',s);
 COMMIT;
 DBMS_OUTPUT.PUT_LINE('UNEXPECTED: second purchase succeeded');
EXCEPTION WHEN OTHERS THEN
 ROLLBACK;
 IF SQLCODE = -20002 THEN DBMS_OUTPUT.PUT_LINE('PASS: '||SQLERRM); ELSE RAISE; END IF;
END;
/

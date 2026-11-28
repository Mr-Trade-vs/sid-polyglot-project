-- Existing reference causes ORA-00001 on payment insertion, after subscription insertion.
SET SERVEROUTPUT ON
DECLARE a NUMBER; p NUMBER; s NUMBER; n NUMBER;
BEGIN
 SELECT account_id INTO a FROM accounts WHERE email='rollback@example.test';
 SELECT plan_id INTO p FROM plans WHERE name='Basico';
 BEGIN
   contract_subscription(a,p,1,'SEED-VIGENTE',s);
   RAISE_APPLICATION_ERROR(-20999,'Unexpected success');
 EXCEPTION WHEN DUP_VAL_ON_INDEX THEN DBMS_OUTPUT.PUT_LINE('Expected payment failure'); END;
 SELECT COUNT(*) INTO n FROM subscriptions WHERE account_id=a;
 IF n<>0 THEN RAISE_APPLICATION_ERROR(-20998,'Partial subscription'); END IF;
 SELECT COUNT(*) INTO n FROM payments pay JOIN subscriptions sub ON sub.subscription_id=pay.subscription_id WHERE sub.account_id=a;
 IF n<>0 THEN RAISE_APPLICATION_ERROR(-20998,'Partial payment'); END IF;
 DBMS_OUTPUT.PUT_LINE('PASS: no partial rows');
 ROLLBACK;
EXCEPTION WHEN OTHERS THEN ROLLBACK; RAISE;
END;
/

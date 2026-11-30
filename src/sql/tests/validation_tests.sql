SET SERVEROUTPUT ON
DECLARE a NUMBER; p NUMBER; s NUMBER; f NUMBER;
 PROCEDURE account_for(e VARCHAR2) IS BEGIN SELECT account_id INTO a FROM accounts WHERE email=e; END;
 PROCEDURE expect_purchase(e VARCHAR2, approved NUMBER, expected NUMBER) IS
 BEGIN
   account_for(e);
   BEGIN
     contract_subscription(a,p,approved,'TEST-'||SYS_GUID(),s);
     RAISE_APPLICATION_ERROR(-20999,'Unexpected success');
   EXCEPTION WHEN OTHERS THEN IF SQLCODE<>expected THEN RAISE; END IF; END;
   DBMS_OUTPUT.PUT_LINE('PASS purchase: '||e||' -> '||expected);
 END;
 PROCEDURE expect_profile(e VARCHAR2, expected NUMBER) IS
 BEGIN
   account_for(e);
   BEGIN
     create_profile(a,'Test profile',12,f);
     RAISE_APPLICATION_ERROR(-20999,'Unexpected success');
   EXCEPTION WHEN OTHERS THEN IF SQLCODE<>expected THEN RAISE; END IF; END;
   DBMS_OUTPUT.PUT_LINE('PASS profile: '||e||' -> '||expected);
 END;
BEGIN
 SELECT plan_id INTO p FROM plans WHERE name='Basico';
 expect_purchase('nueva@example.test',0,-20004);
 expect_purchase('vigente@example.test',1,-20002);
 expect_purchase('vencida@example.test',1,-20003);
 expect_profile('vencida@example.test',-20005);
 expect_profile('limite@example.test',-20006);
 account_for('nueva@example.test');
 contract_subscription(a,p,1,'TEST-'||SYS_GUID(),s);
 create_profile(a,'Test profile',12,f);
 DBMS_OUTPUT.PUT_LINE('PASS normal purchase and profile');
 ROLLBACK;
EXCEPTION WHEN OTHERS THEN ROLLBACK; RAISE;
END;
/

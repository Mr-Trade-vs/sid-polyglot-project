-- Run once in a clean test schema. Example plans, coordinate with team.
-- Fixture accounts cannot log in until the backend supplies real password hashes.
DECLARE
    v_basic NUMBER; v_standard NUMBER; v_premium NUMBER;
    v_account NUMBER; v_sub NUMBER; v_profile NUMBER;
    v_now TIMESTAMP;
    PROCEDURE add_account(p_email VARCHAR2, p_name VARCHAR2) IS
    BEGIN
        INSERT INTO accounts(full_name,email,password_hash,created_at)
        VALUES(p_name,p_email,'!DISABLED_TEST_ACCOUNT!',v_now)
        RETURNING account_id INTO v_account;
    END;
    PROCEDURE historical(p_plan NUMBER,p_days NUMBER,p_ref VARCHAR2) IS
    BEGIN
        INSERT INTO subscriptions(account_id,plan_id,starts_at,ends_at)
        VALUES(v_account,p_plan,v_now-NUMTODSINTERVAL(p_days,'DAY'),v_now-NUMTODSINTERVAL(p_days-30,'DAY'))
        RETURNING subscription_id INTO v_sub;
        INSERT INTO payments(subscription_id,paid_at,amount,reference)
        SELECT v_sub,v_now-NUMTODSINTERVAL(p_days,'DAY'),price,p_ref FROM plans WHERE plan_id=p_plan;
    END;
BEGIN
    SELECT CAST(SYS_EXTRACT_UTC(SYSTIMESTAMP) AS TIMESTAMP)
    INTO v_now
    FROM dual;

    INSERT INTO plans(name,price,max_profiles) VALUES('Basico',15000,1) RETURNING plan_id INTO v_basic;
    INSERT INTO plans(name,price,max_profiles) VALUES('Estandar',25000,3) RETURNING plan_id INTO v_standard;
    INSERT INTO plans(name,price,max_profiles) VALUES('Premium',40000,5) RETURNING plan_id INTO v_premium;
    add_account('vigente@example.test','Cuenta vigente');
    historical(v_basic,70,'SEED-HIST-1');
    contract_subscription(v_account,v_standard,1,'SEED-VIGENTE',v_sub);
    create_profile(v_account,'Adulto',18,v_profile);
    create_profile(v_account,'Infantil',7,v_profile);
    add_account('vencida@example.test','Cuenta vencida');
    historical(v_standard,40,'SEED-VENCIDA');
    -- Privileged fixture load reconstructs retained historical profiles.
    INSERT INTO profiles(account_id,name,max_age_rating,is_active) VALUES(v_account,'Adulto',18,'1');
    INSERT INTO profiles(account_id,name,max_age_rating,is_active) VALUES(v_account,'Infantil',7,'1');
    add_account('limite@example.test','Cuenta limite');
    contract_subscription(v_account,v_basic,1,'SEED-LIMITE',v_sub);
    create_profile(v_account,'Principal',18,v_profile);
    add_account('concurrencia@example.test','Cuenta concurrencia');
    add_account('rollback@example.test','Cuenta rollback');
    add_account('nueva@example.test','Cuenta nueva');
    COMMIT;
EXCEPTION WHEN OTHERS THEN ROLLBACK; RAISE;
END;
/
SELECT a.email,p.profile_id,p.name FROM accounts a LEFT JOIN profiles p ON p.account_id=a.account_id WHERE a.email LIKE '%@example.test' ORDER BY a.email,p.profile_id;
SELECT a.email,s.subscription_id,s.plan_id,s.starts_at,s.ends_at FROM accounts a JOIN subscriptions s ON s.account_id=a.account_id WHERE a.email LIKE '%@example.test' ORDER BY a.email,s.starts_at;

SELECT object_name, status
FROM user_objects
WHERE object_type = 'PROCEDURE'
  AND object_name IN (
    'CONTRACT_SUBSCRIPTION',
    'CREATE_PROFILE',
    'SET_PROFILE_ACTIVE'
  )
  ;
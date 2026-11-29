-- =====================================================================
-- medicion_vigencia.sql (Oracle)
-- Lo llaman 02_consulta_antes.sql y 04_consulta_despues.sql.
-- Ejecuta la consulta medida para 1.000 cuentas fijas (las mismas antes
-- y después) y reporta el tiempo total y el promedio por consulta.
-- =====================================================================

DECLARE
  TYPE t_ids IS TABLE OF accounts.account_id%TYPE;
  v_ids     t_ids;
  v_t0      PLS_INTEGER;
  v_cs      PLS_INTEGER;
  v_filas   PLS_INTEGER := 0;
BEGIN
  -- Muestra determinista: 1 de cada 20 cuentas de volumen, máximo 1.000
  SELECT account_id
  BULK COLLECT INTO v_ids
  FROM (SELECT account_id,
               ROW_NUMBER() OVER (ORDER BY account_id) AS rn
        FROM accounts
        WHERE email LIKE 'perf\_%' ESCAPE '\')
  WHERE MOD(rn, 20) = 0
    AND rn <= 20000;

  -- Calentamiento (cargar bloques en caché para que antes y después
  -- se comparen en las mismas condiciones)
  FOR i IN 1 .. LEAST(50, v_ids.COUNT) LOOP
    FOR r IN (SELECT s.subscription_id, s.plan_id, s.starts_at, s.ends_at
              FROM subscriptions s
              WHERE s.account_id = v_ids(i)
                AND s.starts_at <= SYS_EXTRACT_UTC(SYSTIMESTAMP)
                AND s.ends_at   >  SYS_EXTRACT_UTC(SYSTIMESTAMP)) LOOP
      NULL;
    END LOOP;
  END LOOP;

  v_t0 := DBMS_UTILITY.GET_TIME;   -- centésimas de segundo

  FOR i IN 1 .. v_ids.COUNT LOOP
    FOR r IN (SELECT s.subscription_id, s.plan_id, s.starts_at, s.ends_at
              FROM subscriptions s
              WHERE s.account_id = v_ids(i)
                AND s.starts_at <= SYS_EXTRACT_UTC(SYSTIMESTAMP)
                AND s.ends_at   >  SYS_EXTRACT_UTC(SYSTIMESTAMP)) LOOP
      v_filas := v_filas + 1;
    END LOOP;
  END LOOP;

  v_cs := DBMS_UTILITY.GET_TIME - v_t0;

  DBMS_OUTPUT.PUT_LINE('--- Medición: &1 ---');
  DBMS_OUTPUT.PUT_LINE('Consultas ejecutadas : ' || v_ids.COUNT);
  DBMS_OUTPUT.PUT_LINE('Filas devueltas      : ' || v_filas);
  DBMS_OUTPUT.PUT_LINE('Tiempo total (ms)    : ' || v_cs * 10);
  DBMS_OUTPUT.PUT_LINE('Promedio (ms/consulta): ' ||
                       TO_CHAR(v_cs * 10 / GREATEST(v_ids.COUNT, 1), 'FM9990.000'));
END;
/

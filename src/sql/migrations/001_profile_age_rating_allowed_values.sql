-- Run as the schema owner on an existing installation.
-- It preserves the current constraint if any profile has a non-supported rating.
DECLARE
    v_invalid_count NUMBER;
BEGIN
    SELECT COUNT(*)
    INTO v_invalid_count
    FROM profiles
    WHERE max_age_rating NOT IN (0, 7, 12, 15, 18);

    IF v_invalid_count > 0 THEN
        RAISE_APPLICATION_ERROR(
            -20008,
            'Corrija los perfiles con clasificaciones distintas de 0, 7, 12, 15 o 18 antes de aplicar la migracion.'
        );
    END IF;

    EXECUTE IMMEDIATE 'ALTER TABLE profiles DROP CONSTRAINT ck_profiles_age_rating';
    EXECUTE IMMEDIATE 'ALTER TABLE profiles ADD CONSTRAINT ck_profiles_age_rating CHECK (max_age_rating IN (0, 7, 12, 15, 18))';
END;
/

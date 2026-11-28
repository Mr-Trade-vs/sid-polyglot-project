-- TEMPLATE: owner executes after DBA creates a separate application user.
-- Replace APP_USER with actual assigned username; do not execute blindly.
-- Application must use authenticated account ID server-side.
GRANT SELECT ON accounts TO APP_USER;
GRANT INSERT ON accounts TO APP_USER;
GRANT SELECT ON profiles TO APP_USER;
GRANT UPDATE (name,max_age_rating) ON profiles TO APP_USER;
GRANT SELECT ON plans TO APP_USER;
GRANT SELECT ON subscriptions TO APP_USER;
GRANT SELECT ON payments TO APP_USER;
GRANT EXECUTE ON contract_subscription TO APP_USER;
GRANT EXECUTE ON create_profile TO APP_USER;
GRANT EXECUTE ON set_profile_active TO APP_USER;
-- No direct INSERT/UPDATE/DELETE on subscriptions/payments, or profile activation.
-- If the application needs other operations, review and grant only those required.

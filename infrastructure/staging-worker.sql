-- Provision a separate, unprivileged campuscharts_worker login first.
-- Do not create or change the deployment marker here. Bootstrap owns it.
GRANT USAGE ON SCHEMA cc_meta,staff TO campuscharts_worker;
GRANT SELECT ON cc_meta.migrations,staff.deployment TO campuscharts_worker;
GRANT SELECT,INSERT,UPDATE ON staff.heartbeat TO campuscharts_worker;

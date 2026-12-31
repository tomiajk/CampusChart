-- Keep a historical actor UUID without preventing M01 erasure of a fully
-- offboarded account. Authorization always joins a live M01 identity.
ALTER TABLE staff.principal DROP CONSTRAINT principal_account_fkey;
CREATE FUNCTION staff.protect_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS(SELECT FROM staff.entitlement WHERE account=NEW.account_id AND role='owner' AND revoked_at IS NULL) THEN
  PERFORM pg_advisory_xact_lock(150028);
  IF NOT EXISTS(SELECT FROM staff.live WHERE role='owner' AND account<>NEW.account_id) THEN
   RAISE EXCEPTION 'final owner' USING ERRCODE='23505';
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER protect_owner BEFORE UPDATE OF administrative_suspend,suspended ON profiles.owner
 FOR EACH ROW WHEN (NEW.suspended AND NOT OLD.suspended) EXECUTE FUNCTION staff.protect_owner();
CREATE TRIGGER protect_owner BEFORE INSERT ON identity.deletion
 FOR EACH ROW EXECUTE FUNCTION staff.protect_owner();

-- A deployment observation records switch names only. It must never retain
-- database URLs, provider configuration or any other secret.
CREATE TABLE staff.configuration (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 environment text NOT NULL REFERENCES staff.deployment(environment),
 enabled text[] NOT NULL,
 observed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX configuration_time ON staff.configuration(environment,id DESC);

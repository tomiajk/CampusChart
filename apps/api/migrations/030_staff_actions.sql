-- Persist a preview fingerprint rather than copying private domain reasons.
CREATE TABLE staff.action (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 environment text NOT NULL REFERENCES staff.deployment(environment),
 operation text NOT NULL,
 target text NOT NULL,
 fingerprint bytea NOT NULL,
 proposer uuid NOT NULL REFERENCES staff.principal,
 proposer_version bigint NOT NULL,
 role text NOT NULL REFERENCES staff.role,
 created_at timestamptz NOT NULL DEFAULT now(),
 approved_by uuid REFERENCES staff.principal,
 approved_at timestamptz,
 CHECK(approved_by IS DISTINCT FROM proposer)
);
CREATE INDEX review_action ON staff.action(environment,operation,target,created_at) WHERE approved_at IS NULL;

-- Grant the matching M14 queue memberships on provisioning. These are
-- necessary but insufficient without a live scoped role at request time.
CREATE FUNCTION staff.queue_membership() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO moderation.grant_scope(account,queue)
 SELECT NEW.account,unnest(CASE NEW.role
 WHEN 'moderator' THEN ARRAY['general','conduct','safety']
 WHEN 'rights' THEN ARRAY['rights']
 WHEN 'integrity' THEN ARRAY['integrity']
 WHEN 'appeals' THEN ARRAY['general','conduct','safety','rights','integrity']
 ELSE ARRAY[]::text[] END) ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
CREATE TRIGGER queue_membership AFTER INSERT ON staff.entitlement
 FOR EACH ROW EXECUTE FUNCTION staff.queue_membership();

-- Existing signed-in decisions may not reuse an old step-up after suspension.
CREATE FUNCTION staff.suspend_session() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 DELETE FROM staff.session WHERE account=NEW.account_id;
 UPDATE identity.session SET authenticator_until=NULL WHERE account_id=NEW.account_id;
 RETURN NEW;
END $$;
CREATE TRIGGER suspend_session AFTER UPDATE OF suspended,administrative_suspend ON profiles.owner
 FOR EACH ROW WHEN (NEW.suspended) EXECUTE FUNCTION staff.suspend_session();
CREATE TRIGGER deleting_session AFTER INSERT ON identity.deletion
 FOR EACH ROW EXECUTE FUNCTION staff.suspend_session();
ALTER TABLE discovery.pick ADD COLUMN proposed_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE staff.audit ADD COLUMN approval uuid;
ALTER TABLE staff.audit ADD COLUMN summary text NOT NULL DEFAULT 'recorded';

-- Preserve M14 conflict detection and require the corresponding M15 role
-- in the live workspace. A queue grant alone is never an authorization.
ALTER VIEW moderation.allowed RENAME TO eligible_reviewer;
CREATE VIEW moderation.allowed AS
 SELECT m.* FROM moderation.eligible_reviewer m
 WHERE nullif(current_setting('staff.reviewer',true),'') IS NULL OR
 (m.reviewer::text=current_setting('staff.reviewer',true) AND EXISTS(
 SELECT FROM staff.live l WHERE l.account=m.reviewer AND (l.scope='*' OR l.scope=m.id::text)
 AND l.role=CASE WHEN EXISTS(SELECT FROM moderation.ticket t WHERE t.id=m.id AND t.appeal_track) THEN 'appeals' WHEN m.queue='rights' THEN 'rights'
 WHEN m.queue='integrity' THEN 'integrity' ELSE 'moderator' END));

-- A generation change (including account recovery) invalidates the secondary
-- credential even when M01 deliberately retains the current browser.
CREATE FUNCTION staff.reset() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 DELETE FROM staff.session WHERE account=NEW.id;
 UPDATE identity.session SET authenticator_until=NULL WHERE account_id=NEW.id;
 RETURN NEW;
END $$;
CREATE TRIGGER reset_staff AFTER UPDATE OF generation,staff ON identity.account
 FOR EACH ROW EXECUTE FUNCTION staff.reset();
CREATE FUNCTION staff.freeze_payload() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.proposer_version<>OLD.proposer_version OR (OLD.approver_version IS NOT NULL AND NEW.approver_version IS DISTINCT FROM OLD.approver_version) OR (NEW.id,NEW.environment,NEW.proposer,NEW.target,NEW.role,NEW.scope,NEW.minutes,NEW.version,NEW.generation,NEW.reference,NEW.created_at)
 IS DISTINCT FROM
 (OLD.id,OLD.environment,OLD.proposer,OLD.target,OLD.role,OLD.scope,OLD.minutes,OLD.version,OLD.generation,OLD.reference,OLD.created_at)
 OR OLD.accepted_at IS NOT NULL OR (OLD.approver IS NOT NULL AND NEW.approver IS DISTINCT FROM OLD.approver)
 THEN RAISE EXCEPTION 'immutable proposal'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER lock_payload BEFORE UPDATE ON staff.proposal FOR EACH ROW EXECUTE FUNCTION staff.freeze_payload();
ALTER TABLE staff.proposal ADD COLUMN proposer_version bigint NOT NULL DEFAULT 0;
ALTER TABLE staff.proposal ADD COLUMN approver_version bigint;
CREATE TABLE staff.heartbeat (
 environment text PRIMARY KEY REFERENCES staff.deployment(environment),
 observed_at timestamptz NOT NULL DEFAULT now(),
 healthy boolean NOT NULL
);

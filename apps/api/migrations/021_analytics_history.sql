-- Fan profiles have no membership.period history. Keep only affiliation
-- changes needed to reconstruct the boundary, including the last prior value.
CREATE TABLE analytics.affiliation (
 account uuid REFERENCES identity.account ON DELETE CASCADE,
 changed_at timestamptz DEFAULT clock_timestamp(),
 institution uuid,
 PRIMARY KEY(account,changed_at)
);
INSERT INTO analytics.affiliation(account,institution) SELECT account_id,affiliation FROM profiles.owner;
CREATE FUNCTION analytics.remember() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' OR NEW.affiliation IS DISTINCT FROM OLD.affiliation THEN
 INSERT INTO analytics.affiliation(account,institution) VALUES(NEW.account_id,NEW.affiliation);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER remember AFTER INSERT OR UPDATE OF affiliation ON profiles.owner
 FOR EACH ROW EXECUTE FUNCTION analytics.remember();

-- Invalidate jobs on loss of an accepted primary credit even if permission
-- returns before the periodic maintenance pass.
CREATE FUNCTION analytics.cancel_song() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE analytics.export e SET cancelled=true WHERE e.song=coalesce(NEW.song,OLD.song)
 AND NOT EXISTS(SELECT FROM analytics.access a WHERE a.account_id=e.account AND a.song=e.song);
 RETURN NULL;
END $$;
CREATE TRIGGER cancel_credit AFTER DELETE OR UPDATE ON music.credit FOR EACH ROW EXECUTE FUNCTION analytics.cancel_song();
CREATE FUNCTION analytics.cancel_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE analytics.export e SET cancelled=true WHERE e.song=NEW.id
 AND NOT EXISTS(SELECT FROM analytics.access a WHERE a.account_id=e.account AND a.song=e.song);
 RETURN NULL;
END $$;
CREATE TRIGGER cancel_revision AFTER UPDATE OF published ON music.song FOR EACH ROW EXECUTE FUNCTION analytics.cancel_revision();
CREATE FUNCTION analytics.cancel_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE analytics.export SET cancelled=true WHERE account=NEW.account_id;
 RETURN NULL;
END $$;
CREATE TRIGGER cancel_owner AFTER UPDATE OF inactive_since ON profiles.artist
 FOR EACH ROW WHEN(NEW.inactive_since IS NOT NULL) EXECUTE FUNCTION analytics.cancel_owner();
CREATE TRIGGER cancel_deleting AFTER INSERT ON identity.deletion
 FOR EACH ROW EXECUTE FUNCTION analytics.cancel_owner();
CREATE TRIGGER cancel_suspended AFTER UPDATE OF suspended ON profiles.owner
 FOR EACH ROW WHEN(NEW.suspended) EXECUTE FUNCTION analytics.cancel_owner();

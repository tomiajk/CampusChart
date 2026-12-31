-- Serialize fan writes against erasure even when the worker snapshot is old.
ALTER TABLE badges.award ADD COLUMN fan_account uuid GENERATED ALWAYS AS
 (CASE WHEN subject='fan' AND source='fan' THEN subject_id END) STORED REFERENCES identity.account ON DELETE CASCADE;

CREATE TABLE badges.pin (
 artist uuid REFERENCES profiles.artist ON DELETE CASCADE,
 slot integer CHECK(slot BETWEEN 1 AND 3),
 award bigint UNIQUE NOT NULL REFERENCES badges.award ON DELETE CASCADE,
 PRIMARY KEY(artist,slot)
);
CREATE FUNCTION badges.unpin() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 DELETE FROM badges.pin WHERE award=NEW.id;
 RETURN NEW;
END $$;
CREATE TRIGGER unpin AFTER UPDATE OF revoked_at ON badges.award FOR EACH ROW
 WHEN(NEW.revoked_at IS NOT NULL) EXECUTE FUNCTION badges.unpin();

-- Record an independent appeal decision separately from the worker event
-- that eventually restores an award after checking the original facts.
CREATE TABLE badges.review (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 award bigint NOT NULL REFERENCES badges.award ON DELETE CASCADE,
 reviewer uuid NOT NULL,
 action text NOT NULL CHECK(action IN ('revoke','reconsider')),
 reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 500),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

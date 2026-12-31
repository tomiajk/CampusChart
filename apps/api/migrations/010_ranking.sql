CREATE SCHEMA ranking;

-- This version is a simulation, never an approval for official publication.
CREATE TABLE ranking.ruleset (
 version text PRIMARY KEY,
 model jsonb NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 simulated_at timestamptz,
 approved_by uuid,
 effective_from timestamptz,
 CHECK(effective_from IS NULL OR (simulated_at IS NOT NULL AND approved_by IS NOT NULL AND effective_from>=simulated_at))
);
INSERT INTO ranking.ruleset(version,model) VALUES('ng-v1',
 '{"scale":60,"song_like":3,"save":4,"song_cap":5,"follow":5,"artist_like":2,"direct_cap":6,"music_cap":10,"minimum_supporters":5,"minimum_entries":3,"tie":"sha256-v1"}');

-- Never extrapolate the current mutable state backwards across deployment.
-- A hard erasure removes M03/M07 source rows, advancing the safe replay floor
-- for new snapshots only. Already frozen runs are independent of live rows.
CREATE TABLE ranking.coverage (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 since timestamptz NOT NULL
);
CREATE TABLE ranking.status (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 kind text NOT NULL CHECK(kind IN ('account','artist','song')),
 subject uuid NOT NULL,
 effective_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 active boolean NOT NULL,
 owner_id uuid,
 revision integer
);
CREATE INDEX status_lookup ON ranking.status(kind,subject,effective_at DESC,id DESC);

CREATE VIEW ranking.account_state AS
 SELECT a.id,a.email_verified_at IS NOT NULL AND NOT coalesce(o.suspended,false)
 AND NOT EXISTS(SELECT FROM identity.deletion d WHERE d.account_id=a.id) active
 FROM identity.account a LEFT JOIN profiles.owner o ON o.account_id=a.id;

-- Install writers before seeding the baseline in this migration transaction.
CREATE FUNCTION ranking.capture_account() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 who uuid;
BEGIN
 IF TG_TABLE_NAME='account' THEN
   IF TG_OP='DELETE' THEN
     UPDATE ranking.coverage SET since=clock_timestamp();
     INSERT INTO ranking.status(kind,subject,active) VALUES('account',OLD.id,false);
     RETURN OLD;
   END IF;
   who:=NEW.id;
 ELSIF TG_OP='DELETE' THEN who:=OLD.account_id;
 ELSE who:=NEW.account_id;
 END IF;
 INSERT INTO ranking.status(kind,subject,active)
 SELECT 'account',id,active FROM ranking.account_state WHERE id=who;
 RETURN NULL;
END $$;
CREATE TRIGGER account_rank AFTER INSERT OR UPDATE OF email_verified_at OR DELETE ON identity.account
 FOR EACH ROW EXECUTE FUNCTION ranking.capture_account();
CREATE TRIGGER suspension_rank AFTER INSERT OR UPDATE OF suspended OR DELETE ON profiles.owner
 FOR EACH ROW EXECUTE FUNCTION ranking.capture_account();
CREATE TRIGGER deletion_rank AFTER INSERT OR DELETE ON identity.deletion
 FOR EACH ROW EXECUTE FUNCTION ranking.capture_account();

CREATE FUNCTION ranking.capture_artist() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN
   INSERT INTO ranking.status(kind,subject,active,owner_id) VALUES('artist',OLD.id,false,OLD.account_id);
 ELSE
   INSERT INTO ranking.status(kind,subject,active,owner_id) VALUES('artist',NEW.id,NEW.inactive_since IS NULL,NEW.account_id);
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER artist_rank AFTER INSERT OR UPDATE OF inactive_since OR DELETE ON profiles.artist
 FOR EACH ROW EXECUTE FUNCTION ranking.capture_artist();
CREATE FUNCTION ranking.capture_song() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.published IS NOT NULL AND (OLD.published IS DISTINCT FROM NEW.published OR OLD.archived<>NEW.archived) THEN
   INSERT INTO ranking.status(kind,subject,active,owner_id,revision)
   VALUES('song',NEW.id,NOT NEW.archived,NEW.artist,NEW.published);
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER song_rank AFTER UPDATE OF published,archived ON music.song
 FOR EACH ROW EXECUTE FUNCTION ranking.capture_song();

INSERT INTO ranking.status(kind,subject,active) SELECT 'account',id,active FROM ranking.account_state;
INSERT INTO ranking.status(kind,subject,active,owner_id) SELECT 'artist',id,inactive_since IS NULL,account_id FROM profiles.artist;
INSERT INTO ranking.status(kind,subject,active,owner_id,revision)
 SELECT 'song',id,NOT archived,artist,published FROM music.song WHERE published IS NOT NULL;
INSERT INTO ranking.coverage(since) VALUES(clock_timestamp());

-- Integrity classification is separate from a sanction. It may exclude an
-- event or song, but cannot assign an arbitrary number of points.
CREATE TABLE ranking.decision (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 kind text NOT NULL CHECK(kind IN ('event','song')),
 subject text NOT NULL,
 state text NOT NULL CHECK(state IN ('pending','eligible','duplicate','ineligible','flagged','quarantined','confirmed_fraud','restored')),
 reviewer uuid NOT NULL,
 evidence text NOT NULL CHECK(length(trim(evidence)) BETWEEN 1 AND 1000),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX latest_review ON ranking.decision(kind,subject,id DESC);

CREATE TABLE ranking.run (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 requester uuid NOT NULL,
 request_id uuid NOT NULL,
 cadence text NOT NULL CHECK(cadence IN ('weekly','monthly','yearly')),
 starts_at timestamptz NOT NULL,
 ends_at timestamptz NOT NULL,
 cutoff timestamptz NOT NULL,
 version text NOT NULL REFERENCES ranking.ruleset,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 watermark bigint NOT NULL,
 inputs jsonb NOT NULL,
 input_hash text NOT NULL,
 state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','completed','blocked')),
 checksum text,
 result jsonb,
 finished_at timestamptz,
 UNIQUE(requester,request_id),
 CHECK(starts_at<cutoff AND cutoff<=ends_at),
 CHECK((state='completed')=(result IS NOT NULL AND checksum IS NOT NULL))
);
CREATE INDEX pending_rankings ON ranking.run(created_at) WHERE state='queued';
CREATE TABLE ranking.event (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 run_id uuid NOT NULL UNIQUE REFERENCES ranking.run ON DELETE CASCADE,
 kind text NOT NULL DEFAULT 'RankingRunCompleted' CHECK(kind='RankingRunCompleted'),
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE FUNCTION ranking.immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'immutable ranking record';
END $$;
CREATE TRIGGER immutable_rules BEFORE UPDATE OR DELETE ON ranking.ruleset FOR EACH ROW EXECUTE FUNCTION ranking.immutable();
CREATE TRIGGER immutable_decision BEFORE UPDATE OR DELETE ON ranking.decision FOR EACH ROW EXECUTE FUNCTION ranking.immutable();
CREATE TRIGGER sealed_run BEFORE UPDATE ON ranking.run FOR EACH ROW
 WHEN (OLD.state<>'queued' OR (to_jsonb(OLD)-ARRAY['state','checksum','result','finished_at']) IS DISTINCT FROM
 (to_jsonb(NEW)-ARRAY['state','checksum','result','finished_at'])) EXECUTE FUNCTION ranking.immutable();

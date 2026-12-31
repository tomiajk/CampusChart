CREATE SCHEMA integrations;

-- A claim is an artist assertion. Only a reviewed recording reserves a
-- provider ID, preventing an unreviewed paste from squatting on another song.
CREATE TABLE integrations.claim (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 song uuid NOT NULL REFERENCES music.song ON DELETE CASCADE,
 provider text NOT NULL CHECK(provider IN ('youtube','spotify','apple','soundcloud','audiomack')),
 recording text NOT NULL,
 url text NOT NULL,
 state text NOT NULL DEFAULT 'unconfirmed' CHECK(state IN
 ('unconfirmed','pending','confirmed','evidence_required','rejected','disputed','revoked','unavailable')),
 version integer NOT NULL DEFAULT 1,
 preferred boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 declared_at timestamptz,
 evidence text NOT NULL DEFAULT '',
 UNIQUE(id,song,provider,recording),
 CHECK(NOT preferred OR state='confirmed')
);
CREATE INDEX artist_links ON integrations.claim(song,created_at);
CREATE UNIQUE INDEX active_claim ON integrations.claim(song,provider,recording)
 WHERE state IN ('pending','confirmed','evidence_required','disputed','unavailable');
CREATE UNIQUE INDEX preferred_link ON integrations.claim(song) WHERE preferred;
CREATE TABLE integrations.recording (
 provider text NOT NULL,
 recording text NOT NULL,
 song uuid NOT NULL REFERENCES music.song ON DELETE CASCADE,
 PRIMARY KEY(provider,recording)
);
CREATE TABLE integrations.review (
 claim uuid NOT NULL REFERENCES integrations.claim ON DELETE CASCADE,
 version integer NOT NULL,
 reviewer uuid NOT NULL,
 decision text NOT NULL,
 reason text NOT NULL,
 decided_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(claim,version)
);
CREATE TABLE integrations.report (
 claim uuid NOT NULL REFERENCES integrations.claim ON DELETE CASCADE,
 reporter uuid NOT NULL,
 category text NOT NULL CHECK(category IN ('broken','private','incorrect','ownership')),
 reported_at timestamptz NOT NULL DEFAULT now(),
 resolved_at timestamptz,
 PRIMARY KEY(claim,reporter)
);
CREATE VIEW integrations.public_link AS
 SELECT c.id,c.song,c.provider,c.recording,c.url,c.preferred
 FROM integrations.claim c JOIN integrations.recording USING(song,provider,recording)
 JOIN music.catalogue s ON s.id=c.song
 WHERE c.state='confirmed';

-- M01 login grants are never reused here. The browser holds the random state
-- and PostgreSQL holds its digest and a sealed, short-lived PKCE verifier.
CREATE TABLE integrations.flow (
 digest bytea PRIMARY KEY,
 artist uuid NOT NULL REFERENCES profiles.artist ON DELETE CASCADE,
 verifier bytea NOT NULL,
 expires timestamptz NOT NULL DEFAULT now()+interval '10 minutes',
 requested_channel text NOT NULL,
 UNIQUE(artist)
);
CREATE TABLE integrations.connection (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 artist uuid NOT NULL REFERENCES profiles.artist ON DELETE CASCADE,
 provider text NOT NULL CHECK(provider='youtube'),
 external_id text NOT NULL,
 primary_account boolean NOT NULL,
 scope text NOT NULL,
 credential bytea NOT NULL,
 expires timestamptz NOT NULL,
 connected_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(provider,external_id)
);
CREATE UNIQUE INDEX primary_account ON integrations.connection(artist,provider) WHERE primary_account;
CREATE TABLE integrations.event (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 artist uuid NOT NULL,
 subject uuid,
 kind text NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT now()
);
-- Preserve only the encrypted revocation task when the local grant disappears.
-- A provider outage cannot leave a usable local connection after disconnect.
CREATE TABLE integrations.revocation (
 id uuid PRIMARY KEY,
 artist uuid NOT NULL,
 credential bytea NOT NULL,
 attempts integer NOT NULL DEFAULT 0,
 due timestamptz NOT NULL DEFAULT now(),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION integrations.queue_revoke() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO integrations.revocation(id,artist,credential) VALUES(OLD.id,OLD.artist,OLD.credential);
 INSERT INTO integrations.event(artist,subject,kind) VALUES(OLD.artist,OLD.id,'Disconnected');
 RETURN OLD;
END $$;
CREATE TRIGGER revoke_grant AFTER DELETE ON integrations.connection
 FOR EACH ROW EXECUTE FUNCTION integrations.queue_revoke();

CREATE FUNCTION integrations.stop_access() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 target uuid;
BEGIN
 SELECT id INTO target FROM profiles.artist WHERE account_id=NEW.account_id;
 DELETE FROM integrations.flow WHERE artist=target;
 DELETE FROM integrations.connection WHERE artist=target;
 RETURN NEW;
END $$;
CREATE TRIGGER stop_on_conversion AFTER UPDATE OF inactive_since ON profiles.artist
 FOR EACH ROW WHEN (NEW.inactive_since IS NOT NULL) EXECUTE FUNCTION integrations.stop_access();
CREATE TRIGGER stop_on_erasure AFTER INSERT ON identity.deletion
 FOR EACH ROW EXECUTE FUNCTION integrations.stop_access();

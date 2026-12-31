CREATE SCHEMA moderation;

-- Staff status alone does not confer access to confidential queues.
CREATE TABLE moderation.grant_scope (
 account uuid REFERENCES identity.account ON DELETE CASCADE,
 queue text CHECK(queue IN ('general','rights','safety','integrity','conduct')),
 PRIMARY KEY(account,queue)
);
CREATE TABLE moderation.ticket (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 kind text NOT NULL CHECK(kind IN ('artist','account','song','artwork','credit','link','institution','chart','award','location')),
 target text NOT NULL,
 revision text NOT NULL,
 category text NOT NULL,
 queue text NOT NULL CHECK(queue IN ('general','rights','safety','integrity','conduct')),
 priority integer NOT NULL CHECK(priority BETWEEN 1 AND 4),
 state text NOT NULL DEFAULT 'received' CHECK(state IN ('received','triaged','assigned','investigating','awaiting','pending_approval','resolved','dismissed','appealed','closed')),
 version bigint NOT NULL DEFAULT 1 CHECK(version>0),
 assigned uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 triage_due timestamptz NOT NULL,
 action_due timestamptz NOT NULL,
 due timestamptz NOT NULL,
 finalized timestamptz,
 hold_until timestamptz,
 hold_reason text,
 CHECK((hold_until IS NULL)=(hold_reason IS NULL))
);
CREATE UNIQUE INDEX one_open ON moderation.ticket(kind,target,revision,category)
 WHERE finalized IS NULL;
CREATE INDEX triage ON moderation.ticket(queue,priority,due);
CREATE TABLE moderation.party (
 ticket uuid REFERENCES moderation.ticket ON DELETE CASCADE,
 account uuid REFERENCES identity.account ON DELETE CASCADE,
 PRIMARY KEY(ticket,account)
);
CREATE TABLE moderation.report (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 ticket uuid NOT NULL REFERENCES moderation.ticket ON DELETE CASCADE,
 reporter uuid REFERENCES identity.account ON DELETE SET NULL,
 explanation text CHECK(length(explanation) BETWEEN 1 AND 2000),
 reference text,
 contact text,
 rights jsonb,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reports_by_owner ON moderation.report(reporter,created_at);
CREATE INDEX reports_by_ticket ON moderation.report(ticket);
CREATE TABLE moderation.throttle (
 digest bytea NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX guest_rate ON moderation.throttle(digest,created_at);

CREATE TABLE moderation.history (
 ticket uuid REFERENCES moderation.ticket ON DELETE CASCADE,
 version bigint,
 actor uuid,
 state text NOT NULL,
 reason text,
 due timestamptz NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(ticket,version)
);
CREATE TABLE moderation.access_log (
 ticket uuid REFERENCES moderation.ticket ON DELETE CASCADE,
 actor uuid NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE moderation.decision (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 ticket uuid NOT NULL REFERENCES moderation.ticket ON DELETE CASCADE,
 version bigint NOT NULL,
 reviewer uuid NOT NULL,
 approver uuid,
 action text NOT NULL CHECK(action IN ('dismiss','warn','correct','refer','hold','suspend','remove','uphold','overturn','remand','amend')),
 hours integer NOT NULL CHECK(hours IN (0,24,168,720)),
 reason text NOT NULL,
 issued timestamptz,
 appeal_until timestamptz,
 UNIQUE(ticket,version),
 CHECK(approver IS DISTINCT FROM reviewer)
);
CREATE TABLE moderation.appeal (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 decision uuid NOT NULL UNIQUE REFERENCES moderation.decision ON DELETE CASCADE,
 appellant uuid REFERENCES identity.account ON DELETE SET NULL,
 explanation text CHECK(length(explanation) BETWEEN 1 AND 2000),
 reference text,
 created_at timestamptz NOT NULL DEFAULT now(),
 outcome uuid UNIQUE REFERENCES moderation.decision ON DELETE CASCADE
);
-- Each hold has its own lifetime. Reversing one must never clear a second
-- case or a pre-existing administrative suspension.
CREATE TABLE moderation.sanction (
 decision uuid PRIMARY KEY REFERENCES moderation.decision ON DELETE RESTRICT,
 kind text NOT NULL,
 target text NOT NULL,
 review_at timestamptz,
 released_at timestamptz
);
CREATE INDEX restrictions ON moderation.sanction(kind,target) WHERE released_at IS NULL;
CREATE TABLE moderation.event (
 decision uuid PRIMARY KEY REFERENCES moderation.decision ON DELETE CASCADE,
 event_type text NOT NULL DEFAULT 'ModerationDecisionRecorded',
 destination text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 processed_at timestamptz
);

CREATE FUNCTION moderation.blocked(k text,t text) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT FROM moderation.sanction WHERE kind=k AND target=t AND released_at IS NULL)
$$;
CREATE OR REPLACE VIEW music.catalogue AS
 SELECT s.id,s.artist,r.num,r.metadata,r.artwork,p.published_at
 FROM music.song s JOIN music.revision r ON (s.id,s.published)=(r.song,r.num)
 JOIN music.submission p ON (p.song,p.num)=(r.song,r.num) AND p.state='published'
 JOIN music.artist a ON a.id=s.artist
 WHERE NOT s.archived AND NOT moderation.blocked('song',s.id::text);
CREATE OR REPLACE VIEW integrations.public_link AS
 SELECT c.id,c.song,c.provider,c.recording,c.url,c.preferred
 FROM integrations.claim c JOIN integrations.recording USING(song,provider,recording)
 JOIN music.catalogue s ON s.id=c.song
 WHERE c.state='confirmed' AND NOT moderation.blocked('link',c.id::text);

-- Preserve the underlying M02 administrative flag independently. Existing
-- readers use the effective suspension, including after a moderation rollback.
ALTER TABLE profiles.owner ADD COLUMN administrative_suspend boolean NOT NULL DEFAULT false;
UPDATE profiles.owner SET administrative_suspend=suspended;
CREATE FUNCTION moderation.effective() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 NEW.suspended:=NEW.administrative_suspend OR moderation.blocked('account',NEW.account_id::text);
 RETURN NEW;
END $$;
CREATE TRIGGER effective BEFORE UPDATE OF administrative_suspend ON profiles.owner
 FOR EACH ROW EXECUTE FUNCTION moderation.effective();

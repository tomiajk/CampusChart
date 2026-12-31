CREATE SCHEMA engagement;

-- All engagements use the M01 account, including when the fan is an artist.
-- Target IDs are UUID strings except for the integer M05 genre catalogue.
CREATE TABLE engagement.relationship (
 actor uuid NOT NULL REFERENCES identity.account ON DELETE CASCADE,
 action text NOT NULL,
 kind text NOT NULL,
 target text NOT NULL,
 added_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(actor,action,kind,target),
 CHECK ((kind='artist' AND action IN ('follow','like','favourite','mute','block'))
    OR (kind='song' AND action IN ('like','save'))
    OR (kind IN ('institution','genre') AND action='follow'))
);
CREATE INDEX audience ON engagement.relationship(kind,target,action);
CREATE INDEX library_date ON engagement.relationship(actor,added_at DESC);

-- Append-only transitions double as the transactional outbox. Keep the original
-- acquisition separate from later reactivations and from annual recap counts.
CREATE TABLE engagement.event (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 actor uuid NOT NULL REFERENCES identity.account ON DELETE CASCADE,
 action text NOT NULL,
 kind text NOT NULL,
 target text NOT NULL,
 active boolean NOT NULL,
 artist uuid,
 institution uuid,
 genre text,
 eligible boolean NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 event_type text NOT NULL DEFAULT 'EngagementChanged',
 CHECK(action IN ('like','follow','save','favourite','block','mute'))
);
CREATE INDEX engagement_replay ON engagement.event(actor,action,kind,target,id);
CREATE INDEX engagement_recap ON engagement.event(actor,occurred_at) WHERE active;
CREATE VIEW engagement.acquisition AS
 SELECT DISTINCT ON(actor,action,kind,target) * FROM engagement.event
 WHERE active AND eligible AND (action='like' OR action='save' OR (kind='artist' AND action='follow'))
 ORDER BY actor,action,kind,target,id;
CREATE VIEW engagement.annual AS
 SELECT DISTINCT ON(actor,year,action,kind,target) * FROM (
 SELECT e.*,extract(year FROM occurred_at AT TIME ZONE 'Africa/Lagos')::integer AS year
 FROM engagement.event e WHERE active AND action IN ('follow','like','save','favourite')
 ) positives ORDER BY actor,year,action,kind,target,id;

-- No provider in this key. An outbound click never establishes playback.
CREATE TABLE engagement.daily (
 actor uuid NOT NULL REFERENCES identity.account ON DELETE CASCADE,
 action text NOT NULL CHECK(action IN ('view','share','outbound')),
 kind text NOT NULL,
 target text NOT NULL,
 day date NOT NULL DEFAULT (clock_timestamp() AT TIME ZONE 'Africa/Lagos')::date,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(actor,day,action,kind,target)
);
CREATE TABLE engagement.history (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 actor uuid NOT NULL REFERENCES identity.account ON DELETE CASCADE,
 action text NOT NULL CHECK(action IN ('view','outbound','search')),
 kind text NOT NULL,
 target text NOT NULL,
 provider text,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX recent ON engagement.history(actor,action,id DESC);
CREATE INDEX history_expiry ON engagement.history(occurred_at);
CREATE TABLE engagement.preference (
 actor uuid PRIMARY KEY REFERENCES identity.account ON DELETE CASCADE,
 settings jsonb NOT NULL CHECK(jsonb_typeof(settings)='object')
);
CREATE TABLE engagement.throttle (
 actor uuid NOT NULL REFERENCES identity.account ON DELETE CASCADE,
 action text NOT NULL,
 bucket timestamptz NOT NULL,
 attempts integer NOT NULL,
 PRIMARY KEY(actor,action)
);
CREATE TABLE engagement.policy (
 action text PRIMARY KEY,
 per_minute integer NOT NULL CHECK(per_minute>0)
);
INSERT INTO engagement.policy VALUES ('follow',30),('favourite',30),('outbound',30),
 ('like',60),('save',60),('share',20),('view',60),('search',60),('block',30),('mute',30);

-- Public metadata only. The owner ID and snapshot institution are internal
-- authorization inputs and must never be projected through the library API.
CREATE VIEW engagement.target AS
 SELECT 'artist'::text kind,a.id::text target,a.username name,a.id artist,a.account_id owner,
 a.username artist_name,a.institution_id institution,
 coalesce((v.settings->>'institution')::boolean,true) show_campus,
 p.details->>'primary_genre' genre,coalesce((v.settings->>'sharing')::boolean,true) shareable
 FROM music.artist a JOIN profiles.artist p ON p.id=a.id LEFT JOIN profiles.privacy v ON v.artist_id=a.id
 UNION ALL
 SELECT 'song',s.id::text,s.metadata->>'title',a.id,a.account_id,a.username,a.institution_id,
 coalesce((v.settings->>'institution')::boolean,true),g.name,true
 FROM music.catalogue s JOIN music.artist a ON a.id=s.artist LEFT JOIN profiles.privacy v ON v.artist_id=a.id
 LEFT JOIN music.term g ON g.id=(s.metadata->'genres'->>0)::integer
 UNION ALL
 SELECT 'institution',id::text,name,NULL,NULL,NULL,id,true,NULL,true FROM membership.institution WHERE retired_at IS NULL
 UNION ALL
 SELECT 'genre',id::text,name,NULL,NULL,NULL,NULL,false,name,false FROM music.term WHERE kind='genre' AND NOT retired;

-- Either party may block. Mutes stay directional. Future discovery and
-- notification consumers can use this view without learning who blocked whom.
CREATE VIEW engagement.exclusion AS
 SELECT actor,target AS artist,action='block' blocked FROM engagement.relationship WHERE action IN ('block','mute')
 UNION ALL
 SELECT b.account_id,a.id::text,true FROM engagement.relationship r
 JOIN profiles.artist a ON a.account_id=r.actor JOIN profiles.artist b ON b.id::text=r.target
 WHERE r.action='block';

-- A deleted artist is distinct from an inactive one. Keep inactive follows
-- for reactivation but remove inbound relationships after final erasure.
CREATE FUNCTION engagement.forget_artist() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 DELETE FROM engagement.relationship WHERE kind='artist' AND target=OLD.id::text;
 RETURN OLD;
END $$;
CREATE TRIGGER forget_artist AFTER DELETE ON profiles.artist
 FOR EACH ROW EXECUTE FUNCTION engagement.forget_artist();

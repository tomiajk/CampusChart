CREATE SCHEMA analytics;

-- A heartbeat certifies only elapsed time between two healthy ticks. A
-- stopped collector leaves an actual hole even when no visits were expected.
CREATE TABLE analytics.coverage (
 starts_at timestamptz PRIMARY KEY,
 ends_at timestamptz NOT NULL CHECK(ends_at>starts_at),
 sources text[] NOT NULL
);

-- Keep the minimum daily keys for distinct counts. No URL, visit timestamp,
-- browser identifier or personal history is copied into the reporting store.
CREATE TABLE analytics.daily (
 actor uuid REFERENCES identity.account ON DELETE CASCADE,
 day date DEFAULT (now() AT TIME ZONE 'Africa/Lagos')::date,
 kind text CHECK(kind IN ('artist','song')),
 target uuid,
 action text CHECK(action IN ('view','share','outbound')),
 provider text DEFAULT '',
 surface text NOT NULL DEFAULT 'unknown' CHECK(surface IN
 ('unknown','search','explore','profile','charts','institution','following','editorial')),
 PRIMARY KEY(target,kind,day,action,actor,provider),
 CHECK((action='outbound')=(provider<>''))
);
CREATE INDEX daily_expiry ON analytics.daily(day);

-- Record fan affiliation at change time. A later profile edit must not move
-- previous support between institutions. A NULL affiliation is meaningful.
CREATE TABLE analytics.audience (
 event bigint PRIMARY KEY REFERENCES engagement.event ON DELETE CASCADE,
 institution uuid
);
CREATE FUNCTION analytics.capture() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF current_setting('analytics.capture',true)='on' THEN
 INSERT INTO analytics.audience SELECT NEW.id,coalesce(a.institution_id,o.affiliation)
 FROM profiles.owner o LEFT JOIN music.artist a USING(account_id) WHERE o.account_id=NEW.actor;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER capture_support AFTER INSERT ON engagement.event FOR EACH ROW
 WHEN(NEW.active AND NEW.eligible AND NEW.action IN ('like','save','follow'))
 EXECUTE FUNCTION analytics.capture();

-- Pin the selection, never a downloadable bearer token or a stale CSV.
CREATE TABLE analytics.export (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account uuid NOT NULL REFERENCES identity.account ON DELETE CASCADE,
 song uuid REFERENCES music.song ON DELETE CASCADE,
 period text NOT NULL CHECK(period IN ('7d','28d','12w')),
 anchor date NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 cancelled boolean NOT NULL DEFAULT false,
 downloads integer NOT NULL DEFAULT 0
);
CREATE INDEX account_exports ON analytics.export(account,created_at);

CREATE VIEW analytics.access AS
 SELECT DISTINCT a.account_id,a.id artist,s.id song
 FROM music.song s JOIN music.credit c ON (s.id,s.published)=(c.song,c.num)
 JOIN music.artist a ON a.id=c.artist WHERE c.accepted AND c.role='primary';

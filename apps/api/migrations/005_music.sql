CREATE SCHEMA music;
CREATE TABLE music.term (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 kind text NOT NULL CHECK(kind IN ('genre','language')),
 name text NOT NULL,
 retired boolean NOT NULL DEFAULT false,
 UNIQUE(kind,name)
);
INSERT INTO music.term(kind,name) SELECT 'genre',unnest(ARRAY['Afrobeats','Afrobeat','Afropop','Afro-fusion','Afro-soul','Afro-house','Afroswing','Amapiano','Highlife','Fuji','Juju','Apala','Gospel','Indigenous rap','Street pop','Alté','African traditional','Afro-gospel','Afro-R&B','Afro-drill','Hip-Hop','Rap','R&B','Pop','Soul','Jazz','Blues','Rock','Alternative','Electronic','EDM','Dancehall','Reggae','Drill','Trap','Country','Classical','Instrumental','Lo-fi','Experimental','Other']);
INSERT INTO music.term(kind,name) SELECT 'language',unnest(ARRAY['English','Nigerian Pidgin','Yoruba','Igbo','Hausa','Ibibio','Efik','Edo','Tiv','Igala','Kanuri','Fulfulde','French','Arabic','Swahili','Instrumental','Other']);

-- Artist UUIDs survive M01 erasure as historical references. Only current
-- eligible accounts can act or appear in the catalogue.
CREATE VIEW music.artist AS
 SELECT a.id,a.account_id,o.username,p.institution_id
 FROM profiles.artist a JOIN profiles.owner o USING(account_id)
 JOIN membership.period p ON p.artist_id=a.id AND p.ends_at IS NULL
 JOIN membership.institution i ON i.id=p.institution_id
 WHERE a.inactive_since IS NULL AND NOT o.suspended AND i.retired_at IS NULL
 AND NOT EXISTS(SELECT FROM identity.deletion d WHERE d.account_id=a.account_id);

CREATE TABLE music.artwork (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 artist uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 ready boolean NOT NULL DEFAULT false
);
CREATE TABLE music.song (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 artist uuid NOT NULL,
 request_id uuid NOT NULL,
 version bigint NOT NULL DEFAULT 1,
 head integer NOT NULL DEFAULT 1,
 published integer,
 archived boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(artist,request_id),
 CHECK(published IS NULL OR published<=head)
);
CREATE TABLE music.revision (
 song uuid NOT NULL REFERENCES music.song ON DELETE CASCADE,
 num integer NOT NULL CHECK(num>0),
 metadata jsonb NOT NULL,
 artwork uuid REFERENCES music.artwork,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(song,num)
);
-- A pointer cannot target another song or a missing revision. Deferral lets
-- the first revision and its parent be inserted in one transaction.
ALTER TABLE music.song ADD FOREIGN KEY(id,head) REFERENCES music.revision DEFERRABLE INITIALLY DEFERRED,
 ADD FOREIGN KEY(id,published) REFERENCES music.revision;
CREATE INDEX music_search ON music.revision USING gin(to_tsvector('simple',metadata->>'title'));
CREATE TABLE music.credit (
 song uuid NOT NULL,
 num integer NOT NULL,
 position integer NOT NULL,
 role text NOT NULL CHECK(role IN ('primary','featured')),
 artist uuid,
 name text,
 accepted boolean,
 expires timestamptz NOT NULL DEFAULT now()+interval '336 hours',
 PRIMARY KEY(song,num,position),
 UNIQUE(song,num,artist),
 CHECK((artist IS NULL)<>(name IS NULL)),
 FOREIGN KEY(song,num) REFERENCES music.revision ON DELETE CASCADE
);
CREATE INDEX invitations ON music.credit(artist) WHERE accepted IS NULL;
CREATE TABLE music.submission (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 song uuid NOT NULL,
 num integer NOT NULL,
 declaration text NOT NULL,
 submitted_at timestamptz NOT NULL DEFAULT now(),
 state text NOT NULL DEFAULT 'submitted' CHECK(state IN ('submitted','in_review','withdrawn','changes_requested','rejected','scheduled','published','cancelled')),
 publish_at timestamptz,
 published_at timestamptz,
 FOREIGN KEY(song,num) REFERENCES music.revision,
 CHECK(state<>'scheduled' OR publish_at IS NOT NULL)
);
CREATE UNIQUE INDEX one_pending ON music.submission(song) WHERE state IN ('submitted','in_review','scheduled');
CREATE INDEX due_music ON music.submission(publish_at) WHERE state='scheduled';
CREATE TABLE music.review (
 submission uuid PRIMARY KEY REFERENCES music.submission,
 reviewer uuid NOT NULL,
 decision text NOT NULL CHECK(decision IN ('approve','changes_requested','rejected')),
 reason text NOT NULL,
 decided_at timestamptz NOT NULL DEFAULT now(),
 CHECK(decision='approve' OR length(trim(reason))>0)
);
CREATE TABLE music.event (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 song uuid NOT NULL,
 actor uuid,
 kind text NOT NULL,
 version bigint NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(song,version)
);
-- Both discovery and direct reads must pass exactly the same visibility test.
CREATE VIEW music.catalogue AS
 SELECT s.id,s.artist,r.num,r.metadata,r.artwork,p.published_at
 FROM music.song s JOIN music.revision r ON (s.id,s.published)=(r.song,r.num)
 JOIN music.submission p ON (p.song,p.num)=(r.song,r.num) AND p.state='published'
 JOIN music.artist a ON a.id=s.artist
 WHERE NOT s.archived;
CREATE VIEW music.campus AS
 SELECT DISTINCT s.id AS song,a.institution_id
 FROM music.catalogue s JOIN music.credit c ON (s.id,s.num)=(c.song,c.num)
 JOIN music.artist a ON a.id=c.artist WHERE c.role='primary' AND c.accepted;

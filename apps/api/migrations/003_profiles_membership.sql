-- Scalar UUID equality and timestamp ranges share one GiST exclusion index.
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE SCHEMA membership;
CREATE SCHEMA profiles;

CREATE TABLE membership.institution (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 country text NOT NULL DEFAULT 'NG' CHECK(country='NG'),
 state text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('university','polytechnic','college_of_education','monotechnic','open_distance','specialized')),
 name text NOT NULL,
 initials text NOT NULL,
 aliases text[] NOT NULL DEFAULT '{}',
 domains text[] NOT NULL DEFAULT '{}',
 retired_at timestamptz,
 registered_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX institution_name ON membership.institution(lower(name));
CREATE INDEX institution_search ON membership.institution USING gin(to_tsvector('simple',name||' '||initials));
CREATE TABLE membership.department (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 institution_id uuid NOT NULL REFERENCES membership.institution,
 faculty text NOT NULL,
 name text NOT NULL,
 UNIQUE(institution_id,faculty,name)
);
CREATE TABLE membership.request (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id uuid NOT NULL REFERENCES identity.account ON DELETE CASCADE,
 name text NOT NULL,
 state text NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(account_id,name,state)
);

-- A single owner version covers fan edits, public data, privacy and transfers.
-- An account without a username is an unconfigured private fan at version 0.
CREATE TABLE profiles.owner (
 account_id uuid PRIMARY KEY REFERENCES identity.account ON DELETE CASCADE,
 username text NOT NULL,
 name_key text NOT NULL UNIQUE,
 renamed_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>0),
 fan jsonb NOT NULL DEFAULT '{}',
 affiliation uuid REFERENCES membership.institution,
 suspended boolean NOT NULL DEFAULT false
);
CREATE TABLE profiles.artist (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id uuid UNIQUE NOT NULL REFERENCES profiles.owner ON DELETE CASCADE,
 details jsonb NOT NULL,
 department_id uuid REFERENCES membership.department,
 inactive_since timestamptz,
 verified boolean NOT NULL DEFAULT false,
 official boolean NOT NULL DEFAULT false
);
CREATE TABLE profiles.privacy (
 artist_id uuid PRIMARY KEY REFERENCES profiles.artist ON DELETE CASCADE,
 settings jsonb NOT NULL
);
CREATE TABLE profiles.previous_name (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 account_id uuid NOT NULL REFERENCES profiles.owner ON DELETE CASCADE,
 username text NOT NULL,
 name_key text NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT now(),
 release_at timestamptz NOT NULL DEFAULT now()+interval '720 hours'
);
CREATE INDEX name_history ON profiles.previous_name(name_key,release_at DESC);
CREATE TABLE profiles.reserved (name_key text PRIMARY KEY);
INSERT INTO profiles.reserved VALUES ('admin'),('administrator'),('staff'),('campuscharts'),('campus charts'),('support'),('official'),('system'),('moderator');

-- Half-open intervals let adjacent affiliations meet at exactly one instant.
-- No two intervals for an artist may overlap, even during a backfill.
CREATE TABLE membership.period (
 artist_id uuid NOT NULL REFERENCES profiles.artist ON DELETE CASCADE,
 institution_id uuid NOT NULL REFERENCES membership.institution,
 starts_at timestamptz NOT NULL DEFAULT now(),
 ends_at timestamptz,
 alumni boolean NOT NULL DEFAULT false,
 PRIMARY KEY(artist_id,starts_at),
 CHECK(ends_at IS NULL OR starts_at<ends_at),
 EXCLUDE USING gist(artist_id WITH =,tstzrange(starts_at,ends_at,'[)') WITH &&)
);
CREATE INDEX current_institution ON membership.period(institution_id,artist_id) WHERE ends_at IS NULL;

-- Pending objects are invisible. A partial unique index protects publication.
CREATE TABLE profiles.media (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('fan','artist','cover')),
 state text NOT NULL CHECK(state IN ('pending','approved','active','discard')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX current_media ON profiles.media(account_id,kind) WHERE state='active';
CREATE INDEX media_cleanup ON profiles.media(state,created_at);

-- Domain history doubles as a durable source for future consumers. UUIDs
-- survive erasure so chart snapshots never need a destructive name rewrite.
CREATE TABLE profiles.event (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 event_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 version integer NOT NULL DEFAULT 1,
 source text NOT NULL DEFAULT 'profiles',
 subject uuid NOT NULL,
 actor uuid NOT NULL,
 event text NOT NULL,
 request_id text NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX profile_changes ON profiles.event(actor,occurred_at DESC);
CREATE TABLE profiles.report (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 artist_id uuid REFERENCES profiles.artist ON DELETE CASCADE,
 reporter uuid NOT NULL REFERENCES identity.account ON DELETE CASCADE,
 category text NOT NULL CHECK(category IN ('name','impersonation','image','membership')),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(artist_id,reporter,category)
);

-- M01 owns credential erasure. Associate queued notices with their owner
-- without decoding encrypted destinations in a database query.
ALTER TABLE identity.delivery ADD COLUMN account_id uuid REFERENCES identity.account ON DELETE CASCADE;
CREATE TABLE identity.deletion (
 account_id uuid PRIMARY KEY REFERENCES identity.account ON DELETE CASCADE,
 requested_at timestamptz NOT NULL DEFAULT now(),
 due_at timestamptz NOT NULL DEFAULT now()+interval '720 hours'
);
CREATE INDEX due_deletion ON identity.deletion(due_at);
CREATE TABLE profiles.cleanup (
 account_id uuid PRIMARY KEY,
 artist_id uuid,
 completed_at timestamptz NOT NULL DEFAULT now(),
 media_completed_at timestamptz
);

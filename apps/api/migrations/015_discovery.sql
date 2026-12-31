CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE SCHEMA discovery;

-- Retrieval keys never replace handles or affect profile routing. Reindex
-- the expression indexes after any change to the pinned accent dictionary.
CREATE FUNCTION discovery.fold(value text) RETURNS text LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
 SELECT trim(regexp_replace(lower(public.unaccent('public.unaccent',value)), '[^[:alnum:]]+', ' ', 'g'))
$$;
CREATE INDEX artist_lookup ON profiles.owner USING gin(discovery.fold(username) gin_trgm_ops);
CREATE INDEX release_lookup ON music.revision USING gin(discovery.fold(metadata->>'title') gin_trgm_ops);
CREATE INDEX institution_lookup ON membership.institution USING gin(discovery.fold(name) gin_trgm_ops);

-- First approval and original release day survive metadata edits. Keep
-- visibility anchored to the live catalogue, including during worker outages.
CREATE VIEW discovery.song AS
SELECT s.id,s.num,s.artist,s.metadata->>'title' name,
 coalesce((s.metadata->>'explicit')::boolean,true) explicit,
 first_pub.published_at,first_pub.released,
 ARRAY(SELECT DISTINCT a.institution_id FROM music.credit c JOIN music.artist a ON a.id=c.artist
 WHERE c.song=s.id AND c.num=s.num AND c.role='primary' AND c.accepted) institutions,
 ARRAY(SELECT c.artist FROM music.credit c JOIN music.artist a ON a.id=c.artist
 WHERE c.song=s.id AND c.num=s.num AND c.role='primary' AND c.accepted ORDER BY c.position) primaries,
 ARRAY(SELECT coalesce(a.username,c.name) FROM music.credit c LEFT JOIN music.artist a ON a.id=c.artist
 WHERE c.song=s.id AND c.num=s.num AND c.accepted AND (a.id IS NOT NULL OR c.artist IS NULL) ORDER BY c.position) credits,
 ARRAY(SELECT g.id FROM music.term g WHERE NOT g.retired AND g.kind='genre' AND s.metadata->'genres' @> jsonb_build_array(g.id)) genres,
 ARRAY(SELECT g.id FROM music.term g WHERE NOT g.retired AND g.kind='language' AND s.metadata->'languages' @> jsonb_build_array(g.id)) languages
FROM music.catalogue s JOIN LATERAL (
 SELECT p.published_at,nullif(r.metadata->>'release_date','')::date released
 FROM music.submission p JOIN music.revision r USING(song,num)
 WHERE p.song=s.id AND p.state='published' ORDER BY p.published_at,p.num LIMIT 1
) first_pub ON true WHERE s.metadata->>'title' IS NOT NULL;

CREATE VIEW discovery.document AS
SELECT 'artist'::text kind,a.id,a.username name,ARRAY[a.institution_id] institutions,
 ARRAY(SELECT id FROM music.term WHERE kind='genre' AND NOT retired AND discovery.fold(name)=discovery.fold(p.details->>'primary_genre')) genres,
 '{}'::int[] languages,false explicit,NULL::date released,NULL::timestamptz published_at,'{}'::text[] credits,
 ARRAY[p.details->>'primary_genre'] extra
FROM music.artist a JOIN profiles.artist p ON p.id=a.id
UNION ALL
SELECT 'song',id,name,institutions,genres,languages,explicit,released,published_at,credits,
 ARRAY(SELECT name FROM music.term WHERE id=ANY(s.genres)) FROM discovery.song s
UNION ALL
SELECT 'institution',id,name,ARRAY[id],'{}','{}',false,NULL,NULL,'{}',aliases||initials
FROM membership.institution WHERE retired_at IS NULL;

-- A previous edition must end exactly at this opening. No gap, debut or
-- re-entry can manufacture a gain. Use the current authorized revisions.
CREATE VIEW discovery.leader AS
WITH history AS (
 SELECT o.*,s.kind,s.institution,s.cadence,p.position,p.subject,
 count(*) FILTER(WHERE p.position=1) OVER(PARTITION BY o.series,p.subject) wins,
 dense_rank() OVER(PARTITION BY o.series ORDER BY o.starts_at DESC) seq
 FROM charts.official o JOIN charts.series s ON s.id=o.series JOIN charts.placement p ON p.revision=o.revision
)
SELECT h.*,prior.position-h.position gain FROM history h LEFT JOIN history prior
 ON prior.series=h.series AND prior.ends_at=h.starts_at AND prior.subject=h.subject WHERE h.seq=1;

-- Bound both storage and reads. M01 serializes history writes per account.
CREATE FUNCTION discovery.trim_searches() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 DELETE FROM engagement.history WHERE actor=NEW.actor AND action='search' AND id<>NEW.id
 AND discovery.fold(target)=discovery.fold(NEW.target);
 DELETE FROM engagement.history WHERE id IN (SELECT id FROM engagement.history
 WHERE actor=NEW.actor AND action='search' ORDER BY id DESC OFFSET 5);
 RETURN NEW;
END $$;
CREATE TRIGGER trim_searches AFTER INSERT ON engagement.history FOR EACH ROW
 WHEN(NEW.action='search') EXECUTE FUNCTION discovery.trim_searches();
WITH ranked AS (
 SELECT id,row_number() OVER(PARTITION BY actor,discovery.fold(target) ORDER BY id DESC) dup
 FROM engagement.history WHERE action='search'
) DELETE FROM engagement.history USING ranked WHERE history.id=ranked.id AND dup>1;
WITH ranked AS (
 SELECT id,row_number() OVER(PARTITION BY actor ORDER BY id DESC) n FROM engagement.history WHERE action='search'
) DELETE FROM engagement.history USING ranked WHERE history.id=ranked.id AND n>5;

CREATE TABLE discovery.dismissal(
 actor uuid REFERENCES identity.account ON DELETE CASCADE,
 artist uuid REFERENCES profiles.artist ON DELETE CASCADE,
 until_at timestamptz NOT NULL DEFAULT now()+interval '720 hours',
 PRIMARY KEY(actor,artist)
);
-- Only the selected public entity enters the trend ledger. No query text.
CREATE TABLE discovery.selection(
 actor uuid REFERENCES identity.account ON DELETE CASCADE,
 kind text CHECK(kind IN ('artist','song','institution')), target uuid,
 selected_at timestamptz NOT NULL DEFAULT clock_timestamp(), quarantined boolean NOT NULL DEFAULT false,
 PRIMARY KEY(actor,kind,target)
);
CREATE INDEX selection_time ON discovery.selection(selected_at);
CREATE TABLE discovery.pick(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),kind text NOT NULL CHECK(kind IN ('artist','song','institution')),
 target uuid NOT NULL,reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 500),
 starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL,
 author uuid NOT NULL, reviewer uuid, approved_at timestamptz,
 CHECK(ends_at>starts_at AND ends_at<=starts_at+interval '168 hours'),
 CHECK(author<>reviewer AND (reviewer IS NULL)=(approved_at IS NULL))
);

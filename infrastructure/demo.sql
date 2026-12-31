-- Deployment-only objects. Never run on an existing production database.
INSERT INTO staff.deployment(environment) VALUES ('staging') ON CONFLICT DO NOTHING;
DO $$ BEGIN
 IF EXISTS(SELECT FROM staff.deployment WHERE environment<>'staging')
 OR current_database() NOT IN ('campuschart','postgres') THEN
 RAISE EXCEPTION 'wrong deployment';
 END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS cc_demo;
CREATE TABLE IF NOT EXISTS cc_demo.object (
 path text PRIMARY KEY, content bytea NOT NULL CHECK(octet_length(content)<=5242880)
);
CREATE TABLE IF NOT EXISTS cc_demo.seed (version int PRIMARY KEY);
CREATE OR REPLACE FUNCTION cc_demo.quota() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(202002);
 IF (SELECT coalesce(sum(octet_length(content)),0) FROM cc_demo.object)>134217728 THEN
 RAISE EXCEPTION 'demo upload quota exceeded';
 END IF;
 RETURN NULL;
END $$;
CREATE OR REPLACE TRIGGER quota AFTER INSERT OR UPDATE ON cc_demo.object
 FOR EACH STATEMENT EXECUTE FUNCTION cc_demo.quota();
GRANT USAGE ON SCHEMA cc_demo TO cc_api,cc_worker;
GRANT SELECT,INSERT,UPDATE,DELETE ON cc_demo.object TO cc_api;
GRANT SELECT,DELETE ON cc_demo.object TO cc_worker;

-- Fictional release catalogue and a completed Lagos chart week. No provider activity.
DO $$
DECLARE
 campus uuid; owner_id uuid; musician uuid; track uuid; chart uuid; rev uuid;
 tracks uuid[] := '{}'; artists uuid[] := '{}'; category text;
 names text[] := ARRAY['Kemi Vale','Tayo Reef','Zina Dawn'];
 titles text[] := ARRAY['Lagos After Rain','Orange Skyline','Library Steps'];
 week_start timestamptz := (date_trunc('week',now() AT TIME ZONE 'Africa/Lagos')-interval '7 days') AT TIME ZONE 'Africa/Lagos';
BEGIN
 INSERT INTO cc_demo.seed VALUES(1) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN; END IF;
 INSERT INTO membership.institution(state,kind,name,initials,registered_by)
 VALUES ('Lagos','university','Lagoon Demo University','LDU',gen_random_uuid()) RETURNING id INTO campus;
 FOR i IN 1..3 LOOP
 INSERT INTO identity.account(email) VALUES('stage-artist-'||i||'@example.test') RETURNING id INTO owner_id;
 INSERT INTO profiles.owner(account_id,username,name_key,affiliation) VALUES(owner_id,names[i],lower(replace(names[i],' ','')),campus);
 INSERT INTO profiles.artist(account_id,details) VALUES(owner_id,'{"primary_genre":"Soul"}') RETURNING id INTO musician;
 INSERT INTO membership.period(artist_id,institution_id,starts_at) VALUES(musician,campus,week_start-interval '21 days');
 INSERT INTO music.song(artist,request_id) VALUES(musician,gen_random_uuid()) RETURNING id INTO track;
 INSERT INTO music.revision(song,num,metadata) VALUES(track,1,jsonb_build_object('title',titles[i],'genres',array[i],'languages',array[42],'explicit',false,'release_date',week_start::date));
 INSERT INTO music.credit(song,num,position,role,artist,accepted) VALUES(track,1,1,'primary',musician,true);
 INSERT INTO music.submission(song,num,declaration,state,published_at) VALUES(track,1,'v1','published',week_start);
 INSERT INTO music.review(submission,reviewer,decision,reason,decided_at) SELECT id,gen_random_uuid(),'approve','Synthetic staging release',week_start FROM music.submission WHERE song=track;
 UPDATE music.song SET published=1 WHERE id=track;
 artists:=array_append(artists,musician);
 tracks:=array_append(tracks,track);
 END LOOP;
 INSERT INTO charts.activation VALUES('ng-v1',gen_random_uuid(),'Synthetic staging',gen_random_uuid(),week_start);
 FOREACH category IN ARRAY ARRAY['artist','song'] LOOP
 INSERT INTO charts.series(kind,cadence,institution) VALUES(category,'weekly',CASE WHEN category='song' THEN campus END) RETURNING id INTO chart;
 INSERT INTO charts.proposal(series,starts_at,ends_at,version,preparer,checksum,candidates)
 VALUES(chart,week_start,week_start+interval '7 days','ng-v1',gen_random_uuid(),gen_random_uuid()::text,'[]') RETURNING id INTO rev;
 INSERT INTO charts.edition VALUES(rev,chart,week_start);
 INSERT INTO charts.revision(id,edition,number,reviewer) VALUES(rev,rev,1,gen_random_uuid());
 INSERT INTO charts.placement SELECT rev,pos,subject,(4-pos)*60,ARRAY[campus] FROM unnest(CASE WHEN category='song' THEN tracks ELSE artists END) WITH ORDINALITY AS t(subject,pos);
 INSERT INTO charts.event(revision,kind) VALUES(rev,'EditionPublished');
 END LOOP;
END $$;

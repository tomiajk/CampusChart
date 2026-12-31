-- Snapshot revision 29 without replacing any existing public code.
ALTER TABLE badges.definition ADD COLUMN number integer UNIQUE, ADD COLUMN repeatable boolean,
 ADD COLUMN paused boolean NOT NULL DEFAULT false;
INSERT INTO badges.definition(number,code,title,subject,cadence,rule,repeatable) VALUES
(1,'artist.weekly.gold','Champion','artist','weekly','Finish exactly #1',true),
(2,'artist.weekly.silver','Runner-up','artist','weekly','Finish exactly #2',true),
(3,'artist.weekly.bronze','Podium Finish','artist','weekly','Finish exactly #3',true),
(4,'artist.monthly.gold','Champion','artist','monthly','Finish exactly #1',true),
(5,'artist.monthly.silver','Runner-up','artist','monthly','Finish exactly #2',true),
(6,'artist.monthly.bronze','Podium Finish','artist','monthly','Finish exactly #3',true),
(7,'artist.yearly.gold','Champion','artist','yearly','Finish exactly #1',true),
(8,'artist.yearly.silver','Runner-up','artist','yearly','Finish exactly #2',true),
(9,'artist.yearly.bronze','Podium Finish','artist','yearly','Finish exactly #3',true),
(10,'artist.weekly.debut','Debut','artist','weekly','First official appearance',false),
(11,'artist.weekly.straight_to_no_1','Straight to No. 1','artist','weekly','Debut at #1',false),
(12,'artist.weekly.top_10','Top 10','artist','weekly','First finish at #10 or better',false),
(13,'artist.weekly.first_crown','First Crown','artist','weekly','First #1 finish',false),
(14,'artist.weekly.breakthrough','Breakthrough','artist','weekly','Climb at least 10 positions vs previous week',true),
(15,'artist.weekly.biggest_climb','Biggest Climb','artist','weekly','Largest positive rise of at least 10 places in the series that week; ties qualify',true),
(16,'artist.weekly.comeback','Comeback','artist','weekly','Return to the Top 10 after at least four consecutive weeks outside the chart following a previous appearance',true),
(17,'artist.weekly.regular','Chart Regular','artist','weekly','8 consecutive chart appearances',true),
(18,'artist.weekly.top_10_run','Top 10 Run','artist','weekly','4 consecutive Top 10 finishes',true),
(19,'artist.weekly.podium_run','Podium Run','artist','weekly','4 consecutive Top 3 finishes',true),
(20,'artist.weekly.unbeaten','Unbeaten','artist','weekly','4 consecutive #1 finishes',true),
(21,'artist.weekly.chart_mainstay','Chart Mainstay','artist','weekly','26 total chart appearances',false),
(22,'artist.weekly.chart_veteran','Chart Veteran','artist','weekly','52 total chart appearances',false),
(23,'artist.weekly.triple_champion','Triple Champion','artist','weekly','3 total #1 finishes',false),
(24,'artist.weekly.ten_crowns','Ten Crowns','artist','weekly','10 total #1 finishes',false),
(25,'song.weekly.gold','Champion','song','weekly','Finish exactly #1',true),
(26,'song.weekly.silver','Runner-up','song','weekly','Finish exactly #2',true),
(27,'song.weekly.bronze','Podium Finish','song','weekly','Finish exactly #3',true),
(28,'song.monthly.gold','Champion','song','monthly','Finish exactly #1',true),
(29,'song.monthly.silver','Runner-up','song','monthly','Finish exactly #2',true),
(30,'song.monthly.bronze','Podium Finish','song','monthly','Finish exactly #3',true),
(31,'song.yearly.gold','Champion','song','yearly','Finish exactly #1',true),
(32,'song.yearly.silver','Runner-up','song','yearly','Finish exactly #2',true),
(33,'song.yearly.bronze','Podium Finish','song','yearly','Finish exactly #3',true),
(34,'song.weekly.debut','Debut','song','weekly','First official appearance',false),
(35,'song.weekly.straight_to_no_1','Straight to No. 1','song','weekly','Debut at #1',false),
(36,'song.weekly.top_10','Top 10','song','weekly','First finish at #10 or better',false),
(37,'song.weekly.first_crown','First Crown','song','weekly','First #1 finish',false),
(38,'song.weekly.breakthrough','Breakthrough','song','weekly','Climb at least 10 positions vs previous week',true),
(39,'song.weekly.biggest_climb','Biggest Climb','song','weekly','Largest positive rise of at least 10 places in the series that week; ties qualify',true),
(40,'song.weekly.comeback','Comeback','song','weekly','Return to the Top 10 after at least four consecutive weeks outside the chart following a previous appearance',true),
(41,'song.weekly.regular','Chart Regular','song','weekly','8 consecutive chart appearances',true),
(42,'song.weekly.top_10_run','Top 10 Run','song','weekly','4 consecutive Top 10 finishes',true),
(43,'song.weekly.podium_run','Podium Run','song','weekly','4 consecutive Top 3 finishes',true),
(44,'song.weekly.unbeaten','Unbeaten','song','weekly','4 consecutive #1 finishes',true),
(45,'song.weekly.chart_mainstay','Chart Mainstay','song','weekly','26 total chart appearances',false),
(46,'song.weekly.chart_veteran','Chart Veteran','song','weekly','52 total chart appearances',false),
(47,'song.weekly.triple_champion','Triple Champion','song','weekly','3 total #1 finishes',false),
(48,'song.weekly.ten_crowns','Ten Crowns','song','weekly','10 total #1 finishes',false),
(49,'artist.lifetime.first_release','First Release','artist','lifetime','First published original song as confirmed primary artist',false),
(50,'artist.lifetime.five_releases','Five Releases','artist','lifetime','5 distinct published songs as confirmed primary',false),
(51,'artist.lifetime.twenty_releases','Twenty Releases','artist','lifetime','20 distinct published songs as confirmed primary',false),
(52,'artist.lifetime.first_collaboration','First Collaboration','artist','lifetime','First published song with another confirmed primary artist',false),
(53,'artist.lifetime.across_institutions','Across Institutions','artist','lifetime','A published collaboration with confirmed primary artists from different institutions',true),
(54,'artist.weekly.chart_double','Chart Double','artist','weekly','Artist and at least one of their primary songs both finish #1 in matching weekly charts',true),
(55,'artist.weekly.hat_trick','Hat Trick','artist','weekly','At least 3 distinct primary songs in the same weekly Top 10',true),
(56,'artist.weekly.double_crown','Double Crown','artist','weekly','Win institution and nationwide artist charts in the same week',true),
(57,'artist.monthly.monthly_run','Monthly Run','artist','monthly','Finish #1 on the monthly artist chart for 3 consecutive months',true),
(58,'artist.yearly.back_to_back','Back-to-Back','artist','yearly','Win the yearly artist chart for 2 consecutive years',true),
(59,'fan.join','First Step','fan','lifetime','Activate a verified account, including artist accounts',false),
(60,'fan.collector','Collector','fan','lifetime','Save 3 distinct songs',false),
(61,'fan.scout','Talent Scout','fan','lifetime','Favourite 2 distinct artists',false),
(62,'fan.explorer','Campus Explorer','fan','lifetime','Follow artists from 3 distinct institutions',false),
(63,'fan.music','Music Fan','fan','lifetime','Like 5 distinct songs',false),
(64,'fan.superfan','Superfan','fan','lifetime','Follow 25 distinct artists',false),
(65,'fan.music_collector','Music Collector','fan','lifetime','Save 100 distinct songs',false),
(66,'fan.campus_traveller','Campus Traveller','fan','lifetime','Follow artists from 10 distinct institutions',false),
(67,'fan.genre_explorer','Genre Explorer','fan','lifetime','Like or save songs covering 10 distinct primary genres',false),
(68,'fan.early_supporter','Early Supporter','fan','lifetime','Follow before an artist''s first nationwide weekly chart period starts and still follow at that period''s close',true),
(69,'fan.annual_music_fan','Annual Music Fan','fan','yearly','Like 25 distinct songs, save 10 distinct songs and follow 5 distinct artists within one calendar year',true),
(70,'fan.consistent_supporter','Consistent Supporter','fan','weekly','Like or save a different song in each of 4 consecutive weeks',true)
ON CONFLICT(code) DO UPDATE SET title=excluded.title,rule=excluded.rule,
 number=excluded.number,repeatable=excluded.repeatable;
ALTER TABLE badges.definition ALTER COLUMN number SET NOT NULL, ALTER COLUMN repeatable SET NOT NULL;
CREATE TABLE badges.rule_version (
 code text REFERENCES badges.definition, version integer NOT NULL,
 effective_from timestamptz NOT NULL DEFAULT transaction_timestamp(),
 description text NOT NULL, PRIMARY KEY(code,version)
);
INSERT INTO badges.rule_version(code,version,description) SELECT code,1,rule FROM badges.definition;
CREATE TRIGGER sealed BEFORE UPDATE OR DELETE ON badges.rule_version FOR EACH ROW EXECUTE FUNCTION ranking.immutable();

-- A favourite can qualify for Talent Scout without ever scoring in M08.
-- Historical favourites lack the automation check, so leave them unqualified.
ALTER TABLE engagement.event ADD COLUMN fan_eligible boolean NOT NULL DEFAULT false;
ALTER TABLE badges.placement RENAME COLUMN campus_id TO institution_id;
DROP VIEW badges.collection;

-- Keep historical IDs. M09 entries may be displaced entirely on correction,
-- so a foreign key to an obsolete placement is no longer a valid invariant.
DO $$
DECLARE c record;
BEGIN
 FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='badges.award'::regclass AND
 (confrelid='badges.placement'::regclass OR contype='u' OR (contype='c' AND pg_get_constraintdef(oid) LIKE '%edition%'))
 LOOP EXECUTE format('ALTER TABLE badges.award DROP CONSTRAINT %I',c.conname); END LOOP;
END $$;
ALTER TABLE badges.award ADD COLUMN institution_id uuid, ADD COLUMN position integer CHECK(position>0),
 ADD COLUMN revision uuid REFERENCES charts.revision, ADD COLUMN token text,
 ADD COLUMN source text NOT NULL DEFAULT 'legacy' CHECK(source IN ('legacy','chart','release','fan')),
 ADD COLUMN version integer NOT NULL DEFAULT 1, ADD FOREIGN KEY(code,version) REFERENCES badges.rule_version,
 ADD COLUMN manual boolean NOT NULL DEFAULT false, ADD COLUMN reviewer uuid,
 ADD COLUMN granted_at timestamptz NOT NULL DEFAULT now();
UPDATE badges.award SET token=coalesce(edition::text,'once'),manual=revoked_at IS NOT NULL,granted_at=earned_at;
UPDATE badges.award a SET institution_id=p.institution_id,position=p.position
 FROM badges.placement p WHERE (a.edition,a.subject_id)=(p.edition,p.subject_id);
ALTER TABLE badges.award ALTER COLUMN token SET NOT NULL,
 ADD UNIQUE NULLS NOT DISTINCT(subject_id,code,institution_id,token);

CREATE FUNCTION badges.legacy_key() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.source='legacy' THEN
 NEW.token:=coalesce(NEW.edition::text,'once');
 IF NEW.edition IS NOT NULL THEN
 SELECT institution_id,position INTO STRICT NEW.institution_id,NEW.position FROM badges.placement
 WHERE edition=NEW.edition AND subject_id=NEW.subject_id AND subject=NEW.subject AND cadence=NEW.cadence;
 END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER legacy_key BEFORE INSERT ON badges.award FOR EACH ROW EXECUTE FUNCTION badges.legacy_key();

CREATE VIEW badges.collection AS SELECT subject,subject_id,code,institution_id,count(*) times_earned,
 min(earned_at) first_earned,max(earned_at) latest FROM badges.award WHERE revoked_at IS NULL
 GROUP BY subject,subject_id,code,institution_id;

-- Audit and notification events share the award transaction. Re-qualification
-- is a restoration, never a second BadgeEarned for the same occurrence.
CREATE TABLE badges.event (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 award bigint NOT NULL REFERENCES badges.award ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('BadgeEarned','BadgeRevoked','BadgeRestored','BadgeCorrected')),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 revision uuid,edition uuid,position integer,earned_at timestamptz NOT NULL,reviewer uuid,reason text
);
CREATE UNIQUE INDEX one_grant ON badges.event(award) WHERE kind='BadgeEarned';
CREATE FUNCTION badges.audit() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE event_kind text;
BEGIN
 IF TG_OP='INSERT' THEN event_kind:='BadgeEarned';
 ELSIF OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL THEN event_kind:='BadgeRevoked';
 ELSIF OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS NULL THEN event_kind:='BadgeRestored';
 ELSE event_kind:='BadgeCorrected'; END IF;
 INSERT INTO badges.event(award,kind,revision,edition,position,earned_at,reviewer,reason)
 VALUES(NEW.id,event_kind,NEW.revision,NEW.edition,NEW.position,NEW.earned_at,NEW.reviewer,NEW.reason);
 RETURN NEW;
END $$;
CREATE TRIGGER audit AFTER INSERT OR UPDATE ON badges.award FOR EACH ROW EXECUTE FUNCTION badges.audit();

CREATE TABLE badges.progress (
 account uuid REFERENCES identity.account ON DELETE CASCADE, code text REFERENCES badges.definition,
 current_count integer NOT NULL, threshold integer NOT NULL, PRIMARY KEY(account,code)
);
CREATE FUNCTION badges.erase() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 DELETE FROM badges.award WHERE subject='fan' AND subject_id=OLD.id;
 RETURN OLD;
END $$;
CREATE TRIGGER erase_fan BEFORE DELETE ON identity.account FOR EACH ROW EXECUTE FUNCTION badges.erase();

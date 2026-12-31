-- A badge belongs to one account, artist or song. The edition is a stable
-- chart identity (including scope and period), never a delivery attempt ID.
BEGIN;
CREATE SCHEMA badges;
CREATE TABLE badges.definition (
 code text PRIMARY KEY,
 title text NOT NULL,
 subject text NOT NULL CHECK(subject IN ('fan','artist','song')),
 cadence text NOT NULL CHECK(cadence IN ('weekly','monthly','yearly','lifetime')),
 rule text NOT NULL,
 UNIQUE (code,subject,cadence)
);
INSERT INTO badges.definition
SELECT kind || '.' || period || '.' || slug, title, kind, period, explanation
FROM (VALUES ('artist'),('song')) k(kind)
CROSS JOIN (VALUES ('weekly'),('monthly'),('yearly')) p(period)
CROSS JOIN (VALUES ('gold','Champion','Finish first.'),('silver','Runner-up','Finish second.'),
 ('bronze','Podium finish','Finish third.')) b(slug,title,explanation);
INSERT INTO badges.definition VALUES
 ('artist.weekly.breakthrough','Breakthrough','artist','weekly','Climb at least ten places since the previous edition.'),
 ('artist.weekly.regular','Chart regular','artist','weekly','Complete eight consecutive appearances in the same chart.'),
 ('fan.join','First step','fan','lifetime','Join CampusCharts as a fan.'),
 ('fan.collector','Collector','fan','lifetime','Save three distinct songs.'),
 ('fan.scout','Talent scout','fan','lifetime','Favourite two distinct artists.'),
 ('fan.explorer','Campus explorer','fan','lifetime','Follow artists across three campuses.'),
 ('fan.music','Music fan','fan','lifetime','Like five distinct songs.');

-- Trusted publishers enqueue immutable facts in their publication transaction.
-- No provider metrics, contact details or user-submitted award commands.
CREATE TABLE badges.placement (
 edition uuid NOT NULL, subject_id uuid NOT NULL,
 subject text NOT NULL CHECK(subject IN ('artist','song')),
 cadence text NOT NULL CHECK(cadence IN ('weekly','monthly','yearly')),
 campus_id uuid, -- NULL denotes nationwide
 published_at timestamptz NOT NULL,
 position integer NOT NULL CHECK(position>0),
 previous_position integer CHECK(previous_position>0),
 consecutive integer NOT NULL CHECK(consecutive>0),
 processed_at timestamptz,
 PRIMARY KEY(edition,subject_id),
 UNIQUE(edition,subject_id,subject,cadence)
);
CREATE INDEX pending ON badges.placement(published_at) WHERE processed_at IS NULL;
CREATE TABLE badges.award (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 code text NOT NULL, subject text NOT NULL, subject_id uuid NOT NULL,
 cadence text NOT NULL, edition uuid, earned_at timestamptz NOT NULL,
 revoked_at timestamptz, reason text,
 CHECK ((revoked_at IS NULL AND reason IS NULL) OR (revoked_at IS NOT NULL AND nullif(trim(reason),'') IS NOT NULL)),
 CHECK ((edition IS NULL) = (cadence='lifetime')),
 FOREIGN KEY(code,subject,cadence) REFERENCES badges.definition(code,subject,cadence),
 FOREIGN KEY(edition,subject_id,subject,cadence) REFERENCES badges.placement(edition,subject_id,subject,cadence),
 UNIQUE NULLS NOT DISTINCT(subject_id,code,edition)
);
CREATE VIEW badges.collection AS
 SELECT a.subject,a.subject_id,a.code,p.campus_id,count(*) AS times_earned,max(a.earned_at) AS latest
 FROM badges.award a LEFT JOIN badges.placement p USING (edition,subject_id)
 WHERE a.revoked_at IS NULL GROUP BY a.subject,a.subject_id,a.code,p.campus_id;
COMMIT;

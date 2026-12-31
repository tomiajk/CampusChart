-- Resolve access and the page from one database snapshot. A hidden artist
-- and an unknown artist intentionally produce the same missing row.
WITH allowed AS (
 SELECT $1::uuid id,$2::text kind,true local WHERE $2='owner'
 UNION ALL
 SELECT a.id,'artist',coalesce((p.settings->>'institution')::boolean,true)
 FROM music.artist a LEFT JOIN profiles.privacy p ON p.artist_id=a.id
 WHERE $2='artist' AND a.id=$1 AND coalesce((p.settings->>'medals')::boolean,true)
 UNION ALL
 SELECT s.id,'song',true FROM music.catalogue s WHERE $2='song' AND s.id=$1
), visible AS (
 SELECT a.*,p.slot FROM allowed x JOIN badges.award a ON (
 (x.kind=a.subject AND x.id=a.subject_id AND a.revoked_at IS NULL AND (x.local OR a.institution_id IS NULL))
 OR (x.kind='owner' AND (
 a.subject='fan' AND a.subject_id=x.id OR
 a.subject='artist' AND EXISTS(SELECT FROM profiles.artist WHERE account_id=x.id AND id=a.subject_id) OR
 a.subject='song' AND EXISTS(SELECT FROM music.song s JOIN profiles.artist ar ON ar.id=s.artist WHERE s.id=a.subject_id AND ar.account_id=x.id)
 )))
 LEFT JOIN badges.pin p ON p.award=a.id
 WHERE ($4='' OR a.cadence=$4) AND ($5='' OR a.institution_id::text=$5 OR $5='national' AND a.institution_id IS NULL AND a.edition IS NOT NULL)
 AND ($6::int=0 OR extract(year FROM a.earned_at AT TIME ZONE 'Africa/Lagos')=$6)
), timeline AS (
 SELECT id::text,code,subject,subject_id,institution_id,cadence,earned_at,edition,position,slot,revoked_at,reason,
 count(*) FILTER(WHERE revoked_at IS NULL) OVER g times_earned,
 min(earned_at) FILTER(WHERE revoked_at IS NULL) OVER g first_earned,
 max(earned_at) FILTER(WHERE revoked_at IS NULL) OVER g latest
 FROM visible WINDOW g AS(PARTITION BY subject,subject_id,code,institution_id)
 ORDER BY earned_at DESC,visible.id DESC LIMIT 50 OFFSET $3
)
SELECT jsonb_build_object('items',coalesce((SELECT jsonb_agg(t) FROM timeline t),'[]'),
 'unique_badges',(SELECT count(DISTINCT code) FROM visible WHERE revoked_at IS NULL),
 'total',(SELECT count(*) FROM visible WHERE revoked_at IS NULL),
 'history_count',(SELECT count(*) FROM visible)) FROM allowed;

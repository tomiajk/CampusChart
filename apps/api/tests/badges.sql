-- Run in a disposable database after migration 013. Roll back all fixtures.
BEGIN;
INSERT INTO badges.placement(edition,subject_id,subject,cadence,institution_id,published_at,position,previous_position,consecutive)
SELECT gen_random_uuid(),'00000000-0000-0000-0000-000000000001','artist','weekly',
 CASE WHEN n=4 THEN gen_random_uuid() END,now()-n*interval '7 days',1,
 CASE WHEN n=1 THEN 11 END,9-n
FROM generate_series(1,4) n;
\ir ../internal/badges/process.sql
UPDATE badges.placement SET processed_at=NULL;
\ir ../internal/badges/process.sql
DO $$
BEGIN
 IF (SELECT count(*) FROM badges.award)<>6 OR
 NOT EXISTS(SELECT FROM badges.collection WHERE code='artist.weekly.gold' AND institution_id IS NULL AND times_earned=3)
 THEN RAISE EXCEPTION 'duplicate, missing or merged awards'; END IF;
END $$;
UPDATE badges.award SET revoked_at=now(),reason='Correction'
WHERE id=(SELECT min(a.id) FROM badges.award a JOIN badges.placement p USING(edition,subject_id)
 WHERE code='artist.weekly.gold' AND p.institution_id IS NULL);
INSERT INTO badges.award(code,subject,subject_id,cadence,earned_at)
SELECT 'fan.join','fan','00000000-0000-0000-0000-000000000002','lifetime',now()
FROM generate_series(1,2) ON CONFLICT DO NOTHING;
DO $$
BEGIN
 IF (SELECT count(*) FROM badges.award WHERE code='fan.join')<>1 OR
 NOT EXISTS(SELECT FROM badges.collection WHERE code='artist.weekly.gold' AND institution_id IS NULL AND times_earned=2)
 THEN RAISE EXCEPTION 'revocation or lifetime rule failed'; END IF;
END $$;
ROLLBACK;

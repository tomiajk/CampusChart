-- Claim and award in one statement. Concurrent workers skip locked rows.
-- A failed insert rolls back the processed marker as well.
WITH batch AS (
 SELECT edition,subject_id FROM badges.placement WHERE processed_at IS NULL
 ORDER BY published_at,edition,subject_id LIMIT 250 FOR UPDATE SKIP LOCKED
), claimed AS (
 UPDATE badges.placement p SET processed_at=now() FROM batch b
 WHERE p.edition=b.edition AND p.subject_id=b.subject_id RETURNING p.*
)
INSERT INTO badges.award(code,subject,subject_id,cadence,edition,earned_at)
SELECT subject||'.'||cadence||'.'||slug,subject,subject_id,cadence,edition,published_at
FROM claimed CROSS JOIN LATERAL (VALUES
 ('gold',position=1),('silver',position=2),('bronze',position=3),
 ('breakthrough',subject='artist' AND cadence='weekly' AND previous_position-position>=10),
 ('regular',subject='artist' AND cadence='weekly' AND consecutive%8=0)
) rules(slug,eligible)
WHERE eligible
ON CONFLICT DO NOTHING;

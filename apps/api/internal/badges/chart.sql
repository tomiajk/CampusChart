-- Choose one delivery per official revision. The reconciliation request is
-- a signal for the same replacement, never another competitive appearance.
CREATE TEMP TABLE results ON COMMIT DROP AS
SELECT d.*,orig.published_at earned,
 dense_rank() OVER(PARTITION BY d.series ORDER BY d.starts_at) seq
FROM charts.delivery_v1 d JOIN charts.official o ON o.revision=d.revision
JOIN charts.revision orig ON orig.id=d.edition
WHERE d.event_kind IN ('EditionPublished','EditionCorrected');

-- A streak is an island of adjacent qualifying periods. Count the breaks
-- before numbering rows in each island. Lifetime totals ignore breaks.
WITH earlier AS (
 SELECT *,lag(position) OVER w prior,lag(ends_at) OVER w last_end,
 lag(seq) OVER w last_seq
 FROM results WINDOW w AS (PARTITION BY series,subject ORDER BY starts_at)
), spans AS (
 SELECT *,CASE WHEN last_end=starts_at THEN prior-position END gain,
 sum((last_end IS DISTINCT FROM starts_at)::int) OVER w gap,
 sum((last_end IS DISTINCT FROM starts_at OR prior>10)::int) OVER w ten,
 sum((last_end IS DISTINCT FROM starts_at OR prior>3)::int) OVER w podium,
 sum((last_end IS DISTINCT FROM starts_at OR prior>1)::int) OVER w wins,
 count(*) OVER w appearances,count(*) FILTER(WHERE position=1) OVER w crowns,
 count(*) FILTER(WHERE position<=10) OVER w tops
 FROM earlier WINDOW w AS (PARTITION BY series,subject ORDER BY starts_at)
), totals AS (
 SELECT *,max(gain) OVER(PARTITION BY edition) biggest,
 row_number() OVER(PARTITION BY series,subject,gap ORDER BY starts_at) run,
 row_number() OVER(PARTITION BY series,subject,ten ORDER BY starts_at) top_run,
 row_number() OVER(PARTITION BY series,subject,podium ORDER BY starts_at) podium_run,
 row_number() OVER(PARTITION BY series,subject,wins ORDER BY starts_at) win_run,
 -- No inferred firsts across a hole in weekly history.
 starts_at=min(starts_at) OVER(PARTITION BY series)+(seq-1)*interval '168 hours' reliable
 FROM spans
)
INSERT INTO wanted
SELECT n,t.subject,institution,CASE WHEN repeatable THEN edition::text ELSE 'once' END,
 earned,edition,revision,position,starts_at
FROM totals t CROSS JOIN LATERAL (
 SELECT (CASE WHEN kind='song' THEN 24 ELSE 0 END)+r.id n FROM (VALUES
 (position+CASE t.cadence WHEN 'weekly' THEN 0 WHEN 'monthly' THEN 3 ELSE 6 END,position<=3),
 (10,reliable AND appearances=1),(11,reliable AND appearances=1 AND position=1),
 (12,reliable AND position<=10 AND tops=1),(13,reliable AND position=1 AND crowns=1),
 (14,gain>=10),(15,gain>=10 AND gain=biggest),
 (16,position<=10 AND seq-last_seq>=5 AND starts_at-last_end=(seq-last_seq-1)*interval '168 hours'),
 (17,run%8=0),(18,position<=10 AND top_run%4=0),(19,position<=3 AND podium_run%4=0),
 (20,position=1 AND win_run%4=0),(21,appearances=26),(22,appearances=52),
 (23,position=1 AND crowns=3),(24,position=1 AND crowns=10)
 ) r(id,ok) WHERE ok AND (id<=9 OR t.cadence='weekly')
 UNION ALL SELECT 57 WHERE kind='artist' AND t.cadence='monthly' AND position=1 AND win_run%3=0
 UNION ALL SELECT 58 WHERE kind='artist' AND t.cadence='yearly' AND position=1 AND win_run%2=0
) rules JOIN badges.definition b ON b.number=n;

-- Resolve the approved revision at close, never the mutable current credits.
CREATE TEMP TABLE hits ON COMMIT DROP AS
SELECT t.*,c.artist FROM results t
JOIN LATERAL (SELECT revision FROM ranking.status WHERE kind='song' AND subject=t.subject
 AND effective_at<t.ends_at ORDER BY effective_at DESC,id DESC LIMIT 1) s ON true
JOIN music.credit c ON c.song=t.subject AND c.num=s.revision AND c.accepted AND c.role='primary' AND c.artist IS NOT NULL
LEFT JOIN LATERAL (SELECT institution_id FROM membership.period WHERE artist_id=c.artist
 AND starts_at<t.ends_at AND (ends_at IS NULL OR ends_at>t.starts_at) ORDER BY starts_at LIMIT 1) m ON true
WHERE (t.institution IS NULL OR t.institution=m.institution_id) AND t.kind='song' AND t.cadence='weekly' AND t.position<=10;

INSERT INTO wanted
SELECT 54,a.subject,a.institution,a.edition::text,a.earned,a.edition,a.revision,a.position,a.starts_at
FROM results a JOIN hits h ON a.starts_at=h.starts_at AND h.artist=a.subject
 AND h.institution IS NOT DISTINCT FROM a.institution AND h.position=1
WHERE a.kind='artist' AND a.cadence='weekly' AND a.position=1
UNION ALL
SELECT 55,artist,institution,edition::text,earned,edition,revision,NULL,starts_at FROM hits
GROUP BY artist,institution,edition,earned,revision,starts_at HAVING count(DISTINCT subject)>=3
UNION ALL
SELECT 56,a.subject,NULL,a.edition::text,a.earned,a.edition,a.revision,a.position,a.starts_at
FROM results a WHERE a.kind='artist' AND a.cadence='weekly' AND a.institution IS NULL AND a.position=1
 AND EXISTS(SELECT FROM results b WHERE b.kind='artist' AND b.cadence='weekly' AND b.starts_at=a.starts_at
 AND b.subject=a.subject AND b.institution IS NOT NULL AND b.position=1);

-- One canonical recording contributes once, using first approved credits
-- and affiliations. Subsequent edits and archival cannot reset the count.
WITH first_release AS (
 SELECT DISTINCT ON(s.song) s.song,s.num,s.published_at,r.metadata->>'version_type' original
 FROM music.submission s JOIN music.review v ON v.submission=s.id AND v.decision='approve'
 JOIN music.revision r USING(song,num) WHERE s.state='published'
 ORDER BY s.song,s.published_at,s.num
), primary_credit AS (
 SELECT f.*,c.artist,m.institution_id FROM first_release f JOIN music.credit c USING(song,num)
 LEFT JOIN membership.period m ON m.artist_id=c.artist AND m.starts_at<=published_at AND (m.ends_at IS NULL OR m.ends_at>published_at)
 WHERE c.role='primary' AND c.accepted AND c.artist IS NOT NULL
), releases AS (
 SELECT *,row_number() OVER w total,count(*) FILTER(WHERE original='original') OVER w originals,
 count(*) OVER(PARTITION BY song) partners,
 EXISTS(SELECT FROM primary_credit b WHERE b.song=a.song AND b.institution_id<>a.institution_id) mixed
 FROM primary_credit a WINDOW w AS(PARTITION BY artist ORDER BY published_at,song)
)
INSERT INTO wanted
SELECT DISTINCT ON (artist,n,k) n,artist,NULL,k,published_at,NULL,NULL,NULL,published_at
FROM releases CROSS JOIN LATERAL (VALUES(49,original='original' AND originals=1),(50,total=5),(51,total=20),
 (52,partners>1),(53,mixed)) v(n,ok)
CROSS JOIN LATERAL (SELECT CASE WHEN n=53 THEN song::text ELSE 'once' END k) token
WHERE ok ORDER BY artist,n,k,published_at,song;

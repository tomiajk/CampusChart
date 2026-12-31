-- Derive each component as a boolean. Multiple likes and repeated credits
-- cannot multiply the score. Never project a fan identity or a hidden campus.
WITH prefs AS (
 SELECT coalesce((settings->>'recommendations')::boolean,true) enabled,
 coalesce(nullif($2,'')::uuid,a.institution_id,o.affiliation) campus
 FROM identity.account i LEFT JOIN profiles.owner o ON o.account_id=i.id
 LEFT JOIN music.artist a ON a.account_id=i.id LEFT JOIN engagement.preference p ON p.actor=i.id
 WHERE i.id=$1
), follows AS (
 SELECT * FROM engagement.relationship WHERE actor=$1 AND action='follow'
), songs AS (
 SELECT s.* FROM discovery.song s WHERE NOT s.explicit AND NOT EXISTS(
 SELECT FROM music.credit c JOIN engagement.exclusion x ON x.artist=c.artist::text
 WHERE c.song=s.id AND c.num=s.num AND c.accepted AND x.actor=$1)
), candidates AS (
 SELECT a.id,a.username name,p.enabled,
 p.enabled AND EXISTS(SELECT FROM music.term g WHERE g.kind='genre' AND NOT g.retired AND discovery.fold(g.name)=discovery.fold(t.genre)
 AND (EXISTS(SELECT FROM follows WHERE kind='genre' AND target=g.id::text)
 OR EXISTS(SELECT FROM engagement.relationship r JOIN music.catalogue s ON s.id::text=r.target
 WHERE r.actor=$1 AND r.kind='song' AND r.action='like' AND s.metadata->'genres'->>0=g.id::text))) genre_match,
 p.enabled AND t.show_campus AND a.institution_id=p.campus local_match,
 p.enabled AND EXISTS(SELECT FROM songs s JOIN follows f ON f.kind='artist' AND f.target=ANY(s.primaries::text[])
 WHERE a.id=ANY(s.primaries)) collaboration,
 EXISTS(SELECT FROM songs s WHERE a.id=ANY(s.primaries) AND s.released BETWEEN
 (now() AT TIME ZONE 'Africa/Lagos')::date-29 AND (now() AT TIME ZONE 'Africa/Lagos')::date) recent,
 (SELECT min(published_at) FROM music.submission m JOIN music.credit c USING(song,num)
 WHERE c.artist=a.id AND c.role='primary' AND c.accepted AND m.state='published')>=now()-interval '2160 hours'
 AND NOT EXISTS(SELECT FROM charts.official o JOIN charts.series ss ON ss.id=o.series JOIN charts.placement x ON x.revision=o.revision
 WHERE ss.kind='artist' AND ss.institution IS NULL AND ss.cadence='weekly' AND x.subject=a.id AND x.position<=10) emerging
 FROM music.artist a JOIN engagement.target t ON t.kind='artist' AND t.artist=a.id CROSS JOIN prefs p
 WHERE a.account_id<>$1 AND EXISTS(SELECT FROM songs s WHERE a.id=ANY(s.primaries))
 AND NOT EXISTS(SELECT FROM follows WHERE kind='artist' AND target=a.id::text)
 AND NOT EXISTS(SELECT FROM engagement.exclusion WHERE actor=$1 AND artist=a.id::text)
 AND NOT EXISTS(SELECT FROM discovery.dismissal WHERE actor=$1 AND artist=a.id AND until_at>now())
), scored AS (
 SELECT id,name,CASE WHEN genre_match THEN 35 ELSE 0 END+CASE WHEN local_match THEN 25 ELSE 0 END+
 CASE WHEN collaboration THEN 20 ELSE 0 END+CASE WHEN recent THEN 15 ELSE 0 END+CASE WHEN emerging THEN 5 ELSE 0 END score,
 CASE WHEN genre_match THEN 'genre' WHEN local_match THEN 'institution' WHEN collaboration THEN 'collaboration'
 WHEN recent THEN 'recent' WHEN emerging THEN 'emerging' ELSE 'discover' END reason
 FROM candidates
)
SELECT coalesce(jsonb_agg(t),'[]') FROM (SELECT * FROM scored ORDER BY score DESC,
 md5(id::text||(now() AT TIME ZONE 'Africa/Lagos')::date::text),id LIMIT 10)t

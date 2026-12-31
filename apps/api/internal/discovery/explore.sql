-- Build all sections in one statement so an edition correction cannot mix
-- two revisions. Missing editions remove only their own sections.
WITH params AS (
 SELECT nullif($1,'')::uuid school,$2::int genre,$3::boolean clean,$4::jsonb flags,
 (now() AT TIME ZONE 'Africa/Lagos')::date today
), visible AS MATERIALIZED (
 SELECT d.* FROM discovery.document d,params
 WHERE (NOT clean OR NOT explicit) AND (school IS NULL OR school=ANY(institutions))
 AND (genre=0 OR genre=ANY(genres))
), songs AS (
 SELECT s.*,CASE WHEN s.released BETWEEN today-29 AND today THEN 'new_releases'
 WHEN s.released<today-29 AND s.published_at>=now()-interval '336 hours' THEN 'recently_added' END bucket
 FROM discovery.song s JOIN visible v ON v.id=s.id AND v.kind='song' CROSS JOIN params
), slots AS (
 SELECT id,bucket,row_number() OVER(PARTITION BY bucket,primary_id ORDER BY
 CASE WHEN bucket='new_releases' THEN released END DESC,published_at DESC,id) artist_row
 FROM songs CROSS JOIN LATERAL unnest(primaries) primary_id WHERE bucket IS NOT NULL
), spaced AS (
 -- Charge each co-primary a slot. A collaboration appears only once.
 SELECT s.*,p.artist_row FROM songs s JOIN (SELECT id,max(artist_row) artist_row FROM slots GROUP BY id) p USING(id)
), emerging AS (
 SELECT a.id,a.name,md5(a.id::text||today::text) seed,a.institutions[1] campus
 FROM visible a,params WHERE a.kind='artist' AND EXISTS(SELECT FROM songs s WHERE a.id=ANY(s.primaries))
 AND (SELECT min(p.published_at) FROM music.submission p JOIN music.credit c USING(song,num)
 WHERE c.artist=a.id AND c.role='primary' AND c.accepted AND p.state='published')>=now()-interval '2160 hours'
 AND NOT EXISTS(SELECT FROM charts.official o JOIN charts.series s ON s.id=o.series JOIN charts.placement x ON x.revision=o.revision
 WHERE s.kind='artist' AND s.institution IS NULL AND s.cadence='weekly' AND x.subject=a.id AND x.position<=10)
), leaders AS (
 SELECT l.*,d.name FROM discovery.leader l CROSS JOIN params
 LEFT JOIN discovery.document d ON d.id=l.subject AND d.kind=l.kind AND (NOT clean OR NOT d.explicit)
 WHERE l.institution IS NOT DISTINCT FROM school AND genre=0
 AND (l.cadence='weekly' AND l.position<=10 OR l.position=1)
), popular AS (
 SELECT v.id,v.kind,v.name,count(DISTINCT x.actor) n FROM discovery.selection x
 JOIN visible v ON v.kind=x.kind AND v.id=x.target
 JOIN ranking.account_state a ON a.id=x.actor AND a.active
 LEFT JOIN engagement.preference pref ON pref.actor=x.actor CROSS JOIN params
 WHERE NOT x.quarantined AND x.selected_at>now()-interval '24 hours'
 AND coalesce((pref.settings->>'search_history')::boolean,true)
 GROUP BY v.id,v.kind,v.name,school HAVING count(DISTINCT x.actor)>=CASE WHEN school IS NULL THEN 20 ELSE 10 END
), cards AS (
 SELECT 'directory' section,jsonb_build_object('id',id,'name',name,'kind',kind) card,row_number() OVER(ORDER BY name,id) n
 FROM visible WHERE kind='artist'
 UNION ALL
 SELECT 'institutions',jsonb_build_object('id',id,'name',name,'kind',kind),row_number() OVER(ORDER BY name,id)
 FROM visible,params WHERE kind='institution' AND school IS NULL AND flags?'discovery.institutions'
 UNION ALL
 SELECT 'genres',jsonb_build_object('id',id::text,'name',name,'kind',kind),row_number() OVER(ORDER BY name,id)
 FROM music.term,params WHERE kind='genre' AND NOT retired AND genre=0 AND flags?'discovery.genres'
 UNION ALL
 SELECT bucket,jsonb_build_object('id',id,'name',name,'kind','song','released',released,'explicit',explicit),
 row_number() OVER(PARTITION BY bucket ORDER BY CASE WHEN bucket='new_releases' THEN released END DESC,published_at DESC,id)
 FROM spaced,params WHERE artist_row<=2 AND flags?'discovery.releases'
 UNION ALL
 SELECT 'emerging',jsonb_build_object('id',id,'name',name,'kind','artist'),
 row_number() OVER(ORDER BY turn,seed,id)
 FROM (SELECT *,row_number() OVER(PARTITION BY campus ORDER BY seed,id) turn FROM emerging) a,params
 WHERE flags?'discovery.emerging'
 UNION ALL
 SELECT 'rising',jsonb_build_object('id',a.id,'name',a.name,'kind','artist','gain',l.gain,'position',l.position,'edition',l.id),
 row_number() OVER(ORDER BY l.gain DESC,l.position)
 FROM discovery.leader l JOIN visible a ON a.id=l.subject AND a.kind='artist' CROSS JOIN params
 WHERE l.kind='artist' AND l.cadence='weekly' AND l.institution IS NULL AND l.gain>0 AND flags?'discovery.rising'
 UNION ALL
 SELECT cadence||'_'||kind,jsonb_build_object('kind',kind,'id',CASE WHEN name IS NOT NULL THEN subject END,
 'name',name,'position',position,'gain',gain,'wins',wins,'series',series,'edition',id,'revision',number,
 'starts_at',starts_at,'ends_at',ends_at,'restricted',name IS NULL),position FROM leaders
 UNION ALL
 SELECT 'trending',jsonb_build_object('kind',kind,'id',id,'name',name),row_number() OVER(ORDER BY n DESC,id)
 FROM popular,params WHERE flags?'discovery.trends'
 UNION ALL
 SELECT 'editors_picks',jsonb_build_object('kind',v.kind,'id',v.id,'name',v.name),row_number() OVER(ORDER BY p.starts_at DESC,p.id)
 FROM discovery.pick p JOIN visible v ON v.id=p.target AND v.kind=p.kind CROSS JOIN params
 WHERE flags?'discovery.editorial' AND p.approved_at IS NOT NULL AND p.starts_at<=now() AND p.ends_at>now()
), sections AS (
 SELECT section,jsonb_agg(card ORDER BY n) items FROM cards WHERE n<=10 GROUP BY section
)
SELECT jsonb_build_object('institution',(SELECT jsonb_build_object('id',id,'name',name,'initials',initials,'state',state,'type',kind,'affiliation','self-declared')
 FROM membership.institution WHERE id=school AND retired_at IS NULL),
 'genre',(SELECT name FROM music.term WHERE id=genre AND NOT retired AND kind='genre'),
 'sections',coalesce((SELECT jsonb_object_agg(section,items) FROM sections),'{}'))
 FROM params WHERE (school IS NULL OR EXISTS(SELECT FROM membership.institution WHERE id=school AND retired_at IS NULL))
 AND (genre=0 OR EXISTS(SELECT FROM music.term WHERE id=genre AND NOT retired AND kind='genre'));

-- The candidate set is live. Never return a hit from an obsolete revision
-- or a stored document whose artist can no longer be shown.
WITH query AS (
 SELECT discovery.fold($1) term,(now() AT TIME ZONE 'Africa/Lagos')::date today
), candidates AS (
 SELECT d.*,l.position,discovery.fold(d.name) normalized,
 d.credits||d.extra||ARRAY(SELECT unnest(i.aliases||i.initials||i.name)
 FROM membership.institution i WHERE i.id=ANY(d.institutions)) related
 FROM discovery.document d CROSS JOIN query q
 LEFT JOIN discovery.leader l ON l.subject=d.id AND l.kind=d.kind AND l.cadence='weekly' AND l.institution IS NULL
 WHERE ($2='all' OR d.kind=$2)
 AND (cardinality($3::uuid[])=0 OR d.institutions && $3)
 AND (cardinality($4::int[])=0 OR d.genres && $4)
 AND (cardinality($5::int[])=0 OR d.languages && $5)
 AND (NOT $6 OR NOT d.explicit)
 AND ($7='all' OR $7='new' AND d.released BETWEEN today-29 AND today
 OR $7='added' AND d.released<today-29 AND d.published_at>=now()-interval '336 hours')
), scored AS (
 SELECT d.*,hit.tier,hit.indirect FROM candidates d CROSS JOIN query q
 CROSS JOIN LATERAL (
 SELECT tier,indirect FROM (
 SELECT ord>1 indirect, CASE
 WHEN $8 AND d.kind='artist' AND ord=1 AND lower(d.name)=lower($1) THEN -1
 WHEN term='' OR val=term THEN 0
 WHEN starts_with(val,term) THEN 1
 WHEN to_tsvector('simple',val) @@ plainto_tsquery('simple',term) THEN 2
 WHEN strpos(val,term)>0 THEN 3
 WHEN length(term)>=4 AND word_similarity(term,val)>=0.55 THEN 4 END tier
 FROM unnest(ARRAY[d.name]||d.related||array_to_string(ARRAY[d.name]||d.related,' ')) WITH ORDINALITY f(field,ord)
 CROSS JOIN LATERAL (SELECT discovery.fold(field) val) folded
 ) hits WHERE tier IS NOT NULL ORDER BY tier,indirect LIMIT 1
 ) hit
), ordered AS (
 SELECT *,row_number() OVER(ORDER BY
 CASE WHEN $9='relevance' THEN tier END,CASE WHEN $9='relevance' THEN indirect END,
 CASE WHEN $9='newest' THEN released END DESC NULLS LAST,
 CASE WHEN $9='newest' THEN published_at END DESC NULLS LAST,
 CASE WHEN $9='rank' THEN position END NULLS LAST,normalized,id,kind) n
 FROM scored
)
SELECT id,kind,name,credits,explicit,released::text,position,tier=4
FROM ordered WHERE n>CASE WHEN $10='' THEN 0 ELSE (SELECT n FROM ordered WHERE kind||':'||id=$10) END
ORDER BY n LIMIT $11

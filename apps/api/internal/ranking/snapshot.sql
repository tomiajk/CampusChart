-- One PostgreSQL statement = one MVCC snapshot, even in the READ COMMITTED
-- session transaction. Nothing is loaded from a provider, chart or award.
WITH latest AS MATERIALIZED (
 SELECT DISTINCT ON(kind,subject) kind,subject,active,owner_id,revision
 FROM ranking.status WHERE effective_at<$2
 ORDER BY kind,subject,effective_at DESC,id DESC
), reviews AS (
 SELECT DISTINCT ON(kind,subject) kind,subject,state,id FROM ranking.decision
 ORDER BY kind,subject,id DESC
), accounts AS (
 SELECT subject,active FROM latest WHERE kind='account'
), artists AS (
 SELECT a.subject AS id,a.owner_id AS owner,ac.active AS account,a.active,
        p.institution_id AS campus,i.retired_at IS NULL OR i.retired_at>=$2 AS recognized
 FROM latest a LEFT JOIN accounts ac ON ac.subject=a.owner_id
 -- Freeze at the opening instant. For a first-ever midperiod enrollment,
 -- use its initial affiliation. Later transfers wait until the next opening.
 LEFT JOIN LATERAL (
   SELECT m.institution_id FROM membership.period m
   WHERE m.artist_id=a.subject AND m.starts_at<$2 AND (m.ends_at IS NULL OR m.ends_at>$1)
   ORDER BY m.starts_at LIMIT 1
 ) p ON true
 LEFT JOIN membership.institution i ON i.id=p.institution_id
 WHERE a.kind='artist'
), songs AS (
 SELECT s.subject AS id,s.active,s.owner_id AS owner,s.revision,
   EXISTS(SELECT FROM music.submission p JOIN music.review v ON v.submission=p.id
          WHERE p.song=s.subject AND p.num=s.revision AND p.state='published'
          AND p.published_at<$2 AND v.decided_at<$2 AND v.decision='approve') AS approved,
   coalesce(r.state,'eligible') AS decision,coalesce(r.id,0) AS review,
   (SELECT jsonb_agg(jsonb_build_object('artist',coalesce(c.artist::text,''),'role',c.role,'confirmed',c.accepted IS TRUE)
             ORDER BY c.position)
    FROM music.credit c WHERE c.song=s.subject AND c.num=s.revision) AS credits
 FROM latest s LEFT JOIN reviews r ON r.kind='song' AND r.subject=s.subject::text
 WHERE s.kind='song'
), support AS (
 SELECT e.id,e.actor,e.kind,e.target,e.action,e.occurred_at,
   ac.active AS account,last_change.active AND last_change.eligible AS retained,
   coalesce(r.state,'eligible') AS decision,coalesce(r.id,0) AS review
 FROM engagement.acquisition e
 LEFT JOIN accounts ac ON ac.subject=e.actor
 LEFT JOIN reviews r ON r.kind='event' AND r.subject=e.id::text
 JOIN LATERAL (
    SELECT active,eligible FROM engagement.event x WHERE
    (x.actor,x.kind,x.target,x.action)=(e.actor,e.kind,e.target,e.action)
    AND x.occurred_at<$2 ORDER BY x.id DESC LIMIT 1
 ) last_change ON true
 WHERE e.occurred_at>=$1 AND e.occurred_at<$2
)
SELECT since<=$2 AND $2<=clock_timestamp(),
 (SELECT model FROM ranking.ruleset WHERE version=$3),
 coalesce((SELECT max(id) FROM engagement.event WHERE occurred_at<$2),0),
 jsonb_build_object(
 'artists',coalesce((SELECT jsonb_object_agg(id,to_jsonb(a)-'id') FROM artists a),'{}'),
 'songs',coalesce((SELECT jsonb_object_agg(id,to_jsonb(s)-'id') FROM songs s),'{}'),
 'support',coalesce((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id) FROM support e),'[]'))
FROM ranking.coverage

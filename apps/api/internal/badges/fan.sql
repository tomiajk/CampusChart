-- Keep positive, action-time evidence through routine removals. A negative
-- follow event still terminates the interval used by Early Supporter below.
CREATE TEMP TABLE activity ON COMMIT DROP AS
SELECT e.*,extract(year FROM occurred_at AT TIME ZONE 'Africa/Lagos')::int yr,
 date_trunc('week',occurred_at AT TIME ZONE 'Africa/Lagos') AT TIME ZONE 'Africa/Lagos' wk
FROM engagement.event e
LEFT JOIN LATERAL (SELECT state FROM ranking.decision WHERE kind='event' AND subject=e.id::text ORDER BY id DESC LIMIT 1) d ON true
WHERE active AND (eligible OR (fan_eligible AND action='favourite')) AND coalesce(d.state,'eligible') IN ('eligible','restored')
 AND (e.kind='song' AND action IN ('like','save') OR e.kind='artist' AND action IN ('follow','favourite'));

-- A transfer or another tap cannot add a second institution or genre for
-- the same item. Tie each threshold to the action that crossed it.
CREATE TEMP TABLE milestones ON COMMIT DROP AS
WITH firsts AS (
 SELECT DISTINCT ON(actor,action,target) * FROM activity ORDER BY actor,action,target,occurred_at,id
), facts AS (
 SELECT actor,n,threshold,item,min(occurred_at) at_time FROM firsts
 CROSS JOIN LATERAL (VALUES
 (60,3,'save',target),(61,2,'favourite',target),(62,3,'follow',institution::text),
 (63,5,'like',target),(64,25,'follow',target),(65,100,'save',target),
 (66,10,'follow',institution::text),(67,10,action,CASE WHEN kind='song' THEN genre END)
 ) v(n,threshold,required,item) WHERE action=required AND item IS NOT NULL GROUP BY actor,n,threshold,item
)
SELECT *,row_number() OVER(PARTITION BY actor,n ORDER BY at_time,item) total FROM facts;

DELETE FROM badges.progress;
INSERT INTO badges.progress
SELECT actor,code,max(total),threshold FROM milestones JOIN badges.definition ON number=n WHERE NOT paused
 GROUP BY actor,code,threshold;

INSERT INTO wanted
SELECT 59,id,NULL::uuid,'once',email_verified_at,NULL::uuid,NULL::uuid,NULL::integer,email_verified_at FROM identity.account WHERE email_verified_at IS NOT NULL
UNION ALL
SELECT n,actor,NULL,'once',at_time,NULL,NULL,NULL,at_time FROM milestones WHERE total=threshold;

-- Require the last state before opening to remain uninterrupted until close.
WITH debuts AS (
 SELECT DISTINCT ON(subject) subject,edition,revision,position,starts_at,ends_at,earned,seq
 FROM results WHERE kind='artist' AND cadence='weekly' AND institution IS NULL ORDER BY subject,starts_at
)
INSERT INTO wanted
SELECT DISTINCT 68,a.actor,NULL::uuid,d.subject::text,d.earned,d.edition,d.revision,d.position,d.starts_at
FROM debuts d JOIN activity a ON a.action='follow' AND a.target=d.subject::text AND a.occurred_at<d.starts_at
WHERE d.starts_at=(SELECT min(starts_at) FROM results WHERE kind='artist' AND cadence='weekly' AND institution IS NULL)+(seq-1)*interval '168 hours'
AND NOT EXISTS(SELECT FROM engagement.event x WHERE x.actor=a.actor AND x.action='follow' AND x.kind='artist'
 AND x.target=a.target AND x.id>a.id AND x.occurred_at<d.ends_at AND NOT x.active);

WITH annual AS (
 SELECT actor,yr,action,target,min(occurred_at) at_time FROM activity WHERE action IN ('like','save','follow')
 GROUP BY actor,yr,action,target
), numbered AS (
 SELECT *,row_number() OVER(PARTITION BY actor,yr,action ORDER BY at_time,target) total FROM annual
)
INSERT INTO wanted
SELECT 69,actor,NULL,yr::text,max(at_time),NULL,NULL,NULL,make_timestamptz(yr,1,1,0,0,0,'Africa/Lagos')
 FROM numbered WHERE total=CASE action WHEN 'like' THEN 25 WHEN 'save' THEN 10 ELSE 5 END
 GROUP BY actor,yr HAVING count(*)=3;

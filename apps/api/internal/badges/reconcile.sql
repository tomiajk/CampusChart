-- Filter by rule activation before comparing against the ledger. A paused
-- rule is outside the reconciliation set, never interpreted as zero awards.
CREATE TEMP TABLE qualified ON COMMIT DROP AS
SELECT r.code,r.subject,r.cadence,r.source,w.* FROM wanted w JOIN enabled_rules r ON w.n=r.number
WHERE w.qualifying_at>=r.effective_from;

-- A staff decision takes precedence even if the original evidence replays.
-- Correcting a first can move it to a different week without minting a new ID.
INSERT INTO badges.award AS old(code,subject,subject_id,cadence,source,token,institution_id,earned_at,edition,revision,position)
 SELECT code,subject,recipient,cadence,source,token,institution,earned,edition,revision,position FROM qualified
ON CONFLICT(subject_id,code,institution_id,token) DO UPDATE
 SET earned_at=excluded.earned_at,edition=excluded.edition,revision=excluded.revision,position=excluded.position,
 revoked_at=NULL,reason=NULL,reviewer=NULL
 WHERE NOT old.manual AND old.source<>'legacy' AND
 (old.earned_at,old.edition,old.revision,old.position,old.revoked_at) IS DISTINCT FROM
 (excluded.earned_at,excluded.edition,excluded.revision,excluded.position,NULL::timestamptz);

UPDATE badges.award a SET revoked_at=now(),reason='Qualifying evidence corrected',reviewer=NULL
 FROM enabled_rules r WHERE a.code=r.code AND a.source=r.source AND a.revoked_at IS NULL AND NOT a.manual
 AND NOT EXISTS(SELECT FROM qualified q WHERE q.code=a.code AND q.recipient=a.subject_id
 AND q.institution IS NOT DISTINCT FROM a.institution_id AND q.token=a.token);

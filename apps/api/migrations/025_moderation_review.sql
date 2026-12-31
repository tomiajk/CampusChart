-- The queue never exposes evidence. Enforce conflicts again for every
-- detail read and transition, including work begun before a new report.
CREATE VIEW moderation.allowed AS
 SELECT t.*,g.account reviewer FROM moderation.ticket t JOIN moderation.grant_scope g USING(queue)
 WHERE NOT EXISTS(SELECT FROM moderation.party p WHERE p.ticket=t.id AND p.account=g.account)
 AND NOT EXISTS(SELECT FROM moderation.report r WHERE r.ticket=t.id AND r.reporter=g.account)
 AND NOT EXISTS(SELECT FROM profiles.owner o WHERE o.account_id=g.account AND o.suspended)
 AND NOT EXISTS(SELECT FROM moderation.decision d WHERE d.ticket=t.id AND
    (d.reviewer=g.account OR d.approver=g.account) AND (t.state='pending_approval' OR EXISTS(
      SELECT FROM moderation.appeal a WHERE a.decision=d.id)))
 AND NOT EXISTS(SELECT FROM charts.revision r JOIN charts.proposal p USING(id)
    WHERE t.kind='chart' AND r.id::text=t.revision AND g.account IN (r.reviewer,p.preparer))
 AND NOT EXISTS(SELECT FROM badges.review r WHERE t.kind='award' AND r.award::text=t.target AND r.reviewer=g.account)
 AND NOT EXISTS(SELECT FROM integrations.review r WHERE t.kind='link' AND r.claim::text=t.target AND r.reviewer=g.account)
 AND NOT EXISTS(SELECT FROM music.review r JOIN music.submission s ON s.id=r.submission
    WHERE t.kind IN ('song','credit','artwork') AND s.song::text=t.target AND r.reviewer=g.account)
 AND NOT EXISTS(SELECT FROM music.credit c JOIN profiles.artist a ON a.id=c.artist
    WHERE t.kind IN ('song','credit','artwork') AND c.song::text=t.target AND a.account_id=g.account);
CREATE TABLE moderation.escalation (
 ticket uuid REFERENCES moderation.ticket ON DELETE CASCADE,
 version bigint,
 reason text CHECK(reason IN ('overdue','restriction_review','reminder')),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(ticket,version,reason)
);
-- Keep M12 messages generic. Opening a notification returns an authenticated
-- destination type. Evidence and case text never enter the inbox.
ALTER TABLE notifications.notice DROP CONSTRAINT notice_target_type_check;
ALTER TABLE notifications.notice ADD CHECK(target_type IN
 ('security','profile','edition','song','studio','badges','connections','invitation','moderation'));
CREATE INDEX active_cases ON moderation.decision(ticket,issued);
CREATE INDEX party_cases ON moderation.party(account,ticket);

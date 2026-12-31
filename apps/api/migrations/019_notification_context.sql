-- Role changes must not replay an already delivered edition into another
-- tab. Retain the original role on the receipt, even when it becomes hidden.
CREATE UNIQUE INDEX edition_recipient ON notifications.notice(account,source)
 WHERE target_type='edition';

-- A major public artist milestone is distinct from a fan's own awards.
-- Check privacy and uninterrupted follows here AND again at dispatch/open.
CREATE VIEW notifications.public_milestone AS
 SELECT f.actor account, ar.id artist, e.id event_id,e.recorded_at,e.revision
 FROM badges.event e JOIN badges.award b ON b.id=e.award JOIN badges.definition d ON d.code=b.code
 JOIN music.artist ar ON ar.id=b.subject_id LEFT JOIN profiles.privacy p ON p.artist_id=ar.id
 JOIN engagement.relationship f ON f.target=ar.id::text AND f.kind='artist' AND f.action='follow'
 WHERE b.subject='artist' AND b.revoked_at IS NULL AND e.kind='BadgeEarned'
 AND f.added_at<=e.recorded_at AND f.actor<>ar.account_id
 AND coalesce((p.settings->>'medals')::boolean,true)
 AND (b.institution_id IS NULL OR coalesce((p.settings->>'institution')::boolean,true))
 AND (d.number IN (1,4,7,10,23,24,49,56,58))
 AND NOT EXISTS(SELECT FROM engagement.exclusion x WHERE x.actor=f.actor AND x.artist=f.target);

CREATE VIEW notifications.outbox AS
 SELECT * FROM notifications.candidate
 UNION ALL
 SELECT account,'fan','awards','milestone:'||event_id,'followed_milestone',4,'badges',
 artist,revision,recorded_at,recorded_at+interval '48 hours',false,'awards'
 FROM notifications.public_milestone;

-- Resolve historical movement only for the signed-in artist. A missing
-- previous placement remains null. Never compare across a calendar gap.
CREATE VIEW notifications.chart_context AS
 SELECT n.id,p.position,prev.position-p.position gain,
 (o.revision<>n.revision) corrected
 FROM notifications.notice n JOIN charts.official o ON o.id=n.target
 JOIN charts.series s ON s.id=o.series AND s.kind='artist'
 JOIN profiles.artist a ON a.account_id=n.account
 LEFT JOIN charts.placement p ON p.revision=o.revision AND p.subject=a.id
 LEFT JOIN charts.official old ON old.series=o.series AND old.ends_at=o.starts_at
 LEFT JOIN charts.placement prev ON prev.revision=old.revision AND prev.subject=a.id
 WHERE n.target_type='edition' AND n.role='artist';

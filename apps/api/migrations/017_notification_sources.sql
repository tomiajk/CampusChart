-- Capture changes to the M07 opt-outs as well as the M12 role settings.
-- Never copy search terms or unrelated preferences into this projection.
CREATE TABLE notifications.legacy (
 account uuid REFERENCES identity.account ON DELETE CASCADE,
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 settings jsonb NOT NULL, PRIMARY KEY(account,changed_at)
);
CREATE FUNCTION notifications.alert_settings(settings jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
 SELECT jsonb_strip_nulls(jsonb_build_object('releases',settings->'release_alerts','awards',settings->'achievement_alerts','charts',settings->'institution_chart_alerts'))
$$;
INSERT INTO notifications.legacy(account,settings) SELECT actor,notifications.alert_settings(settings) FROM engagement.preference;
CREATE FUNCTION notifications.track_preferences() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO notifications.legacy(account,settings) VALUES(NEW.actor,notifications.alert_settings(NEW.settings));
 RETURN NEW;
END $$;
CREATE TRIGGER alert_preferences AFTER INSERT OR UPDATE ON engagement.preference
 FOR EACH ROW EXECUTE FUNCTION notifications.track_preferences();

CREATE FUNCTION notifications.available(n notifications.notice) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT CASE n.target_type
 WHEN 'song' THEN notifications.follows_release(n.account,n.target,n.occurred_at)
 WHEN 'studio' THEN EXISTS(SELECT FROM music.song s JOIN music.artist a ON a.id=s.artist WHERE s.id=n.target AND a.account_id=n.account)
 WHEN 'invitation' THEN EXISTS(SELECT FROM music.song s JOIN music.credit c ON c.song=s.id AND c.num=s.head
 JOIN music.artist a ON a.id=c.artist WHERE s.id=n.target AND a.account_id=n.account AND c.accepted IS NULL AND c.expires>now())
 WHEN 'edition' THEN EXISTS(SELECT FROM charts.official WHERE id=n.target AND revision=n.revision)
 WHEN 'connections' THEN EXISTS(SELECT FROM profiles.artist WHERE account_id=n.account AND id=n.target)
 ELSE true END
$$;

-- The committed source rows are the outbox. Use their immutable event IDs
-- and an anti-join, not a maximum-ID checkpoint across concurrent commits.
CREATE VIEW notifications.candidate AS
SELECT a.account_id account,'account'::text role,'account'::text topic,'welcome:'||a.event_id source,
 'welcome'::text template,4 priority,'profile'::text target_type,NULL::uuid target,NULL::uuid revision,
 a.occurred_at,NULL::timestamptz expires_at,true email_default,'account'::text feature
 FROM identity.activation a
UNION ALL
SELECT actor,'account','account','profile:'||event_id,event,4,'profile',NULL,NULL,occurred_at,NULL,false,'account'
 FROM profiles.event WHERE event IN ('ProfileChanged','ArtistRenamed','MediaApproved')
UNION ALL
SELECT a.account_id,'artist',CASE WHEN e.kind='DraftExpiryWarning' THEN 'reminders' ELSE 'submissions' END,
 'music:'||e.id,e.kind,CASE WHEN e.kind IN ('ReleaseReviewed','DraftExpiryWarning') THEN 2 ELSE 3 END,
 'studio',s.id,NULL,e.occurred_at,CASE WHEN e.kind='DraftExpiryWarning' THEN e.occurred_at+interval '336 hours' END,
 e.kind IN ('ReleaseReviewed','ReleaseScheduled','ReleasePublished','DraftExpiryWarning'),
 CASE WHEN e.kind='DraftExpiryWarning' THEN 'reminders' WHEN e.kind='CreditAnswered' THEN 'collaborations' ELSE 'releases' END
 FROM music.event e JOIN music.song s ON s.id=e.song JOIN profiles.artist a ON a.id=s.artist
 WHERE e.kind IN ('CreditAnswered','ReleaseSubmitted','ReviewStarted','ReleaseScheduled','ReleasePublished',
 'ReleaseReviewed','ReleaseArchived','ReleaseRestored','ScheduleCancelled','ReleaseWithdrawn','DraftExpiryWarning')
UNION ALL
SELECT a.account_id,'artist','collaborations','invite:'||c.song||':'||c.num,'invitation',2,'invitation',
 c.song,NULL,r.created_at,c.expires,true,'collaborations'
 FROM music.credit c JOIN music.revision r USING(song,num) JOIN music.song s ON s.id=c.song AND s.head=c.num
 JOIN profiles.artist a ON a.id=c.artist WHERE c.accepted IS NULL
UNION ALL
SELECT a.account_id,'artist','integrations','integration:'||e.id,e.kind,3,'connections',e.artist,NULL,
 e.occurred_at,NULL,e.kind='PermissionDenied','integrations'
 FROM integrations.event e JOIN profiles.artist a ON a.id=e.artist
 WHERE e.kind IN ('PermissionDenied','ClaimSubmitted','Link:review','PrimaryChanged')
UNION ALL
-- A release belongs to the canonical song, regardless of how many primary
-- artists the listener follows or how many edits are published later.
SELECT DISTINCT f.actor,'fan','releases','release:'||p.song,'followed_release',4,'song',p.song,NULL::uuid,
 p.published_at,p.published_at+interval '48 hours',false,'releases'
 FROM (SELECT DISTINCT ON(song) song,num,published_at FROM music.submission WHERE state='published'
 ORDER BY song,published_at,num) p
 JOIN music.credit c USING(song,num) JOIN engagement.relationship f ON f.kind='artist' AND f.target=c.artist::text AND f.action='follow'
 WHERE c.accepted AND c.role='primary' AND f.added_at<=p.published_at
 AND notifications.follows_release(f.actor,p.song,p.published_at)
UNION ALL
SELECT coalesce(ar.account_id,b.subject_id),CASE WHEN b.subject='fan' THEN 'fan' ELSE 'artist' END,
 CASE WHEN e.kind='BadgeEarned' THEN 'awards' ELSE 'corrections' END,
 'award:'||e.id,e.kind,3,'badges',NULL,e.revision,e.recorded_at,NULL,e.kind<>'BadgeEarned','awards'
 FROM badges.event e JOIN badges.award b ON b.id=e.award
 LEFT JOIN music.song s ON b.subject='song' AND s.id=b.subject_id
 LEFT JOIN profiles.artist ar ON ar.id=CASE WHEN b.subject='artist' THEN b.subject_id ELSE s.artist END
 WHERE (b.subject='fan' OR ar.id IS NOT NULL)
 AND (e.kind<>'BadgeEarned' OR b.revoked_at IS NULL)
UNION ALL
-- Resolve a dual-role recipient once. A correction includes people displaced
-- from any earlier revision, never a public provisional placement.
SELECT a.id,CASE WHEN ar.id IS NULL THEN 'fan' ELSE 'artist' END,
 CASE WHEN o.number>1 THEN 'corrections' ELSE 'charts' END,'edition:'||o.revision,
 CASE WHEN o.number>1 THEN 'EditionCorrected' WHEN affected.placed THEN 'ChartPlacement' ELSE 'EditionPublished' END,
 3,'edition',o.id,o.revision,o.published_at,
 CASE WHEN s.cadence='weekly' AND o.number=1 THEN o.published_at+interval '72 hours' END,
 o.number>1,'charts'
 FROM charts.official o JOIN charts.series s ON s.id=o.series
 JOIN identity.account a ON a.created_at<=o.published_at
 LEFT JOIN music.artist ar ON ar.account_id=a.id LEFT JOIN profiles.owner own ON own.account_id=a.id
 CROSS JOIN LATERAL(SELECT EXISTS(
 SELECT FROM charts.revision r JOIN charts.placement p ON p.revision=r.id
 LEFT JOIN music.song m ON s.kind='song' AND m.id=p.subject
 WHERE r.edition=o.id AND (s.kind='artist' AND p.subject=ar.id OR m.artist=ar.id)) placed) affected
 WHERE affected.placed OR (o.number=1 AND (s.institution IS NULL OR s.institution=ar.institution_id
 OR s.institution=own.affiliation OR EXISTS(SELECT FROM engagement.relationship f WHERE f.actor=a.id
 AND f.kind='institution' AND f.action='follow' AND f.target=s.institution::text AND f.added_at<=o.published_at)));

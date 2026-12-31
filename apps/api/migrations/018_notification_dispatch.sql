-- The first successful delivery of a summary covers the other queued
-- members. The stable bundle key also survives a lost gateway response.
ALTER TABLE notifications.mail ADD COLUMN bundle text;
CREATE INDEX mail_bundle ON notifications.mail(bundle) WHERE bundle IS NOT NULL;
CREATE INDEX notice_source ON notifications.notice(source);
CREATE INDEX notice_daily ON notifications.notice(account,topic,created_at);
CREATE INDEX notice_target ON notifications.notice(target,revision) WHERE target IS NOT NULL;

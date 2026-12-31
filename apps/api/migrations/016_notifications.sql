CREATE SCHEMA notifications;

-- A deployment boundary prevents a replay of old domain history at rollout.
CREATE TABLE notifications.startup (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 since timestamptz NOT NULL DEFAULT clock_timestamp()
);
INSERT INTO notifications.startup DEFAULT VALUES;

-- Preserve effective versions. Looking only at the latest value would send
-- events from a muted interval after the recipient opted back in.
CREATE TABLE notifications.preference (
 account uuid REFERENCES identity.account ON DELETE CASCADE,
 version bigint CHECK(version>0),
 settings jsonb NOT NULL CHECK(jsonb_typeof(settings)='object'),
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(account,version)
);
CREATE INDEX preference_at ON notifications.preference(account,changed_at DESC);

CREATE TABLE notifications.notice (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 account uuid NOT NULL REFERENCES identity.account ON DELETE CASCADE,
 role text NOT NULL CHECK(role IN ('account','artist','fan')),
 topic text NOT NULL CHECK(topic IN ('security','account','charts','releases','awards','submissions','collaborations','integrations','corrections','reminders')),
 source text NOT NULL,
 template text NOT NULL,
 template_version integer NOT NULL DEFAULT 1,
 priority smallint NOT NULL CHECK(priority BETWEEN 1 AND 5),
 target_type text NOT NULL CHECK(target_type IN ('security','profile','edition','song','studio','badges','connections','invitation')),
 target uuid,
 revision uuid,
 occurred_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz,
 preference_version bigint NOT NULL DEFAULT 0,
 visible boolean NOT NULL DEFAULT true,
 read_at timestamptz,
 archived_at timestamptz,
 group_key text NOT NULL,
 UNIQUE(account,role,topic,source),
 CHECK(topic<>'security' OR (role='account' AND archived_at IS NULL AND visible))
);
CREATE INDEX inbox_page ON notifications.notice(account,role,id DESC) WHERE visible AND archived_at IS NULL;
CREATE INDEX inbox_expiry ON notifications.notice(created_at);

-- Separate channel state. No addresses, message bodies, credentials or
-- provider response bodies are persisted in the optional queue.
CREATE TABLE notifications.mail (
 notice bigint PRIMARY KEY REFERENCES notifications.notice ON DELETE CASCADE,
 delivery_key uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','leased','sent','cancelled','failed')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 6),
 available_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 finished_at timestamptz,
 provider_ref text
);
CREATE INDEX mail_ready ON notifications.mail(available_at) WHERE state IN ('queued','leased');
CREATE TABLE notifications.attempt (
 notice bigint REFERENCES notifications.mail ON DELETE CASCADE,
 number integer CHECK(number BETWEEN 1 AND 6),
 started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 outcome text NOT NULL DEFAULT 'unknown' CHECK(outcome IN ('unknown','accepted','transient','permanent')),
 PRIMARY KEY(notice,number)
);

-- M01 already owns encrypted mandatory email, including the previous
-- verified contact. Mirror only safe, named audit events into one account
-- stream. Never copy challenge material or enqueue a second email.
CREATE FUNCTION notifications.security_notice() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.account_id IS NOT NULL AND NEW.event IN ('new_device','suspicious_login','device_removed','all_devices_removed',
 'factor_enabled','factor_disabled','backup_used','recovered','email_changed','phone_changed','replacement_changed',
 'google_linked','google_unlinked','deletion_requested','account_restored','provider_connected','provider_disconnected') THEN
 INSERT INTO notifications.notice(account,role,topic,source,template,priority,target_type,occurred_at,group_key)
 VALUES(NEW.account_id,'account','security','security:'||NEW.id,NEW.event,1,'security',NEW.occurred_at,'security:'||NEW.id);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER account_alert AFTER INSERT ON identity.activity FOR EACH ROW EXECUTE FUNCTION notifications.security_notice();

-- Current eligibility is deliberately shared by fan-out, dispatch and open.
-- A new follow cannot revive a queued release from an older relationship.
CREATE FUNCTION notifications.follows_release(who uuid,track uuid,at_time timestamptz)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(
 SELECT FROM music.catalogue s JOIN music.credit c ON c.song=s.id AND c.num=s.num
 JOIN music.artist a ON a.id=c.artist JOIN engagement.relationship r ON r.target=a.id::text
 WHERE s.id=track AND r.actor=who AND r.action='follow' AND r.kind='artist' AND r.added_at<=at_time
 AND c.role='primary' AND c.accepted AND a.account_id<>who
 AND NOT EXISTS(SELECT FROM music.credit x JOIN profiles.artist own ON own.id=x.artist
 WHERE x.song=s.id AND x.num=s.num AND x.accepted AND own.account_id=who)
 AND NOT EXISTS(SELECT FROM engagement.exclusion x JOIN music.credit b ON b.artist::text=x.artist
 WHERE x.actor=who AND b.song=s.id AND b.num=s.num AND b.accepted))
$$;

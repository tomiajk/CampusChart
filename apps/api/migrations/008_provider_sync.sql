-- Each authorization is explicit for one approved video and one channel.
-- Disconnect removes the job and the latest observation in the same commit.
CREATE TABLE integrations.sync (
 claim uuid PRIMARY KEY REFERENCES integrations.claim ON DELETE CASCADE,
 connection uuid NOT NULL REFERENCES integrations.connection ON DELETE CASCADE,
 authorized_at timestamptz NOT NULL DEFAULT now(),
 due timestamptz NOT NULL DEFAULT now(),
 lease uuid,
 last_manual timestamptz,
 attempted_at timestamptz,
 succeeded_at timestamptz,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN
 ('pending','current','permission_required','temporarily_unavailable','rate_limited','removed')),
 failures integer NOT NULL DEFAULT 0,
 views numeric(20,0),
 likes numeric(20,0),
 comments numeric(20,0)
);
CREATE INDEX provider_due ON integrations.sync(due);
CREATE FUNCTION integrations.stop_sync() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 DELETE FROM integrations.sync WHERE claim=NEW.id;
 RETURN NEW;
END $$;
CREATE TRIGGER stop_sync AFTER UPDATE OF state ON integrations.claim
 FOR EACH ROW WHEN (NEW.state<>'confirmed') EXECUTE FUNCTION integrations.stop_sync();
-- A reconnect must not inherit statistics consent from a previous grant.
CREATE FUNCTION integrations.reset_consent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 DELETE FROM integrations.sync WHERE connection=NEW.id;
 RETURN NEW;
END $$;
CREATE TRIGGER reset_sync AFTER UPDATE OF connected_at ON integrations.connection
 FOR EACH ROW EXECUTE FUNCTION integrations.reset_consent();

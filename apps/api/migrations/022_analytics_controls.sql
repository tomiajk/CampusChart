-- Do not retain the installation baseline on a deployment that has never
-- collected audience data. The collector seeds it when explicitly enabled.
DELETE FROM analytics.affiliation WHERE NOT EXISTS(SELECT FROM analytics.coverage WHERE 'analytics.audience'=ANY(sources));
CREATE OR REPLACE FUNCTION analytics.remember() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF current_setting('analytics.capture',true)='on' AND
    (TG_OP='INSERT' OR NEW.affiliation IS DISTINCT FROM OLD.affiliation) THEN
 INSERT INTO analytics.affiliation(account,institution) VALUES(NEW.account_id,NEW.affiliation);
 END IF;
 RETURN NEW;
END $$;
CREATE INDEX analytics_subject ON engagement.event(kind,target,occurred_at,id)
 WHERE action IN ('follow','like','save');

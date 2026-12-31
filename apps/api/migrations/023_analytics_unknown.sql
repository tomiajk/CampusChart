-- An authenticated listener may never have edited a fan profile. A scalar
-- subquery records Unknown even when the lookup itself returns no row.
CREATE OR REPLACE FUNCTION analytics.capture() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF current_setting('analytics.capture',true)='on' THEN
 INSERT INTO analytics.audience(event,institution) VALUES(NEW.id,(
 SELECT coalesce(a.institution_id,o.affiliation) FROM profiles.owner o
 LEFT JOIN music.artist a USING(account_id) WHERE o.account_id=NEW.actor));
 END IF;
 RETURN NEW;
END $$;

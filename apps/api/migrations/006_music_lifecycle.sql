-- Optional overrides leave normal artists on the launch defaults.
CREATE TABLE music.quota (
 artist uuid PRIMARY KEY,
 drafts integer NOT NULL DEFAULT 50 CHECK(drafts>0),
 daily integer NOT NULL DEFAULT 10 CHECK(daily>0),
 pending integer NOT NULL DEFAULT 10 CHECK(pending>0)
);
CREATE INDEX music_by_artist ON music.song(artist,updated_at DESC);
CREATE INDEX music_history ON music.submission(song,num,submitted_at DESC);
CREATE INDEX music_artwork_ref ON music.revision(artwork);
CREATE UNIQUE INDEX published_once ON music.submission(song,num) WHERE state='published';

-- M02 conversion is atomic with archiving, even when M05 HTTP routes are
-- paused. Lock in song order before touching pending submissions, as in Go.
CREATE FUNCTION music.archive_artist() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 item record;
BEGIN
 FOR item IN SELECT id,published,version FROM music.song
   WHERE artist=OLD.id AND (NOT archived OR EXISTS(
     SELECT FROM music.submission WHERE song=music.song.id AND state IN ('submitted','in_review','scheduled')))
   ORDER BY id FOR UPDATE
 LOOP
   UPDATE music.submission SET state=CASE WHEN state='scheduled' THEN 'cancelled' ELSE 'withdrawn' END
    WHERE song=item.id AND state IN ('submitted','in_review','scheduled');
   IF FOUND OR item.published IS NOT NULL THEN
     UPDATE music.song SET archived=(published IS NOT NULL),updated_at=clock_timestamp(),version=version+1 WHERE id=item.id;
     INSERT INTO music.event(song,version,actor,kind)
       VALUES(item.id,item.version+1,OLD.account_id,CASE WHEN item.published IS NULL THEN 'SubmissionClosed' ELSE 'ReleaseArchived' END);
   END IF;
 END LOOP;
 RETURN OLD;
END $$;
CREATE TRIGGER music_conversion AFTER UPDATE OF inactive_since ON profiles.artist
 FOR EACH ROW WHEN (OLD.inactive_since IS NULL AND NEW.inactive_since IS NOT NULL) EXECUTE FUNCTION music.archive_artist();
CREATE TRIGGER music_erasure AFTER DELETE ON profiles.artist FOR EACH ROW EXECUTE FUNCTION music.archive_artist();

-- Expire only never-submitted drafts. A late first warning still grants the
-- full two weeks. Any new save resets the warning in the writer.
ALTER TABLE music.song ADD COLUMN warned_at timestamptz;
CREATE INDEX music_expiry ON music.song(updated_at) WHERE published IS NULL;

-- The current application belongs to the artist. Existing verified badges
-- stay authoritative and previous decisions remain in profiles.event.
ALTER TABLE profiles.artist
 ADD COLUMN verification_requested_at timestamptz,
 ADD COLUMN verification_declined_at timestamptz,
 ADD CONSTRAINT verification_state CHECK (
   num_nonnulls(verification_requested_at,verification_declined_at)<=1 AND
   (NOT verified OR (verification_requested_at IS NULL AND verification_declined_at IS NULL))
 );
CREATE INDEX verification_queue ON profiles.artist(verification_requested_at,id)
 WHERE verification_requested_at IS NOT NULL;

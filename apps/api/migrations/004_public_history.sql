-- A reservation is private by default. Only a name that was public before
-- the rename may reveal the current profile through a redirect.
ALTER TABLE profiles.previous_name ADD COLUMN was_public boolean NOT NULL DEFAULT false;

-- Distinguish interrupted uploads from reviewable, stored derivatives.
ALTER TABLE profiles.media ADD COLUMN uploaded_at timestamptz;

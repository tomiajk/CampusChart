-- Run after migrations as the database owner. Provision campuscharts_reader
-- as a dedicated non-owner role without inherited application privileges.
GRANT USAGE ON SCHEMA cc_meta,badges,charts,music,profiles TO campuscharts_reader;
GRANT SELECT ON cc_meta.migrations,badges.definition,charts.official,charts.series,
 charts.edition,charts.placement TO campuscharts_reader;
GRANT SELECT(id,artist) ON music.song TO campuscharts_reader;
GRANT SELECT(id) ON profiles.artist TO campuscharts_reader;

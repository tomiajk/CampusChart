-- Keep the complete ordering private and separate from bounded public rows.
-- Identical computations across scopes share one aggregate audit record.
CREATE TABLE charts.calculation (
 checksum text PRIMARY KEY,
 input_hash text NOT NULL,
 watermark bigint NOT NULL,
 result jsonb NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TRIGGER sealed BEFORE DELETE OR UPDATE ON charts.calculation
 FOR EACH ROW EXECUTE FUNCTION ranking.immutable();

-- Each consumer checkpoints (event_id, position) or processes a whole event
-- atomically. Query by revision, never through the moving official view.
CREATE VIEW charts.delivery_v1 AS
 SELECT ev.id AS event_id,ev.kind AS event_kind,ev.version AS event_version,
 s.id AS series,s.kind,s.cadence,s.institution,e.id AS edition,e.starts_at,
 p.ends_at,p.version AS ruleset,r.id AS revision,r.number,p.previous,r.published_at,
 x.position,x.subject,x.units,x.institutions
 FROM charts.event ev JOIN charts.revision r ON r.id=ev.revision
 JOIN charts.proposal p ON p.id=r.id JOIN charts.edition e ON e.id=r.edition
 JOIN charts.series s ON s.id=e.series JOIN charts.placement x ON x.revision=r.id
 WHERE ev.version=1;

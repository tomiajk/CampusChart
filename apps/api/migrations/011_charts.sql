CREATE SCHEMA charts;

-- Simulation retention must never delete the record of a human decision.
CREATE TABLE charts.activation (
 version text PRIMARY KEY REFERENCES ranking.ruleset,
 simulation uuid NOT NULL,
 checksum text NOT NULL,
 reviewer uuid NOT NULL,
 effective_from timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE charts.series (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 kind text NOT NULL CHECK(kind IN ('artist','song')),
 cadence text NOT NULL CHECK(cadence IN ('weekly','monthly','yearly')),
 institution uuid REFERENCES membership.institution,
 UNIQUE NULLS NOT DISTINCT(kind,cadence,institution)
);
-- Proposals have no public identity until the publication transaction commits.
CREATE TABLE charts.proposal (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 series uuid NOT NULL REFERENCES charts.series,
 starts_at timestamptz NOT NULL,
 ends_at timestamptz NOT NULL CHECK(ends_at>starts_at),
 version text NOT NULL REFERENCES charts.activation,
 preparer uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 previous uuid,
 reason text NOT NULL DEFAULT '',
 CHECK((previous IS NULL AND reason='') OR (previous IS NOT NULL AND length(trim(reason)) BETWEEN 1 AND 500)),
 checksum text NOT NULL,
 candidates jsonb NOT NULL,
 UNIQUE NULLS NOT DISTINCT(series,starts_at,previous,checksum,preparer)
);
CREATE TABLE charts.edition (
 id uuid PRIMARY KEY REFERENCES charts.proposal,
 series uuid NOT NULL REFERENCES charts.series,
 starts_at timestamptz NOT NULL,
 UNIQUE(series,starts_at)
);
CREATE TABLE charts.revision (
 id uuid PRIMARY KEY REFERENCES charts.proposal,
 edition uuid NOT NULL REFERENCES charts.edition,
 number integer NOT NULL CHECK(number>0),
 reviewer uuid NOT NULL,
 published_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(edition,number)
);
ALTER TABLE charts.proposal ADD FOREIGN KEY(previous) REFERENCES charts.revision;
CREATE TABLE charts.placement (
 revision uuid NOT NULL REFERENCES charts.revision,
 position integer NOT NULL CHECK(position BETWEEN 1 AND 100),
 subject uuid NOT NULL,
 units bigint NOT NULL CHECK(units>0),
 institutions uuid[] NOT NULL CHECK(cardinality(institutions)>0),
 PRIMARY KEY(revision,position),
 UNIQUE(revision,subject)
);
-- Consumers read the immutable revision by ID, even after a later correction.
CREATE TABLE charts.event (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 revision uuid NOT NULL REFERENCES charts.revision,
 kind text NOT NULL CHECK(kind IN ('EditionPublished','EditionCorrected','AwardReconciliationRequested')),
 version integer NOT NULL DEFAULT 1 CHECK(version=1),
 UNIQUE(revision,kind)
);

-- Derive pointers from committed rows. A historical correction can never
-- replace a newer current edition or leave a stale movement cache behind.
CREATE VIEW charts.official AS
 SELECT e.id,e.series,e.starts_at,p.ends_at,p.version,r.id AS revision,r.number,r.published_at,p.reason
 FROM charts.edition e JOIN LATERAL (
 SELECT * FROM charts.revision WHERE edition=e.id ORDER BY number DESC LIMIT 1
 ) r ON true JOIN charts.proposal p ON p.id=r.id;

DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['activation','series','proposal','edition','revision','placement','event'] LOOP
 EXECUTE format('CREATE TRIGGER sealed BEFORE DELETE OR UPDATE ON charts.%I FOR EACH ROW EXECUTE FUNCTION ranking.immutable()',t);
 END LOOP;
END $$;

CREATE SCHEMA staff;

-- Only an M01 reauthentication with a live authenticator can set this.
-- A backup code may recover an ordinary account but cannot elevate it.
ALTER TABLE identity.session ADD COLUMN authenticator_until timestamptz;
CREATE TABLE staff.deployment (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 environment text UNIQUE NOT NULL CHECK(environment IN ('staging','production')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE staff.principal (
 account uuid PRIMARY KEY REFERENCES identity.account ON DELETE RESTRICT,
 environment text NOT NULL REFERENCES staff.deployment(environment),
 version bigint NOT NULL DEFAULT 1 CHECK(version>0),
 active boolean NOT NULL DEFAULT true,
 last_active timestamptz NOT NULL DEFAULT now(),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE staff.role (
 name text PRIMARY KEY
);
INSERT INTO staff.role SELECT unnest(ARRAY['owner','access_admin','support','institutions','music','integrations',
 'moderator','rights','appeals','integrity','publisher','awards','editor','communications','analyst','operator','auditor']);
CREATE TABLE staff.entitlement (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account uuid NOT NULL REFERENCES staff.principal,
 role text NOT NULL REFERENCES staff.role,
 scope text NOT NULL CHECK(scope='*' OR scope ~ '^[0-9a-f-]{36}$'),
 granted_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz,
 revoked_at timestamptz,
 CHECK(expires_at IS NULL OR expires_at BETWEEN granted_at AND granted_at+interval '60 minutes'),
 CHECK(role<>'owner' OR (scope='*' AND expires_at IS NULL))
);
CREATE INDEX active_role ON staff.entitlement(account,role) WHERE revoked_at IS NULL;

-- A session is an additional credential, always tied to its live parent.
CREATE TABLE staff.session (
 account uuid PRIMARY KEY REFERENCES staff.principal,
 parent uuid NOT NULL REFERENCES identity.session ON DELETE CASCADE,
 digest bytea UNIQUE NOT NULL,
 version bigint NOT NULL,
 started timestamptz NOT NULL DEFAULT now(),
 touched timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE staff.proposal (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 environment text NOT NULL REFERENCES staff.deployment(environment),
 proposer uuid NOT NULL REFERENCES staff.principal,
 target uuid NOT NULL REFERENCES identity.account ON DELETE CASCADE,
 role text NOT NULL REFERENCES staff.role,
 scope text NOT NULL,
 minutes integer NOT NULL CHECK(minutes BETWEEN 0 AND 60),
 version bigint NOT NULL,
 generation bigint NOT NULL,
 reference text NOT NULL CHECK(length(reference) BETWEEN 1 AND 80),
 created_at timestamptz NOT NULL DEFAULT now(),
 approver uuid REFERENCES staff.principal,
 approved_at timestamptz,
 accepted_at timestamptz,
 CHECK(proposer<>target AND approver IS DISTINCT FROM target AND approver IS DISTINCT FROM proposer),
 CHECK((approved_at IS NULL)=(approver IS NULL))
);
CREATE INDEX invitations ON staff.proposal(target,created_at);
CREATE TABLE staff.audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 environment text NOT NULL,
 actor uuid NOT NULL,
 role text NOT NULL,
 operation text NOT NULL,
 target text NOT NULL,
 reason text NOT NULL,
 request_id text NOT NULL,
 outcome integer NOT NULL,
 high_impact boolean NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX audit_search ON staff.audit(environment,id DESC);
CREATE FUNCTION staff.seal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'staff audit is append only'; END $$;
CREATE TRIGGER seal BEFORE UPDATE OR DELETE OR TRUNCATE ON staff.audit
 FOR EACH STATEMENT EXECUTE FUNCTION staff.seal();
CREATE TABLE staff.alert (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 account uuid NOT NULL,
 kind text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 reviewed_by uuid,
 CHECK(reviewed_by IS DISTINCT FROM account)
);
CREATE TABLE staff.incident (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner uuid NOT NULL REFERENCES staff.principal,
 severity integer NOT NULL CHECK(severity BETWEEN 1 AND 4),
 state text NOT NULL DEFAULT 'open' CHECK(state IN ('open','contained','restored','closed')),
 version integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE staff.timeline (
 incident uuid REFERENCES staff.incident,
 version integer,
 actor uuid NOT NULL,
 state text NOT NULL,
 reference text NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(incident,version)
);
CREATE VIEW staff.live AS
 SELECT p.account,p.environment,p.version,e.id,e.role,e.scope,e.expires_at
 FROM staff.principal p JOIN staff.entitlement e USING(account)
 JOIN identity.account a ON a.id=p.account
 WHERE p.active AND a.staff AND a.factor IS NOT NULL AND p.last_active>now()-interval '30 days'
 AND e.revoked_at IS NULL AND (e.expires_at IS NULL OR e.expires_at>now())
 AND NOT EXISTS(SELECT FROM profiles.owner o WHERE o.account_id=p.account AND o.suspended)
 AND NOT EXISTS(SELECT FROM identity.deletion d WHERE d.account_id=p.account);

-- Revocation is immediate even for credentials issued by another API replica.
CREATE FUNCTION staff.invalidate() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 DELETE FROM staff.session WHERE account=NEW.account;
 UPDATE staff.principal SET version=version+1 WHERE account=NEW.account;
 INSERT INTO staff.alert(account,kind) VALUES(NEW.account,CASE WHEN NEW.revoked_at IS NULL THEN 'granted' ELSE 'revoked' END);
 RETURN NEW;
END $$;
CREATE TRIGGER invalidate AFTER INSERT OR UPDATE OF revoked_at ON staff.entitlement
 FOR EACH ROW EXECUTE FUNCTION staff.invalidate();

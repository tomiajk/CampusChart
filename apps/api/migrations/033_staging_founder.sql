-- Only the deployment owner can write this singleton. The runtime reads
-- the exception through views, never from request headers or account names.
CREATE TABLE staff.staging_founder (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 account uuid UNIQUE NOT NULL REFERENCES staff.principal(account),
 created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE VIEW staff.live AS
 SELECT p.account,p.environment,p.version,e.id,e.role,e.scope,e.expires_at,
        f.account IS NOT NULL AND a.factor IS NULL AS founder_direct
 FROM staff.principal p JOIN staff.entitlement e USING(account)
 JOIN identity.account a ON a.id=p.account
 LEFT JOIN staff.staging_founder f ON f.account=p.account AND p.environment='staging'
 WHERE p.active AND a.staff AND (a.factor IS NOT NULL OR f.account IS NOT NULL)
 AND p.last_active>now()-interval '30 days'
 AND e.revoked_at IS NULL AND (e.expires_at IS NULL OR e.expires_at>now())
 AND NOT EXISTS(SELECT FROM profiles.owner o WHERE o.account_id=p.account AND o.suspended)
 AND NOT EXISTS(SELECT FROM identity.deletion d WHERE d.account_id=p.account);

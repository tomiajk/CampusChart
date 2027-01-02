-- Run inside the verified account bootstrap transaction, never the web role.
DO $founder$
DECLARE
 selected uuid := current_setting('campus.founder')::uuid;
BEGIN
 PERFORM 1 FROM staff.deployment WHERE environment='staging' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'staging deployment required'; END IF;
 -- An optional second identifier prevents a mistaken staging conversion.
 IF nullif(current_setting('campus.expected_email',true),'') IS NOT NULL AND NOT EXISTS(
   SELECT FROM identity.account WHERE id=selected AND email_verified_at IS NOT NULL
   AND lower(email)=lower(current_setting('campus.expected_email'))
 ) THEN RAISE EXCEPTION 'founder identity mismatch'; END IF;
 IF EXISTS (SELECT FROM staff.staging_founder WHERE account=selected) THEN
   RETURN;
 END IF;
 IF EXISTS (SELECT FROM staff.principal) OR EXISTS (SELECT FROM staff.audit WHERE operation='bootstrap') THEN
   RAISE EXCEPTION 'staff already provisioned';
 END IF;
 UPDATE identity.account a SET staff=true,generation=generation+1
 WHERE a.id=selected AND a.email_verified_at IS NOT NULL AND NOT a.staff
 AND NOT EXISTS(SELECT FROM profiles.owner WHERE account_id=a.id AND suspended)
 AND NOT EXISTS(SELECT FROM identity.deletion WHERE account_id=a.id);
 IF NOT FOUND THEN RAISE EXCEPTION 'verified active account required'; END IF;
 -- Pre-grant devices must sign in again before exercising new privileges.
 UPDATE identity.session SET revoked_at=now() WHERE account_id=selected AND revoked_at IS NULL;
 INSERT INTO staff.principal(account,environment) VALUES(selected,'staging');
 INSERT INTO staff.staging_founder(account) VALUES(selected);
 -- Pin the list so future roles require an explicit granting decision.
 INSERT INTO staff.entitlement(account,role,scope)
 SELECT selected,unnest(ARRAY['owner','access_admin','support','institutions','music','integrations',
 'moderator','rights','appeals','integrity','publisher','awards','editor','communications','analyst','operator','auditor']),'*';
 INSERT INTO staff.audit(environment,actor,role,operation,target,reason,request_id,outcome,high_impact)
 SELECT 'staging',selected,role,'bootstrap',selected::text,'staging-founder','deployment',201,true
 FROM staff.entitlement WHERE account=selected;
END
$founder$;

-- Preserve the account's profile rows and membership history. Hiding the
-- artist also removes it from the public catalogue and eligibility views.
WITH archived AS (
 UPDATE profiles.artist SET inactive_since=now()
 WHERE account_id=current_setting('campus.founder')::uuid
 AND inactive_since IS NULL RETURNING account_id
)
UPDATE profiles.owner SET version=version+1 WHERE account_id IN (SELECT account_id FROM archived);

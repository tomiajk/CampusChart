# Verified Render staff access

## Sole founder on verified staging

For initial single-person testing only, set CC_STAGING_FOUNDER_ID on
the staging migration service to the verified account UUID. Run the
normal accounts deployment with CC_PROVISION_ACCOUNTS=yes, without
two-person bootstrap variables. Confirm the founder log and transaction
commit. Clear the UUID and suspend the migration service. Clearing the
input does not remove the grant. Never put account IDs into public source.

The owner signs in again and chooses **Admin Dashboard** from the account menu.
On a denied dashboard read, /staff/admin checks both founder and dashboard
access before opening a separate staff session and retrying the read once. Existing factors are respected. All 17 current roles are
granted and audited. Conflicts and protected decisions requiring a
different person remain enforced. This concentrates privileges in a single
login. Keep this arrangement limited to staging. The existing 30-day
inactivity rule still applies.

To move to team administration, enroll the founder and a second person
in MFA and follow the timed procedure below with the same owner. The
command removes the singleton and adds the access administrator atomically.
Existing owner roles remain until explicitly revoked. The standard
independent invitation process then applies.

Run node stack.mjs --registration --founder in infrastructure/local after
building the web app. This checks the real browser sign-in, admin dashboard,
institution creation, ordinary account rejection, staff logout and a
handover using disposable proof fixtures.

## Before the timed step

Use two different people with verified emails. Each signs in, finishes
onboarding and enables a time-based authenticator under Account → Settings
→ Sign-in & recovery. Store backup codes privately. Open /staff/prepare.
Compare the two account IDs privately with their owners. An account ID is
not an authentication credential. Never share email codes or setup keys.

Use only the staging **migration** service. The API, web and worker must
never receive these bootstrap variables. The normal verified deployment
already provides CC_PROVISION_ACCOUNTS=yes and the migration connection.
Stage these settings without deploying until both participants are ready.

| Variable | Value |
| --- | --- |
| CC_OWNER_ACCOUNT | Owner UUID |
| CC_ADMIN_ACCOUNT | Separate access administrator UUID |
| CC_BOOTSTRAP_CONFIRM | staging |

## One-time activation

Both people request email codes on /staff/prepare and enter them alongside
fresh authenticator codes. Wait for both countdowns. Deploy the latest main
migration image immediately while both five-minute proofs are valid. Resume
the migration service if suspended. A resume can start an older image, so
confirm the deployment commit. Bootstrap mode runs only the staff command
against campuschart_accounts and skips normal migrations and demo seeds.

Look for "staff bootstrap committed" in the migration logs. Suspend the
service and remove the three temporary settings without redeploying.
After a rejection check the environment, account IDs, proof lifetime and
prior commit logs before retrying. Never delete a deployment or audit record.
A successful transaction invalidates the proofs and cannot be repeated.

## Roles and moderation

Each administrator opens /staff/roles with a fresh email and authenticator
code. The owner can also open /staff/admin. Use a third MFA-enabled account
for moderation. One administrator proposes moderator with a case reference,
the other approves and the nominee accepts the invitation privately at
/staff/invitations within 24 hours. Sign in again at /staff/moderation.
Use additional independent reviewers for protected decisions and an
appeals reviewer for appeals. See [M15](../modules/staff.md) for scopes,
conflicts, audit, revocation and other role names.

## Disposable acceptance

Build apps/web. From infrastructure/local run node stack.mjs --test
--production-web with each flag separately, in order.

- --bootstrap-only exercises /staff/prepare, email and authenticator
  verification, recovery, mismatch rejection, competing operators, atomic
  grants, audit records, proof reset and final-owner protection.
- --staff-only checks real staff cookies, proposal, approval, invitation,
  revocation and audit with local principals.
- --moderation-only exercises reports, review, enforcement and appeals.

These checks use temporary databases. Keep destructive exercises off Render.

## Staff-only accounts

The verified staging migration accepts CC_STAGING_FOUNDER_EMAIL on the
migration service as a second check against the verified account selected
by CC_STAGING_FOUNDER_ID. A mismatch aborts provisioning. The conversion
preserves old profiles and closes public artist visibility. Check the
committed transaction and the staff-only confirmation together. Do not
put personal identifiers in the public repository. Use separate accounts
for artist submissions and listening. Staff permissions remain scoped.

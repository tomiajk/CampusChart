# Synthetic staging on Render

Adopted 31 December 2026 for the disposable demonstration deployment only.

Real email and SMS delivery, OAuth and R2 credentials are unavailable.
Returning OTPs in an API response or sharing a seeded login would expose
account access. Instead a staging-only command allocates a new random
example.test address and issues normal cookies. It never looks up an account
by user input. Access ends at logout or session expiry. Changing to a real
identity provider requires a clean deployment without this mode. Session
creation is limited to 40 per 15 minutes across the demo and a total of 500
accounts including fixtures. No staff role is granted.

The account and music services already use private storage operations.
A PostgreSQL adapter preserves those operations across instance sleep,
unlike a local directory. It is capped to protect the small database. Keep
R2 as the default outside this profile. See [data definitions](../database/staging-demo.md).

A separate always-on worker would require an additional service. The staging
instance instead runs sequential worker invocations with their own database
role, a two-minute deadline and a 60-second pause. PostgreSQL JIT is disabled
on both demo connections after repeated notification timeouts. This shares
the container failure boundary and cannot guarantee scheduled times during
sleep. Production must have independent worker supervision.

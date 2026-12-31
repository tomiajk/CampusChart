# 017 · Verify deployment history before accepting traffic

Accepted 19 December 2026

A connection ping misses pending migrations. Running migrations on every
replica would give runtime roles DDL privileges. Keep one explicit deployment
command and share its history comparison with a read-only verifier.

The Go verifier returns a closure. It computes the embedded plan once and
captures it for reuse by concurrent probes. Each invocation receives its own
context, so a cancelled request cannot cancel another probe. The API bounds
the check to one second. The worker shares its existing batch deadline.

The migration command accepts an exact prefix. Runtime requires every entry
and rejects unknown newer versions. This makes rolling upgrades across schema
versions disruptive. Drain old processes before changing history and rehearse
recovery with a compatible image. A successful check covers neither all
business permissions nor manual schema drift. Exercise real queries separately.

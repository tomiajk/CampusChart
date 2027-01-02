# 20.19 • Recovery rehearsal

From infrastructure/local run `node stack.mjs --test --recovery-drill`.
It creates its own cluster, credentials and directories. Keep port 55432 free.
Use a full clone with Git, tar and the preceding staging commit 0ffc81f.

1. Run a worker tick and preserve its database heartbeat.
2. Stop PostgreSQL cleanly before copying the full data directory. Expect the
   next worker process to fail database preflight.
3. Copy the backup to a third directory. Verify the exact heartbeat before
   replaying migrations. A healthy tick must advance its timestamp.
4. Build the candidate and the prior API from a Git archive. Start each in
   turn with the same restricted public reader. Require readiness, current
   chart capability and a successful chart read on the restored schema.
   Verify no heartbeat changes during the switch.

Run the full production-web browser suite for staff alerts and delivery.
A temporary operator reviews a synthetic alert once. Repeated review must
conflict, the reviewed item must disappear, and revocation must block access.
The local HTTPS sink exercises retry after ambiguous delivery.

## Limits

This drills a cold copy with the same PostgreSQL version and a public API
rollback. It cannot prove Render snapshot retention, point-in-time recovery,
web rollback, object recovery or on-call delivery. Do not introduce failures
or replace a database on shared staging. For a real incident, stop writes,
restore into an isolated database, confirm compatibility and grants, then
switch traffic only after review. Roll back application revisions separately
from data. Never reverse applied migrations by editing migration history.

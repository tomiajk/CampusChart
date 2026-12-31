# Phase 19.18 account and artist lifecycle

Continue with [institution administration and membership](phase-19-19.md).

Follow [local setup](phase-19-2.md). Run `node stack.mjs --test --lifecycle-only`
from `infrastructure/local`. For the production web build, first run
`npm run build` in `apps/web`, then add `--production-web` to the command.
Run the regular suite separately. This scenario changes published chart
fixtures that other checks expect to remain available.

## What users see

- **Deactivate artist profile** in Settings switches the account to the fan
  dashboard. Public releases are archived and platform connections are
  disconnected. **Reactivate artist profile** requires an active institution
  and at least 30 days of inactivity. Reactivation keeps the original artist
  ID. Archived songs stay archived.
- **Delete account** requires typing DELETE and verifying identity. It
  hides the artist and releases and revokes existing sessions. Sign in again
  and choose **Requested deletion? Restore account** before the 30-day
  deadline. Complete a new verification to cancel deletion.
- After the deadline restoration is rejected even if the worker has not
  yet run. Cleanup removes the account and credentials. Public chart
  history retains anonymous placements.

```mermaid
stateDiagram-v2
    ActiveArtist --> FanOnly: Deactivate
    FanOnly --> ActiveArtist: Reactivate after 30 days
    ActiveArtist --> PendingDeletion: Delete account
    PendingDeletion --> ActiveArtist: Verify and restore before deadline
    PendingDeletion --> Expired: 720 hours
    Expired --> Erased: Worker cleanup
```

## Verification boundaries

Three disposable artists share published song and artist editions. The
harness seeds initial sessions, advances fixture challenge timestamps
between email requests and moves individual inactivity and deletion
timestamps to exercise deadlines. It leaves application clocks unchanged.

1. Expire a pending deletion. Reject late restoration and run the worker
   twice. Verify one completion event, removal of profile, session, pending
   proof, follow and save records, and removal of the account link from
   security history. Compare both published editions with their original
   results. Only the erased subject IDs should change to null.
2. Convert and reactivate through Chrome. Check the early rejection,
   fan settings, artist identity and continued release archival.
3. Check cancellation and reject stale or incorrect verification. Delete through Chrome,
   check the second session and public visibility, then run the worker
   during the grace period. Sign in with email, verify again and restore.
   Confirm public visibility, security events and rejection of a repeat
   restoration. Confirm that all three synthetic provider connections are
   gone. Each connection uses the local channel callback. Check one queued
   revocation per disconnection before running the worker, and zero pending
   revocations after cleanup. Restoration leaves the channel disconnected.

The worker uses `profiles.cleanup`. The browser fixtures have no uploaded
profile media. The Go integration test `TestMedia` covers deferred media
deletion and completion with an in-memory object store. External storage
and live provider revocation are outside this local check. See the
[profile module](../modules/profiles-membership.md) for retention rules.

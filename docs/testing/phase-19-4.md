# Phase 19.4 artist studio and song management

[Phase 19.5](phase-19-5.md) adds platform versions, ownership decisions
and preferred listening destinations to the local studio exercise.

Follow [local installation](phase-19-2.md) and [artist setup](phase-19-3.md).
From infrastructure/local run `npm test` for the complete browser exercise.
Use `npm start` for manual drafts at https://127.0.0.1:8443/account/studio
after creating an artist at Local Test University. Use synthetic data.
The interactive stack does not create a reviewer. Submissions wait for
review. Automated approval occurs only in the isolated test scenario.

## Process boundaries

The server adds music.public, music.artwork, music.submissions, music.review,
music.scheduling, integrations.song_links and staff.access to the existing
music.drafts setup. The links permission covers the studio list read.
External account connections and link approval are outside this exercise.
The worker adds music.scheduling to the existing delivery batch. Interactive
mode invokes it repeatedly. A worker cannot authorize publication.

The localintegration server build intercepts signed artwork requests for a
fixed dummy bucket inside the process. It keeps objects in memory and rejects
other destinations on the default HTTP transport. Restarting discards them.
No cloud account is contacted. The normal server build is unchanged.

Staff requires a deployment label. The temporary database uses the schema's
staging label on loopback only. No staging database or credentials are used.
The automated test seeds an independent identity with a fresh authenticator
proof and a music entitlement. It opens a staff session through the API in a
separate browser context. This covers reviewer authorization and decisions,
excluding authenticator enrollment and the staff UI.

The launcher initializes PostgreSQL with UTF-8 explicitly. A Windows
WIN1252 cluster failed the accent-insensitive song search integration test.
The database-backed Go suite passed on a fresh UTF-8 cluster.

## Verification on 2026-12-27

```mermaid
sequenceDiagram
  participant A as Artist in Chrome
  participant G as Go API
  participant R as Reviewer API client
  participant W as Worker
  A->>G: Create draft, reload, upload square PNG, edit metadata
  A->>G: Submit, withdraw and resubmit
  G-->>A: Staff review denied (403)
  R->>G: Inspect metadata and artwork, start review, schedule
  A->>G: Cancel schedule, resubmit
  R->>G: Review new submission and approve for a future instant
  G-->>A: Public song unavailable (404)
  W->>W: Publish due approved revision in PostgreSQL
  A->>G: Read public metadata and 64 px JPEG
  A->>G: Archive, verify 404, restore and verify original ID
  A->>G: Delete separate unsubmitted draft
```

Chrome completed the flow with the existing artist forms and confirmations.
The test also checks private copyright metadata stays out of the public
projection and the deleted draft disappears from the owner list.
[Music rules and API walkthrough](../modules/music.md) describe the release
date, scheduling, review and publication boundaries. No schema or HTTP
contract changes were required.

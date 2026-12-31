# Phase 19.5 platform links and ownership

Continue with [fan engagement and library checks](phase-19-6.md).

Run `npm test` from infrastructure/local after the
[local installation](phase-19-2.md). The test extends the
[studio release exercise](phase-19-4.md) on a fresh PostgreSQL cluster.
For a manual run use `npm start`, create an artist and save a song.
Open the song in My music and choose Link version. The interactive stack
leaves claims pending for independent review. Use fictional identifiers.

## Local configuration

In addition to integrations.song_links, the API enables
integrations.profile_links, integrations.ownership_review and the youtube,
apple, spotify, soundcloud and audiomack provider switches. The disposable
API role can update claims and recording assignments, append reviews and
events, resolve reports and allow the existing trigger to clear sync jobs.
The isolated reviewer has the music and integrations roles. Owner actions
run in Chrome. The staff session and decisions use the staff API.

## Acceptance checks

```mermaid
sequenceDiagram
  participant Artist
  participant API
  participant Reviewer
  participant Listener
  Artist->>API: Preview recording URL
  API-->>Artist: Canonical URL and claim ID
  Artist->>API: Declare permission and attribution
  Reviewer->>API: Request evidence
  Artist->>API: Resubmit current version with private evidence
  Reviewer->>API: Confirm recording assignment
  Listener->>API: Read links before song publication
  API-->>Listener: 404
  Artist->>API: Choose preferred confirmed version after release
  Listener->>API: Read public links with provider choice
  API-->>Listener: Listener choice first, then artist preference
  Artist->>API: Unlink preferred version
  API-->>Listener: Remaining confirmed destinations
```

- Save, reload and remove a Spotify artist profile URL. Profile links
  confer no recording ownership.
- Preview all five recording families and strip tracking parameters.
  Reject a lookalike host, repeated confirmation, premature preference,
  owner self-approval and stale review. Confirm a second song cannot
  acquire the same recording.
- Verify pending links stay private, evidence reaches only the reviewer,
  and a guest sees the same ordered destinations as the public API.
  Change the artist preference from Spotify to YouTube, request Apple
  Music through the provider query, reload and unlink YouTube.
- Check that paused channel access hides connection and import actions.
  Simulate reactivation through browser discovery without starting consent.
  Existing account cleanup stays available independently of new consent.

## Limits

Synthetic URLs exercise local parsing and storage. No playback, remote
availability check or external proof of ownership occurs. YouTube account
consent, imports and statistics require separate deployment credentials
and remain off in this stack. The Go provider workflow uses a stub for
consent, sync, expiry, disconnect and revocation. See the
[provider guide](../modules/integrations.md) for those boundaries.
No schema, ranking or HTTP contract changes were needed.

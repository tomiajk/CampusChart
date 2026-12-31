# Phase 19.8 badges, medals and achievements

Continue with [discovery and search](phase-19-9.md).

Run `npm test` from `infrastructure/local` after [local setup](phase-19-2.md).
The full exercise uses the onboarded artist, the approved original release
and a fan who saved that release. The test creates fresh sessions for those
accounts after the earlier logout checks. Only the disposable cluster receives
the synthetic chart evidence.

The API enables `badges.catalogue`, `badges.collections` and `badges.review`.
The worker enables `badges.awards`, `badges.milestones`, `badges.releases`
and `badges.fan`. See the [module guide](../modules/badges.md) for the
catalogue, rule versions and review procedure.

## Evidence and replay

The [Phase 19.7 editions](phase-19-7.md) predate the rules. Check that
the winning song receives no retroactive medal. Following the Go award
replay test, supply consecutive synthetic weekly editions after activation
for nationwide artists and campus songs. The fixture writes placements
and delivery events. The worker alone writes awards and progress.

```mermaid
sequenceDiagram
    participant T as Local test
    participant W as Worker
    participant A as API
    participant B as Browser
    T->>W: Replay two weekly wins and a song podium
    T->>A: Check medal eligibility
    T->>W: Add third win and replay twice
    B->>A: Pin Triple Champion and inspect public medals
    T->>A: Save distinct songs through the fan session
    T->>W: Recompute progress
    B->>A: Open Achievements and My medals
    T->>W: Correct the third win to bronze
    T->>A: Check removal of milestone and pin
    T->>W: Add another win
    T->>A: Check restored award identity
```

- Verify 70 definitions, private collection access, podium order and
  exclusion of an unplaced artist. Two wins fall short of Triple Champion.
  Three wins earn it once, even after replay.
- Confirm First Release, pin an artist award and open medal details in both
  public galleries. A correction removes the pin. Requalification restores
  the original award ID without silently pinning it again.
- Check First Step and Collector. Removing and saving the second song again
  leaves two distinct saves. The third advances progress to 3/3 and adds
  Collector to the private timeline. The named fan client matches Phase 19.6.

For a shorter run, `node stack.mjs --test --charts-only` checks the
chart and award replay paths without the signed-in collection scenarios.
The synthetic calendar never changes rule dates or live publication checks.

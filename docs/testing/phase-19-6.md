# Phase 19.6 fan engagement and library

Continue with [charts and ranking](phase-19-7.md).

After [local installation](phase-19-2.md), run `npm test` in
`infrastructure/local`. The stack starts disposable PostgreSQL, the API,
the cleanup worker and the HTTPS web app. The fan uses the published song
and verified destinations from [Phase 19.5](phase-19-5.md).

```mermaid
sequenceDiagram
    participant F as Signed-in fan
    participant W as Web app
    participant A as API
    participant D as PostgreSQL
    F->>W: Visit visible artist or song
    W->>A: Record view
    F->>W: Follow, like, favourite or save
    W->>A: Update library
    A->>D: Persist relationship
    F->>W: Copy share link
    W->>A: Record share intent
    F->>W: Open provider
    par Independent navigation
        W-->>F: Open destination tab
    and Best effort activity
        W->>A: Send song and stored link IDs
    end
    F->>W: Open My activity
    W->>A: Read or clear selected history
```

## Checks

- Follow the artist again after unfollowing. Like and favourite the artist.
  Like the song, save it, remove the save and restore it. Reload and check
  the five account lists and public like counts. The signed-in API client
  also adds, reads and removes campus and genre follows.
- Copy both canonical links. Open two providers, then repeat with the
  activity request blocked. The destination still opens. The test replaces
  clipboard writes and intercepts provider tabs locally. A share measures
  intent and a click measures navigation. Neither proves delivery or playback.
- Compare My activity with the private history API. Under Settings → Privacy,
  pause both histories, repeat visits and clicks and check that the lists
  stay unchanged. Resume recording, revisit the song and clear each history
  independently. Verify that all five library entries remain and that
  repeated events count once per fan, action, target and day in the database.

The browser fixture uses a named fan user agent because the API excludes
headless user agents from personal history. Production filtering stays in
place. See [engagement rules](../modules/engagement.md) for eligibility
and retention.

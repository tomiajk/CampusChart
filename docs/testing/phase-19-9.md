# Phase 19.9 discovery and search

Continue with [notifications](phase-19-10.md).

After [local setup](phase-19-2.md), run `npm test` from
`infrastructure/local`. For the shorter chart, award and discovery exercise,
run `node stack.mjs --test --charts-only`. Both use fresh PostgreSQL and
Chrome over HTTPS. The stack enables the public, personal and editorial
[discovery modules](../modules/discovery.md) and runs discovery cleanup
alongside engagement history cleanup.

## Browser and API checks

The scenario reuses the chart fixture. Four Orbit songs have release dates,
genre and language IDs and one explicit version. The corrected podium from
[award replay](phase-19-8.md) supplies a two-place rise.

- Search for orbit and inspect live suggestions. Combine Songs, campus,
  Afrobeats and Clean only. Two results remain. Open a result, check recent
  searches and clear them. API checks also cover repeated genres, language,
  release period and cursor pagination.
- Check new releases and rising artists. Two independent staff sessions
  propose and approve a spotlight. It stays hidden until approval.
- A test listener follows an artist. Following shows the release. For you
  includes a campus match, excludes the followed artist and omits the
  artist with only an explicit release. Hide a suggestion and undo it.
- Open Explore as a guest and verify public trends without personal reads.
  Disable recommendations and search history for the listener and check
  the feed and public trend again. Expire the test selections and run cleanup.

```mermaid
sequenceDiagram
    participant F as Listener
    participant W as Explore
    participant A as API
    participant D as PostgreSQL
    F->>W: Type two or more characters
    W->>A: Request suggestions after 250 ms
    F->>W: Submit query and apply filters
    W->>A: Search current catalogue
    opt Signed in with history enabled
      W->>A: Save submitted query privately
      F->>W: Select search result
      W->>A: Report only kind and ID
      A->>D: Upsert one selection per account and result
    end
    W->>A: Request public Explore sections
    A->>D: Count eligible accounts in the last 24 hours
    A-->>W: Return qualifying cards without counts
```

The first selection comes from the browser. Additional disposable accounts
use the same named local fan client and authenticated HTTP endpoint. Verify
absence at nine campus and nineteen national selections, then inclusion at
ten and twenty respectively. Repeating a selection cannot advance either
threshold. Pausing history removes that listener from the count.

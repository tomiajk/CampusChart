# Phase 19.11 analytics and reporting

Continue with [moderation and appeals](phase-19-12.md).

After [local setup](phase-19-2.md), run `npm test` from
`infrastructure/local`. To run only the reporting scenario use
`node stack.mjs --test --analytics-only`. Both use Chrome, the local HTTPS
router and disposable PostgreSQL.

The API enables `analytics.collect`, `analytics.reports`, `analytics.songs`,
`analytics.audience`, `analytics.referrals`, `analytics.releases` and
`analytics.export`. The worker runs `analytics.cleanup`. These are first-party
reports. External provider counters require separately authorized connections.
See the [analytics guide](../modules/analytics.md) for reporting windows,
retention and access rules.

## Evidence and timing

A published song and ten listeners at one institution supply the test data.
One listener opens a search result in Chrome. The other actions use signed-in
HTTP sessions. The detail page passes a navigation category to activity
tracking without copying the search text or URL into analytics.

```mermaid
sequenceDiagram
    participant B as Listener
    participant A as API
    participant D as Disposable PostgreSQL
    participant T as Test fixture
    participant R as Artist
    B->>A: View, share, follow, like and save
    A->>D: Record eligible actions and audience snapshots
    R->>A: Request export before coverage
    A-->>R: Reject unmeasured report
    T->>D: Supply coverage and date fixture events to yesterday
    R->>A: Open artist and song reports
    A->>D: Aggregate completed Lagos days and apply privacy thresholds
    R->>A: Create and download private CSV
    A-->>R: Recheck ownership and return redacted report
```

The fixture supplies 60 days of coverage and historical affiliations for
the test listeners. It dates their captured activity into a completed Lagos
day in two steps. No production clock or reporting rule changes. The
12-week series intentionally includes gaps.

## Acceptance checks

- Check that a repeated view keeps its first source and that today stays
  outside completed periods. The full run also checks separate analytics
  records for two provider destinations opened from one song.
- At nine listeners, verify restricted institution, follower and referral
  partitions and a redacted song CSV. At ten, check campus totals, search
  referrals, distinct supporters, net followers and engagement rate.
- Compare the artist overview with the song report, the previous period,
  top song and release entry. Check series lengths for 28 days and 12 weeks.
- Download both seven-day CSVs in Chrome. Check filenames, columns, view
  totals, absence of listener IDs, access denial from another account and
  removal of expired jobs by the worker.

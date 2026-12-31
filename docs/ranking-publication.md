# M08 and M09 · Provisional ranking and publication policies

17 December 2026 · Revision 28 · Staging baseline for simulation, subject to revision.
[Phase 9](modules/ranking.md) implements private M08 simulations. [Phase 10](modules/charts.md) implements staff-approved publication. The prototype is unchanged.

## M08 · Competition

- Rank artists and songs independently. Publish weekly, monthly and yearly
  series nationwide in Nigeria and per institution. FUTA has one membership,
  one artist series and one song series per cadence across all locations.
  Filter the full eligible ranking before truncation. Preserve national scores
  and tie order. Supporters from any institution or none count equally.
  No population adjustment. State, genre, alumni and other art forms are deferred.
- Require a registered, active, unsuspended artist with verified account email,
  unique name, one declared institution and a published song. No student proof,
  minimum follower count, profile completion or provider connection. Require
  approved, published, public songs with an eligible primary artist. Exclude
  duplicate, unpublished, archived and restricted entries. Older and explicit
  releases can compete subject to content rules. No retroactive events.
- Freeze membership per period. Transfers take effect next edition of each
  cadence independently. Do not rewrite affiliations on old editions.
  Conversion to fan-only removes future eligibility. Apply suspension and
  reinstatement effective dates. Preserve historical results.
- Require five distinct eligible supporters and positive points per subject.
  Count each supporter once across direct support and credited songs.
  Fewer than three eligible entries means an informational list only, without
  official positions or podium awards. Never fill empty places.

### Calculation order

Use server-accepted events and half-open Africa/Lagos periods. Compute each
Monday-based week, calendar month and calendar year independently from source
events. Never add published weeks to obtain a monthly total.

1. Reject duplicates, guests, automated or fraudulent activity, self-engagement
   and all confirmed contributors' engagement on their own recordings.
   Count the first eligible acquisition of each relationship if still active at
   cutoff. An undo before close removes credit. Repeated toggles restore at
   most the original credit. A later re-like cannot create fresh acquisition
   points. Existing followers and prior wins never generate recurring points.
2. Per supporter per song, count a like as 3 and a save as 4, capped at 5
   combined. Sum to get song points. Explain anonymous scoring of saves while
   keeping individual libraries private.
3. Per supporter per artist, count a follow as 5 and artist like as 2, capped
   at 6 combined.
4. For artist scoring, divide each supporter's song points equally among
   confirmed primary artists. Featured artists, producers, songwriters and
   unconfirmed credits get no share under this version. Do not redistribute
   ineligible shares. Cap the resulting music total at 10 per supporter per
   artist, then add direct support for a maximum of 16. Sum across supporters.
   Use exact units of 1/60 point for up to five primary artists. Round only
   for display. Present raw points.
5. A collaboration keeps its full song score once nationwide and once per
   distinct eligible primary institution. Two FUTA artists never create a
   second FUTA entry. A featured credit cannot add another institution.

Views, favourites, clicks, shares, notification activity, payments, catalogue
size, medals and provider data add no points. Keep weekly support voting,
momentum bonuses and live public standings off. Compare alternative formulas
only in isolated simulations. Expose aggregate components and exclusions to
the artist without identifying fans or publishing sensitive abuse signals.

### Numerical regression cases

| Song | Like only | Save only | Both | Points |
|---|---:|---:|---:|---:|
| Midnight | 40 | 30 | 20 | 340 |
| No Pressure | 50 | 22 | 30 | 388 |
| City Lights | 32 | 32 | 28 | 364 |
| Outside | 20 | 15 | 10 | 170 |

Outside has two co-primary artists, tobsg and Amara V. Each receives 85
before supporter caps. With no further cap reductions the artist results are:

| Artist | Follow only | Like only | Both | Direct | Music | Total |
|---|---:|---:|---:|---:|---:|---:|
| tobsg | 20 | 15 | 10 | 190 | 340 + 85 | 615 |
| Amara V | 16 | 14 | 8 | 156 | 364 + 85 | 605 |
| Kayo | 24 | 18 | 8 | 204 | 388 | 592 |

If Amara V is instead featured on Outside, tobsg receives the full 170
before caps and Amara V receives zero from that song. If one supporter
likes and saves three solo songs by the same artist, each song receives 5,
the artist's music component receives 10 and direct engagement can add 6.

### Ordering and integrity

Break equal exact scores by distinct supporters, then for artists by distinct
song supporters, new follows and song saves. For songs use saves then likes.
Resolve remaining ties with a documented reproducible edition-specific value
that cannot be rerolled. Reuse national tie order for institution subsets.

Preserve versioned rules, activation dates, input checkpoints, eligibility
decisions, credit allocations, components, exclusions, tie evidence and checksums.
Require approved, simulated rules before activation. Freeze rules for each
period. Never recalculate past results merely to apply a new formula.
Repeat identical inputs to prove determinism and remove all provider data
to test isolation. Keep administrative previews separate from publication.

Deduplicate and rate-limit abuse. Investigate coordinated or suspicious bursts.
Shared devices, IP addresses, VPN use or viral growth alone cannot establish
fraud. Track pending, eligible, duplicate, ineligible, flagged, quarantined,
confirmed fraudulent and restored decisions. Restore points only through
verified events. Separate exclusions from sanctions. Require evidence,
authorized action and appeal rights for penalties. Never allow staff to edit scores.
Missing required data blocks publication. Provider outages have no effect.

## M09 · Official publication

| Series | Close in Lagos | Ingestion allowance | Publication target |
|---|---|---|---|
| Weekly | Monday 00:00 | 30 minutes | Monday noon |
| Monthly | First of next month 00:00 | 2 hours | Second at noon |
| Yearly | January 1 at 00:00 | 6 hours | January 5 at noon |

- Use the original server acceptance time on delayed processing. Activity at
  the exact cutoff enters the next period. Review valid late data after publication
  as a potential correction. Never rely on a client clock.
- Publish up to 100 nationwide and 50 per institution for each chart type.
  Preserve complete eligible results privately. Only official entries count
  toward chart history. Where reliable, offer private provisional points and
  estimated ranges every six hours. Label them provisional. No pre-release awards.
- Schedule, collect, close, process, validate, review, approve and publish.
  Require independent human approval initially. Delay affected results for
  missing inputs, failed validation, missing approval or critical investigations.
  Keep the last official edition accessible with a delay notice.
- Validate completeness, uniqueness, eligibility, caps, ordering, allocation,
  affiliations, ruleset and integrity. Publish related snapshots atomically
  with the current pointers and durable publication events. Deduplicate retries.
  Queue notifications, awards and cache invalidation after commit. Failed
  consumers must not block publication. Never issue awards for simulations.
- Use permanent series, edition and revision IDs. Preserve stable public URLs,
  share cards and cached official results. Keep provisional data private.
  Invalidate corrected views. Show position and score changes separately.
  Compare only adjacent equivalent editions. Distinguish new, return, out,
  unchanged, rise, fall and unknown history. Report peak, debut, last appearance,
  counts, streaks, top finishes, biggest movements, re-entries, best score and
  average charted rank through the selected date. Missing ranks are never zero.
- Allow weekly, monthly and yearly appeals within 7, 14 and 30 days respectively.
  One initial appeal per decision, independent review, target 3–7 working days.
  Allow exceptional investigations. Preserve originals internally and publish
  authorized revisions with reasons, material correction notices and affected
  artist notifications. Reconcile awards, derived movement and streaks.
  Permanent account deletion anonymizes historical attribution without reordering.
- Retain official editions, scores, revisions, rules and placement history
  permanently subject to erasure requirements. Provisional retention targets
  are 24 months for breakdowns, 12 months for supporter detail and 90 days for
  temporary calculations, diagnostics and simulations. Review privacy before launch.
- Gate computation, previews, scoring components, periods, scopes, publication,
  history, private progress, movement, appeals, exports, notifications and awards
  independently. Disabling publication leaves archives readable. Integrity
  controls cannot be bypassed through feature switches.

## Later research · External music performance

Explore whether licensed, comparable music performance data can reflect listening
beyond CampusCharts and encourage account linking. No external input is approved
for ranking. Review each provider's permitted uses, combination restrictions,
coverage, missing data, manipulation risk and fairness for unlinked artists.
Require explicit policy revision and simulations before changing any ruleset.
Do not add a scoring switch or provider dependency to the MVP.

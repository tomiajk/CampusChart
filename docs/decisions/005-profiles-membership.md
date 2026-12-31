# 005 · Profile ownership, privacy and membership time

18 December 2026 · Phase 5 implementation choices

**One name and version.** An account can be a fan before choosing a username.
The first save creates its owner row. A single version makes an old fan form
detect a conflicting artist rename. PostgreSQL serializes owner writes with
an account lock and protects against staff edits with the profile row lock.
Reject a stale edit with 409. The Go decoder uses pointers to distinguish
missing fields from explicit clears. Nested fields are merged, except a
submitted streaming map replaces that whole map.

**Name identity.** Normalize Unicode to NFC and case-fold only the lookup
key. Acquire advisory locks in sorted order for both old and new keys so a
competing claim cannot slip between releasing a name and reserving it.
Keep public spelling and reversible URL encoding. Never generate a suffix.
An expired redirect must stop before a new owner can claim the name.
Reservation and publication are separate, since redirecting a former fan
name would reveal an owner who never chose to publish it.

**Privacy.** Build public responses from a positive list in one SQL snapshot.
Separate private fan and artist JSON from typed relational identities, privacy
settings and membership periods. Use PostgreSQL as the only profile read
source. Keeping public responses uncached ensures visibility changes take
effect on the next read. Hiding institution on the profile does not alter
a competition snapshot. Chart display policy remains open.

**Time.** Use UTC instants and elapsed hours for cooldowns. Store intervals
with an inclusive start and exclusive end. PostgreSQL now() is stable for
the transaction, so closing one row and opening the next leaves no gap.
A GiST exclusion constraint protects history from overlapping backfills.
The ranking engine must pass the start of each Lagos competition period
to membership.At. Directly reading the latest institution would rewrite history.

**Storage and deletion.** Commit a draft identifier before network I/O.
A failed upload can then be collected safely. Record successful storage
separately before accepting review or attachment. Replace an image inside
the profile transaction. For account deletion require fresh proof on both
request and restoration. Authentication and erasure share the account lock.
Record database completion separately from storage completion. A disabled
storage worker cannot block credential erasure. Historical identifiers and
events remain pseudonymous and require a retention policy before launch.

**Scope.** No M04 checks. Institution recognition is an administrative
decision. Conversion and rename events prepare future downstream actions,
with no invented song, follower or ranking data. See the
[runbook and checks](../modules/profiles-membership.md).

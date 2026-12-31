# 006 · Song identity and independent release review

18 December 2026 · Implemented Phase 6 defaults subject to product review

A song needs a permanent identity even while artists correct credits and reviewers examine new artwork. Overwriting a single metadata row would either expose pending edits or take a good release offline. Copying the entire song would split future engagement history.

Use one song UUID with append-only numbered snapshots. The head tracks work, while published selects the public snapshot. An independent version counter also detects changes that leave metadata untouched, including consent and withdrawal. New PATCH requests replace the working snapshot. Every snapshot starts with fresh registered contributor consent, even for description edits. This conservative default increases review work and avoids silently transferring consent to changed recordings.

The Go transaction takes the song lock before changing submissions. Partial unique indexes enforce a single pending submission and a single publication per revision. Scheduling stores a due time in PostgreSQL, avoiding a second queue and a separate distributed commit. A delayed worker can publish late. It records the actual publication instant and never backdates engagement. The event table records transitions for future consumers.

Use the current M01 staff flag and fresh proof for review until scoped permissions exist. Block credited accounts from deciding. Duplicate evidence prompts human review. Automatic merging risks losing distinct performances. Reviewers must check for changed recording identity within a version category.

Keep artwork masters private. Re-encoding derivatives reduces metadata disclosure. The temporary 4096 pixel ceiling and two simultaneous upload slots bound memory use. Validate the ceiling and upload timeout under deployment load.

Archive during artist conversion using a database trigger so profile-only deployments cannot bypass the invariant. This adds a privilege dependency on the music schema. Reactivation requires explicit per-song restoration. Draft cleanup starts its 14-day warning period at actual warning time. The owner library shows warnings until external notification delivery exists.

See the [module guide](../modules/music.md) for deployment, remaining policy work and acceptance checks.

# 013 · Separate security, inbox and optional mail

19 December 2026 · Staging

Reuse transactional source records as the optional outbox. An anti-join against recipient receipts avoids a high-water source checkpoint that could miss a late commit. A unique key protects against concurrent retries. Suppressed receipts remain hidden. Source views trade extra query work for fewer publication-time writes. Measure fan-out plans before large deployments.

Keep encrypted M01 delivery independent. A trigger mirrors only named security events into the shared account stream. A user cannot turn off those warnings with a role preference. Optional mail has separate credentials and a generic authenticated destination.

Persist preference versions because a single current value cannot establish whether an event occurred during a pause. Evaluate the applicable version and every later veto. Commit the lease before network I/O. A timeout after provider acceptance is ambiguous, so retry with a stable key and require sink deduplication. Exactly-once external delivery cannot be inferred from a local receipt.

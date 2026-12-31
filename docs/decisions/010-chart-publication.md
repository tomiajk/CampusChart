# 010 · Independently approve append-only editions

18 December 2026 · Implemented for staging, disabled by default

A preview may use a partial cutoff. Use a completed simulation as evidence for prospective ruleset approval and compute official candidates separately. Recompute on approval so a late integrity decision invalidates stale evidence. This doubles calculation cost and holds a shared lock on integrity decisions during final review. Measure latency and lock contention before launch.

Serialize publishers on the series row. An edition keeps its original proposal UUID and every authorized correction adds a revision. Derive latest pointers with indexed reads to avoid synchronizing mutable pointers with the archive.

Computing movement on read costs more as history grows. It keeps corrections consistent without a cache rebuild or a second publication job. Consider checkpoints after profiling. A versioned placement view allows downstream work to resume independently after downtime.

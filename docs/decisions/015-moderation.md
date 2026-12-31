# 015 · Separate reporting, adjudication and enforcement

19 December 2026 · Adopted for staging

One complaint per receipt protects confidentiality. A partial unique index
serializes matching open intake even across replicas. Reviewers act on the
case, so additional complaints cannot multiply penalties. Appeal tracks use
a separate key space so a later incident cannot prevent a timely appeal.

A PostgreSQL row lock serializes review commands. The version supplied by the
client also detects decisions made from an outdated view. Keeping both handles
concurrent requests and human review delays. Every decision, sanction change,
audit row, outbox event and enabled notice shares one transaction.

Enforce reversible restrictions at the owning views and profile flag.
Checking only the intake handler would expose previously hidden items after
a feature pause. Independent restrictions survive an overturn. Temporary
terms signal mandatory review. This avoids automatic restoration of unsafe
content and requires staffed escalation to prevent excessive duration.

Staging accepts private references and rejects binary uploads. No approved
quarantine, scanner or metadata-removal service is configured. This limits
evidence handling but avoids exposing untrusted attachments or borrowing
public artwork storage. The server never retrieves submitted references.

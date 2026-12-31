# 001 · Process lifecycle and configuration

Accepted on 17 December 2026 for Phase 1.

The API serves concurrent requests while the worker runs one scheduled batch.
Both need consistent feature validation, structured diagnostics and cleanup.
Duplicating startup in each command made it easy for fatal logging to bypass
deferred resource cleanup. A global configuration singleton would also make
tests depend on one another.

Use explicit constructors and a shared entry point in internal/app. Pass
os.Getenv to config.Load and an io.Writer to logging.New. Tests substitute
a map and a buffer. Configuration errors identify the field without echoing
its value. A disabled feature must never require its database credentials.

The commands alone call os.Exit. Go runs deferred functions when their
enclosing function returns, so app.Run returns a status after releasing
resources. The HTTP listener closes first and active requests get a fresh
grace period. Reusing the cancelled signal context would terminate that
period immediately. A timeout forces connections closed and reports failure.
The grace period bounds HTTP draining only. Database operations still need
their own deadlines and must release borrowed connections.

The worker propagates cancellation to its one SQL batch. Failed or interrupted
work returns a nonzero status for the external scheduler. An idle worker
returns success. No scheduler, background queue or new API surface is introduced.

Verify with the configuration, logging and lifecycle tests under apps/api/internal.
Use a disposable migrated database for catalogue and award checks as described
in the [backend guide](../backend.md).

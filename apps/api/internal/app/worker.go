package app

import (
	"context"
	"errors"
	"log/slog"

	"campuscharts/api/internal/analytics"
	"campuscharts/api/internal/badges"
	"campuscharts/api/internal/config"
	"campuscharts/api/internal/discovery"
	"campuscharts/api/internal/engagement"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/integrations"
	"campuscharts/api/internal/moderation"
	"campuscharts/api/internal/modules"
	"campuscharts/api/internal/music"
	"campuscharts/api/internal/notifications"
	"campuscharts/api/internal/platform/database"
	"campuscharts/api/internal/profiles"
	"campuscharts/api/internal/ranking"
)

// One invocation processes one batch. An interrupted batch must not report
// success to the scheduler, which can safely retry pending placements.
func runWorker(ctx context.Context, cfg config.Config, log *slog.Logger) error {
	if !cfg.Modules.WorkerDatabase() {
		log.Debug("worker capabilities disabled")
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, cfg.WorkerTimeout)
	defer cancel()
	db, err := database.Open(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer db.Close()
	if cfg.Identity.Demo {
		cfg.Storage.Demo = db
	}
	// Never run even the first job against an older or divergent schema.
	if err := preflight(db, cfg.StaffEnvironment)(ctx); err != nil {
		return errors.Join(ctx.Err(), errors.New("worker database preflight failed"))
	}
	// Complete independent jobs even if another job fails. The shared deadline
	// still bounds the invocation. Deploy separate workers for isolated budgets.
	var failures error
	if cfg.Modules[modules.CaseCleanup] || cfg.Modules[modules.Escalation] {
		if err := moderation.Maintain(ctx, db, cfg.Modules); err != nil {
			failures = errors.Join(failures, errors.New("moderation maintenance failed"))
		}
	}
	if cfg.Modules[modules.AnalyticsCleanup] {
		if err := analytics.Cleanup(ctx, db); err != nil {
			failures = errors.Join(failures, errors.New("analytics maintenance failed"))
		}
	}
	if cfg.Modules[modules.DiscoveryCleanup] {
		if err := discovery.Cleanup(ctx, db); err != nil {
			failures = errors.Join(failures, errors.New("discovery cleanup failed"))
		}
	}
	if cfg.Modules[modules.RankingCleanup] {
		if err := ranking.Cleanup(ctx, db); err != nil {
			failures = errors.Join(failures, errors.New("ranking cleanup failed"))
		}
	}
	if cfg.Modules[modules.RankingCompute] {
		if err := ranking.Process(ctx, db); err != nil {
			failures = errors.Join(failures, errors.New("ranking simulation failed"))
		}
	}
	if cfg.Modules[modules.HistoryCleanup] {
		if err := engagement.Cleanup(ctx, db); err != nil {
			failures = errors.Join(failures, errors.New("engagement cleanup failed"))
		}
	}
	if cfg.Modules[modules.ProviderCleanup] || cfg.Modules[modules.Connections] {
		if err := integrations.Revoke(ctx, db, cfg.Providers, integrations.NewYouTube(cfg.Providers)); err != nil {
			failures = errors.Join(failures, errors.New("provider cleanup failed"))
		}
	}
	if cfg.Modules[modules.Sync] {
		if err := integrations.Sync(ctx, db, cfg.Providers, integrations.NewYouTube(cfg.Providers)); err != nil {
			failures = errors.Join(failures, errors.New("provider sync failed"))
		}
	}
	if cfg.Modules[modules.DraftCleanup] {
		if err := music.ExpireDrafts(ctx, db); err != nil {
			failures = errors.Join(failures, errors.New("draft maintenance failed"))
		}
	}
	if cfg.Modules[modules.Scheduling] {
		if err := music.PublishDue(ctx, db); err != nil {
			failures = errors.Join(failures, errors.New("scheduled music publication failed"))
		}
	}
	if cfg.Modules[modules.Artwork] {
		if err := music.CleanArtwork(ctx, db, cfg.Storage); err != nil {
			failures = errors.Join(failures, errors.New("music artwork cleanup failed"))
		}
	}
	if cfg.Modules[modules.Awards] || cfg.Modules[modules.FanAwards] || cfg.Modules[modules.Releases] {
		if err := badges.Reconcile(ctx, db, cfg.Modules); err != nil {
			failures = errors.Join(failures, errors.New("award batch failed"))
		} else {
			log.Info("award batch completed")
		}
	}
	if cfg.Modules[modules.Delivery] {
		if err := identity.Deliver(ctx, db, cfg.Identity, cfg.Modules); err != nil {
			failures = errors.Join(failures, errors.New("identity delivery failed"))
		}
	}
	if cfg.Modules[modules.Cleanup] {
		if err := profiles.Cleanup(ctx, db); err != nil {
			failures = errors.Join(failures, errors.New("account cleanup failed"))
		}
		if cfg.Modules[modules.Media] {
			if err := profiles.CleanMedia(ctx, db, cfg.Storage); err != nil {
				failures = errors.Join(failures, errors.New("media cleanup failed"))
			}
		}
	}
	// Optional mail always runs after credential delivery. Deploy separate
	// worker invocations for independent deadlines.
	if cfg.Modules.NotificationWorker() {
		if err := notifications.Run(ctx, db, cfg.Modules, cfg.NoticeSink); err != nil {
			failures = errors.Join(failures, errors.New("notification processing failed"))
		}
	}
	// Report this invocation only. Missing heartbeats must remain visible
	// when a database outage prevents recording a failed run.
	if cfg.Modules[modules.StaffOps] {
		tag, err := db.Exec(ctx, `INSERT INTO staff.heartbeat(environment,healthy)
 SELECT environment,$2 FROM staff.deployment WHERE environment=$1
 ON CONFLICT(environment) DO UPDATE SET observed_at=now(),healthy=excluded.healthy`, cfg.StaffEnvironment, failures == nil)
		if err != nil || tag.RowsAffected() != 1 {
			failures = errors.Join(failures, errors.New("staff heartbeat failed"))
		}
	}
	return errors.Join(failures, ctx.Err())
}

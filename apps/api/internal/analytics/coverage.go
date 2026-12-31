// Package analytics builds private first-party reports from committed activity.
// It has no scoring or provider network dependency.
package analytics

import (
	"campuscharts/api/internal/modules"
	"context"
	"github.com/jackc/pgx/v5/pgxpool"
	"log/slog"
	"time"
)

// Monitor certifies elapsed intervals with the deployment's measurement flags.
// Never bridge a restart or a prolonged database outage. This deliberately
// favors an unavailable bucket over an apparently precise undercount.
func Monitor(ctx context.Context, db *pgxpool.Pool, flags modules.Set, log *slog.Logger) {
	sources := []string{}
	for _, key := range []string{modules.Views, modules.Shares, modules.ArtistFollows, modules.ArtistLikes, modules.SongLikes, modules.Saves, modules.Outbound, modules.Referrals, modules.Audience, modules.SongLinks, modules.Music, modules.Artist} {
		if flags[key] {
			sources = append(sources, key)
		}
	}
	// A pause can span fan affiliation edits. Seed only changed accounts
	// before opening a fresh interval, so earlier boundaries stay intact.
	if flags[modules.Audience] {
		_, err := db.Exec(ctx, `INSERT INTO analytics.affiliation(account,institution)
 SELECT o.account_id,o.affiliation FROM profiles.owner o LEFT JOIN LATERAL
 (SELECT changed_at,institution FROM analytics.affiliation WHERE account=o.account_id ORDER BY changed_at DESC LIMIT 1) a ON true
 WHERE a.changed_at IS NULL OR a.institution IS DISTINCT FROM o.affiliation`)
		if err != nil {
			log.Warn("analytics audience baseline unavailable")
			for i, key := range sources {
				if key == modules.Audience {
					sources = append(sources[:i], sources[i+1:]...)
					break
				}
			}
		}
	}
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	start := time.Now().UTC()
	last := start
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			now := time.Now().UTC()
			if now.Sub(last) > 2*time.Minute {
				start = now
				last = now
				continue
			}
			_, err := db.Exec(ctx, `INSERT INTO analytics.coverage VALUES($1,$2,$3)
 ON CONFLICT(starts_at) DO UPDATE SET ends_at=excluded.ends_at`, start, now, sources)
			if err != nil {
				log.Warn("analytics coverage unavailable")
				start = now
			}
			last = now
		}
	}
}

// Cleanup runs independently of intake so a pause cannot freeze retention.
// Keep the two completed 12-week windows and the in-progress week.
func Cleanup(ctx context.Context, db *pgxpool.Pool) error {
	_, err := db.Exec(ctx, `DELETE FROM analytics.daily WHERE day < date_trunc('week',now() AT TIME ZONE 'Africa/Lagos')::date-175;
 DELETE FROM analytics.affiliation a WHERE changed_at<now()-interval '176 days' AND EXISTS(
 SELECT FROM analytics.affiliation b WHERE b.account=a.account AND b.changed_at>a.changed_at AND b.changed_at<now()-interval '176 days');
 UPDATE analytics.daily SET surface='unknown' WHERE surface<>'unknown' AND day < (now() AT TIME ZONE 'Africa/Lagos')::date-89;
 DELETE FROM analytics.audience a USING engagement.event e WHERE a.event=e.id AND e.occurred_at<now()-interval '90 days';
 DELETE FROM analytics.coverage WHERE ends_at<now()-interval '24 months';
 DELETE FROM analytics.export WHERE created_at<=now()-interval '24 hours';
 UPDATE analytics.export e SET cancelled=true WHERE NOT cancelled AND
 (NOT EXISTS(SELECT FROM music.artist WHERE account_id=e.account) OR
 (song IS NOT NULL AND NOT EXISTS(SELECT FROM analytics.access a WHERE a.account_id=e.account AND a.song=e.song)))`)
	return err
}

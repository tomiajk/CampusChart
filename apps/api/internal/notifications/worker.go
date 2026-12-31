package notifications

import (
	"context"
	"errors"
	"fmt"
	"time"

	"campuscharts/api/internal/config"
	"campuscharts/api/internal/modules"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Run processes optional queues only. Failure in one channel must not hide
// successful inbox work or prevent retention from running.
func Run(ctx context.Context, db *pgxpool.Pool, flags modules.Set, sink config.NoticeSink) error {
	var failures error
	if flags[modules.NoticeDelivery] {
		failures = errors.Join(failures, distribute(ctx, db, flags))
	}
	if flags[modules.NoticeEmail] {
		failures = errors.Join(failures, dispatch(ctx, db, sink))
	}
	if flags[modules.NoticeCleanup] {
		_, err := db.Exec(ctx, `DELETE FROM notifications.notice WHERE id IN(
 SELECT id FROM notifications.notice WHERE created_at<=now()-interval '2160 hours' ORDER BY id LIMIT 5000 FOR UPDATE SKIP LOCKED);
 DELETE FROM notifications.attempt WHERE started_at<=now()-interval '720 hours';
 UPDATE notifications.mail SET provider_ref=NULL WHERE provider_ref IS NOT NULL AND finished_at<=now()-interval '720 hours'`)
		failures = errors.Join(failures, err)
	}
	return failures
}

type candidate struct {
	Account, Role, Topic, Source, Template string
	Priority                               int
	TargetType                             string
	Target, Revision                       *string
	At                                     time.Time
	Expires                                *time.Time
	Email                                  bool
}

func distribute(ctx context.Context, db *pgxpool.Pool, flags modules.Set) error {
	features := []string{"account"}
	for _, name := range []string{"charts", "awards", "releases", "collaborations", "integrations", "reminders"} {
		if flags["notifications."+name] {
			features = append(features, name)
		}
	}
	return pgx.BeginFunc(ctx, db, func(tx pgx.Tx) error {
		// Lock recipients in the same order as M01. SKIP LOCKED leaves an event
		// available to the next invocation while a preference edit is committing.
		rows, err := tx.Query(ctx, `SELECT c.account,c.role,c.topic,c.source,c.template,c.priority,c.target_type,
 c.target,c.revision,c.occurred_at,c.expires_at,c.email_default FROM notifications.outbox c
 JOIN identity.account a ON a.id=c.account CROSS JOIN notifications.startup start
 WHERE c.feature=ANY($1) AND c.occurred_at>=start.since AND c.occurred_at>now()-interval '2160 hours'
 AND (c.expires_at IS NULL OR c.expires_at>now())
 AND NOT EXISTS(SELECT FROM identity.deletion WHERE account_id=a.id)
 AND NOT EXISTS(SELECT FROM profiles.owner WHERE account_id=a.id AND suspended)
 AND (c.role<>'artist' OR EXISTS(SELECT FROM music.artist WHERE account_id=a.id))
 AND NOT EXISTS(SELECT FROM notifications.notice n WHERE n.account=c.account AND n.source=c.source AND (c.target_type='edition' OR (n.role,n.topic)=(c.role,c.topic)))
 ORDER BY c.priority,c.occurred_at,c.source,a.id LIMIT 250 FOR UPDATE OF a SKIP LOCKED`, features)
		if err != nil {
			return err
		}
		items, err := pgx.CollectRows(rows, pgx.RowToStructByPos[candidate])
		if err != nil {
			return err
		}
		for _, item := range items {
			if err = enqueue(ctx, tx, item, flags); err != nil {
				return fmt.Errorf("prepare notification: %w", err)
			}
		}
		return nil
	})
}

// Every version since occurrence can veto delivery. This also handles a
// mute followed by an unmute while the worker was stopped.
func policy(ctx context.Context, tx pgx.Tx, c candidate) (settings, bool, bool, error) {
	var history []settings
	var legacy bool
	var artists []string
	err := tx.QueryRow(ctx, `SELECT
 coalesce((SELECT jsonb_agg(settings ORDER BY version) FROM notifications.preference
 WHERE account=$1 AND version>=coalesce((SELECT max(version) FROM notifications.preference WHERE account=$1 AND changed_at<=$2),0)),'[]'),
 NOT EXISTS(SELECT FROM notifications.legacy WHERE account=$1 AND changed_at>=coalesce(
 (SELECT max(changed_at) FROM notifications.legacy WHERE account=$1 AND changed_at<=$2),'-infinity')
 AND (settings->>$3)::boolean=false),
 ARRAY(SELECT c.artist::text FROM music.catalogue s JOIN music.credit c ON c.song=s.id AND c.num=s.num
 JOIN engagement.relationship f ON f.actor=$1 AND f.kind='artist' AND f.action='follow' AND f.target=c.artist::text
 WHERE s.id=$4 AND c.accepted AND c.role='primary' AND f.added_at<=$2)`, c.Account, c.At, c.Topic, c.Target).Scan(&history, &legacy, &artists)
	if err != nil {
		return settings{}, false, false, err
	}
	// Version zero applies when the first settings edit postdates the event.
	var prior bool
	if len(history) > 0 {
		err = tx.QueryRow(ctx, "SELECT EXISTS(SELECT FROM notifications.preference WHERE account=$1 AND changed_at<=$2)", c.Account, c.At).Scan(&prior)
		if err != nil {
			return settings{}, false, false, err
		}
	}
	if !prior {
		history = append([]settings{defaults()}, history...)
	}
	in, mail := legacy, legacy
	key := c.Role + "." + c.Topic
	for _, v := range history {
		if v.Pause != nil && c.At.Before(*v.Pause) {
			in, mail = false, false
		}
		if allowed, set := v.Inbox[key]; set && !allowed {
			in = false
		}
		allowed, set := v.Email[key]
		if !set {
			allowed = c.Email
		}
		mail = mail && allowed
		if c.Template == "followed_milestone" && c.Target != nil {
			if mode := v.Follows[*c.Target]; mode == "muted" || mode == "music" {
				in, mail = false, false
			}
		}
		if c.Topic == "releases" {
			anyAllowed := false
			for _, id := range artists {
				if v.Follows[id] != "muted" && v.Follows[id] != "achievements" {
					anyAllowed = true
				}
			}
			in, mail = in && anyAllowed, mail && anyAllowed
		}
	}
	return history[len(history)-1], in, mail, nil
}

func enqueue(ctx context.Context, tx pgx.Tx, c candidate, flags modules.Set) error {
	s, in, mail, err := policy(ctx, tx, c)
	if err != nil {
		return err
	}
	group := c.Source
	due := time.Now()
	ordinary := c.Priority >= 3 && c.Topic != "corrections"
	if ordinary && flags[modules.NoticeGrouping] {
		group = fmt.Sprintf("%s:%d", c.Topic, c.At.Unix()/600)
		if c.Revision != nil {
			group = "edition:" + *c.Revision
		}
		due = c.At.Add(10 * time.Minute)
	}
	var id int64
	// A hidden receipt prevents opt-in later from resurrecting skipped alerts.
	err = tx.QueryRow(ctx, `INSERT INTO notifications.notice(account,role,topic,source,template,priority,target_type,
 target,revision,occurred_at,expires_at,preference_version,visible,group_key)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
 ON CONFLICT DO NOTHING RETURNING id`, c.Account, c.Role, c.Topic, c.Source, c.Template, c.Priority, c.TargetType, c.Target, c.Revision, c.At, c.Expires, s.Version, in, group).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil || !mail {
		return err
	}
	bundle := ""
	if ordinary && flags[modules.NoticeGrouping] {
		bundle = c.Account + ":" + c.Role + ":" + group
	}
	// Preserve every inbox row. Only outbound mail is capped or combined.
	if c.Topic == "releases" || c.Topic == "awards" {
		var prior int
		err = tx.QueryRow(ctx, `SELECT count(*) FROM notifications.mail m JOIN notifications.notice n ON n.id=m.notice
 WHERE n.account=$1 AND n.topic IN ('releases','awards') AND (n.occurred_at AT TIME ZONE $2)::date=($3::timestamptz AT TIME ZONE $2)::date`, c.Account, s.Zone, c.At).Scan(&prior)
		if err != nil {
			return err
		}
		if prior >= 3 {
			loc, _ := time.LoadLocation(s.Zone)
			local := c.At.In(loc)
			bundle = c.Account + ":overflow:" + local.Format(time.DateOnly)
			due = time.Date(local.Year(), local.Month(), local.Day()+1, 0, 0, 0, 0, loc)
		}
	}
	if ordinary && flags[modules.NoticeDigests] && s.Digest != "immediate" {
		due = s.digestTime(due)
		bundle = c.Account + ":digest:" + due.UTC().Format(time.RFC3339)
	}
	_, err = tx.Exec(ctx, "INSERT INTO notifications.mail(notice,available_at,bundle) VALUES($1,$2,nullif($3,''))", id, due, bundle)
	return err
}

func (s settings) digestTime(t time.Time) time.Time {
	loc, _ := time.LoadLocation(s.Zone)
	local := t.In(loc)
	next := time.Date(local.Year(), local.Month(), local.Day(), 18, 0, 0, 0, loc)
	if !next.After(local) {
		next = next.AddDate(0, 0, 1)
	}
	if s.Digest == "weekly" {
		next = next.AddDate(0, 0, (8-int(next.Weekday()))%7)
	}
	return next
}

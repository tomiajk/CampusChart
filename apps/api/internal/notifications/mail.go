package notifications

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"campuscharts/api/internal/config"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type letter struct {
	id           int64
	attempt      int
	key, address string
}

func dispatch(ctx context.Context, db *pgxpool.Pool, sink config.NoticeSink) error {
	client := &http.Client{Timeout: 4 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	for range 25 {
		var job letter
		err := pgx.BeginFunc(ctx, db, func(tx pgx.Tx) error { return lease(ctx, tx, &job) })
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		if job.address == "" {
			continue
		}
		// Network calls run outside PostgreSQL. A crash here leaves a renewable
		// lease and the same gateway key, never an uncommitted inbox write.
		outcome, ref, delay := job.send(ctx, client, sink)
		state := "sent"
		if outcome != "accepted" {
			state = "failed"
			if outcome == "transient" && job.attempt < 6 {
				state = "queued"
			}
		}
		_, err = db.Exec(ctx, `WITH finished AS (
   UPDATE notifications.mail SET state=$3,available_at=now()+$4::int*interval '1 second',
   provider_ref=nullif($5,''),finished_at=CASE WHEN $3<>'queued' THEN now() END
   WHERE notice=$1 AND state='leased' AND attempts=$2 RETURNING notice)
   UPDATE notifications.attempt SET outcome=$6 FROM finished f WHERE attempt.notice=f.notice AND number=$2`,
			job.id, job.attempt, state, delay, ref, outcome)
		if err != nil {
			return err
		}
	}
	return nil
}

func lease(ctx context.Context, tx pgx.Tx, j *letter) error {
	var c candidate
	var address, bundle string
	var valid bool
	// Select a current recipient, then evaluate the latest preferences. The
	// original event can have disappeared after a correction or an unfollow.
	err := tx.QueryRow(ctx, `SELECT m.notice,m.attempts,m.delivery_key,coalesce(m.bundle,''),a.email,
 n.account,n.role,n.topic,n.template,n.occurred_at,n.target,coalesce(src.email_default,false),
 src.source IS NOT NULL AND a.email_verified_at IS NOT NULL AND notifications.available(n)
 AND (n.expires_at IS NULL OR n.expires_at>now()) AND n.created_at>now()-interval '2160 hours'
 AND NOT EXISTS(SELECT FROM identity.deletion WHERE account_id=n.account)
 AND NOT EXISTS(SELECT FROM profiles.owner WHERE account_id=n.account AND suspended)
 AND (n.role<>'artist' OR EXISTS(SELECT FROM music.artist WHERE account_id=n.account))
 AND NOT EXISTS(SELECT FROM notifications.mail x WHERE x.bundle=m.bundle AND x.state='sent')
 FROM notifications.mail m JOIN notifications.notice n ON n.id=m.notice JOIN identity.account a ON a.id=n.account
 LEFT JOIN notifications.outbox src ON (src.account,src.source,src.role,src.topic)=(n.account,n.source,n.role,n.topic)
 WHERE m.state IN ('queued','leased') AND m.available_at<=now()
 ORDER BY n.priority,m.available_at,m.notice LIMIT 1 FOR UPDATE OF m,a SKIP LOCKED`).Scan(&j.id, &j.attempt, &j.key, &bundle, &address, &c.Account, &c.Role, &c.Topic, &c.Template, &c.At, &c.Target, &c.Email, &valid)
	if err != nil {
		return err
	}
	s, _, allowed, err := policy(ctx, tx, c)
	if err != nil {
		return err
	}
	if !valid || !allowed || j.attempt >= 6 {
		state := "cancelled"
		if j.attempt >= 6 {
			state = "failed"
		}
		_, err = tx.Exec(ctx, "UPDATE notifications.mail SET state=$2,finished_at=now() WHERE notice=$1", j.id, state)
		return err
	}
	now := time.Now()
	if due := s.nextAllowed(now); due.After(now) {
		_, err = tx.Exec(ctx, "UPDATE notifications.mail SET available_at=$2 WHERE notice=$1", j.id, due)
		return err
	}
	if bundle != "" {
		j.key = fmt.Sprintf("%x", sha256.Sum256([]byte(bundle)))
	}
	j.address = address
	j.attempt++
	_, err = tx.Exec(ctx, `WITH leased AS (
 UPDATE notifications.mail SET attempts=attempts+1,state='leased',available_at=now()+interval '30 seconds'
 WHERE notice=$1 RETURNING notice,attempts)
 INSERT INTO notifications.attempt(notice,number) SELECT notice,attempts FROM leased`, j.id)
	return err
}

// The staging sink resolves the fixed template and authenticated relative
// path. Do not send domain payloads, activity, credentials or names.
func (j letter) send(ctx context.Context, client *http.Client, sink config.NoticeSink) (string, string, int) {
	delay := [...]int{60, 300, 900, 3600, 14400, 0}[j.attempt-1]
	body, _ := json.Marshal(object{"target": j.address, "event": "notification_v1", "path": "/me/notifications"})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, sink.URL, bytes.NewReader(body))
	if err != nil {
		return "permanent", "", 0
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+sink.Token)
	req.Header.Set("Idempotency-Key", j.key)
	resp, err := client.Do(req)
	if err != nil {
		return "transient", "", delay
	}
	defer resp.Body.Close()
	code := resp.StatusCode
	if code >= 200 && code < 300 {
		ref := resp.Header.Get("X-Message-ID")
		if len(ref) > 128 {
			ref = ""
		}
		return "accepted", ref, 0
	}
	if code == 408 || code == 429 || code >= 500 {
		if seconds, err := strconv.ParseInt(resp.Header.Get("Retry-After"), 10, 32); err == nil {
			delay = max(delay, int(seconds))
		}
		return "transient", "", delay
	}
	return "permanent", "", 0
}

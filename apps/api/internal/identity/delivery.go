package identity

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"

	"campuscharts/api/internal/config"
	"campuscharts/api/internal/modules"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Delivery is independent of inbox preferences. A gateway interprets event
// names as templates and accepts an E.164 phone or verified email destination.
type message struct {
	Target string `json:"target"`
	Event  string `json:"event"`
	Code   string `json:"code,omitempty"`
}

func (o *operation) enqueue(m message, id, capability string) error {
	body, e := json.Marshal(m)
	if e != nil {
		return e
	}
	return o.exec("INSERT INTO identity.delivery(payload,challenge_id,capability,account_id) VALUES($1,NULLIF($2,'')::uuid,$3,NULLIF($4,'')::uuid)", o.seal("delivery", body), id, capability, o.account)
}

func (o *operation) notify(event string) error {
	if err := o.audit(event); err != nil {
		return err
	}
	return o.enqueue(message{Target: o.email, Event: event}, "", modules.Sessions)
}

// Deliver leases a bounded batch one message at a time. Release the SQL
// connection before network I/O. A crash after acceptance can replay the
// same Idempotency-Key, which the gateway must deduplicate.
func Deliver(ctx context.Context, pool *pgxpool.Pool, c config.Identity, enabled modules.Set) error {
	if !enabled[modules.Delivery] {
		return nil
	}
	s := newService(pool, c, enabled)
	client := &http.Client{Timeout: 4 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	if _, err := pool.Exec(ctx, `DELETE FROM identity.delivery d USING identity.challenge c WHERE d.challenge_id=c.id AND (c.used_at IS NOT NULL OR c.attempts>=5 OR c.expires_at<=now())`); err != nil {
		return err
	}
	for _, sql := range []string{
		"DELETE FROM identity.attempt WHERE occurred_at<now()-interval '15 minutes'",
		"DELETE FROM identity.proof WHERE expires_at<=now()",
		"DELETE FROM identity.challenge c WHERE created_at<now()-interval '1 hour' AND NOT EXISTS(SELECT FROM identity.delivery WHERE challenge_id=c.id)",
	} {
		if _, err := pool.Exec(ctx, sql); err != nil {
			return err
		}
	}
	allowed := []string{modules.Sessions}
	for _, name := range []string{modules.Email, modules.Phone, modules.Recovery} {
		if enabled[name] {
			allowed = append(allowed, name)
		}
	}
	failed := false
	for range 25 {
		var id string
		var payload []byte
		err := pool.QueryRow(ctx, `WITH pick AS (
 SELECT d.id FROM identity.delivery d LEFT JOIN identity.challenge c ON d.challenge_id=c.id
 WHERE d.available_at<=now() AND d.capability=ANY($1)
 AND (d.challenge_id IS NULL OR (c.used_at IS NULL AND c.attempts<5 AND c.expires_at>now()
 AND (c.purpose NOT IN ('recover_phone','replacement') OR $2)))
 ORDER BY d.available_at,d.id LIMIT 1 FOR UPDATE OF d SKIP LOCKED)
 UPDATE identity.delivery d SET attempts=attempts+1,available_at=now()+interval '30 seconds'
 FROM pick WHERE pick.id=d.id RETURNING d.id::text,d.payload`, allowed, enabled[modules.Phone]).Scan(&id, &payload)
		if errors.Is(err, pgx.ErrNoRows) {
			break
		}
		if err != nil {
			return err
		}
		body, e := s.open("delivery", payload)
		if e != nil {
			return e
		}
		if c.EmailFrom != "" {
			body, e = emailBody(c, id, body)
			if e != nil {
				return e
			}
		}
		req, e := http.NewRequestWithContext(ctx, "POST", c.Gateway, bytes.NewReader(body))
		if e != nil {
			return e
		}
		req.Header.Set("Content-Type", "application/json")
		if c.Brevo {
			req.Header.Set("api-key", c.GatewayToken)
		} else {
			req.Header.Set("Authorization", "Bearer "+c.GatewayToken)
			if c.EmailFrom != "" {
				id = "campuschart-identity-" + id
			}
			req.Header.Set("Idempotency-Key", id)
		}
		resp, e := client.Do(req)
		if e != nil {
			failed = true
			continue
		}
		accepted := resp.StatusCode >= 200 && resp.StatusCode < 300
		if c.Brevo && resp.StatusCode == 400 {
			// An earlier accepted delivery may have lost its response. Other duplicate
			// parameter failures must not be mistaken for an acknowledged message.
			var problem struct{ Code, Message string }
			if json.NewDecoder(io.LimitReader(resp.Body, 4096)).Decode(&problem) == nil {
				accepted = problem.Code == "duplicate_parameter" && strings.Contains(strings.ToLower(problem.Message), "idempoten")
			}
		}
		resp.Body.Close()
		if !accepted {
			failed = true
			continue
		}
		if _, err = pool.Exec(ctx, "DELETE FROM identity.delivery WHERE id=$1", id); err != nil {
			return err
		}
	}
	if failed {
		return errors.New("identity delivery incomplete")
	}
	return nil
}

// emailBody keeps OTPs out of subjects and ignores user-supplied template text.
func emailBody(c config.Identity, id string, raw []byte) ([]byte, error) {
	var m message
	if json.Unmarshal(raw, &m) != nil || email(m.Target) == "" {
		return nil, errors.New("invalid email delivery")
	}
	subject := "CampusCharts account activity"
	text := "There was activity on your CampusCharts account. If this wasn't you, review your sessions and security settings."
	if m.Code != "" {
		subject = "Your CampusCharts verification code"
		text = "Your CampusCharts code is " + m.Code + ". It expires in five minutes. Never share it. If you did not request this code, ignore this message."
	} else {
		switch m.Event {
		case "new_device":
			text = "A new device signed in to CampusCharts. If this wasn't you, revoke the session in your account settings."
		case "google_linked":
			text = "Google sign-in was linked to your CampusCharts account."
		case "google_unlinked":
			text = "Google sign-in was removed from your CampusCharts account."
		}
	}
	if c.Brevo {
		return json.Marshal(map[string]any{
			"sender":  map[string]string{"name": "CampusCharts", "email": c.EmailFrom},
			"to":      []map[string]string{{"email": m.Target}},
			"subject": subject, "textContent": text,
			"headers": map[string]string{"idempotencyKey": id},
		})
	}
	return json.Marshal(map[string]any{"from": c.EmailFrom, "to": []string{m.Target}, "subject": subject, "text": text})
}

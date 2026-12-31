// Package moderation separates confidential intake, staff adjudication and
// enforcement. A report alone has no authority to change a public resource.
package moderation

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"net"
	"net/http"
	"time"

	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/modules"
	"campuscharts/api/internal/platform/database"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type object map[string]any
type operation struct {
	context.Context
	pgx.Tx
	identity.Owner
	flags modules.Set
}

func (o operation) row(q string, args ...any) pgx.Row { return o.QueryRow(o.Context, q, args...) }
func (o operation) exec(q string, args ...any) error {
	_, err := o.Exec(o.Context, q, args...)
	return err
}

// Register keeps appeal access independent of new complaint intake. Existing
// receipts and decisions remain readable when either intake switch is paused.
func Register(r chi.Router, db *pgxpool.Pool, guard identity.Guard, flags modules.Set, key []byte) {
	if guard == nil {
		return
	}
	for _, route := range []struct{ method, path, op, flag string }{
		{"POST", "reports", "report", modules.CaseReports},
		{"GET", "me/reports/{id}", "receipt", ""},
		{"GET", "me/moderation", "mine", ""},
		{"POST", "me/moderation/{id}/responses", "respond", ""},
		{"POST", "appeals", "appeal", modules.Appeals},
		{"POST", "me/appeals", "appeal", modules.Appeals},
		{"GET", "me/appeals/{id}", "status", ""},
		{"GET", "staff/cases", "queue", modules.CaseReview},
		{"GET", "staff/cases/{id}", "detail", modules.CaseReview},
		{"POST", "staff/cases/{id}/transitions", "transition", modules.CaseReview},
		{"POST", "staff/cases/{id}/decisions", "decide", modules.CaseReview},
	} {
		if route.flag != "" && !flags[route.flag] {
			continue
		}
		r.MethodFunc(route.method, "/v1/"+route.path, func(w http.ResponseWriter, r *http.Request) {
			var in complaint
			var reply response
			var a appeal
			var c command
			switch route.op {
			case "respond":
				if !httpapi.ReadJSON(w, r, &reply, 16384) {
					return
				}
			case "report":
				if !httpapi.ReadJSON(w, r, &in, 32768) {
					return
				}
			case "appeal":
				if !httpapi.ReadJSON(w, r, &a, 16384) {
					return
				}
			case "transition", "decide":
				if !httpapi.ReadJSON(w, r, &c, 16384) {
					return
				}
			}
			guard(w, r, func(ctx context.Context, tx pgx.Tx, u identity.Owner) (int, any, error) {
				o := operation{ctx, tx, u, flags}
				id := chi.URLParam(r, "id")
				var code int
				var value any
				var err error
				switch route.op {
				case "respond":
					code, value, err = o.respond(id, reply)
				case "report":
					code, value, err = o.intake(in, false)
				case "appeal":
					code, value, err = o.appeal(a)
				case "receipt", "mine", "status":
					code, value, err = o.private(route.op, id)
				default:
					code, value, err = o.staff(route.op, id, c)
				}
				if errors.Is(err, pgx.ErrNoRows) {
					return 404, nil, nil
				}
				return code, value, err
			})
		})
	}
	if !flags[modules.CaseReports] && !flags[modules.Escalation] {
		return
	}
	r.Post("/v1/reports/guest", func(w http.ResponseWriter, r *http.Request) {
		if !httpapi.SafeRequest(r) {
			httpapi.Error(w, r, http.StatusForbidden)
			return
		}
		var in complaint
		if !httpapi.ReadJSON(w, r, &in, 32768) {
			return
		}
		queue, priority := classify(in.Category)
		if !flags[modules.CaseReports] && queue != "safety" {
			httpapi.Error(w, r, 404)
			return
		}
		// A critical safety tip has its own budget when ordinary intake is saturated.
		prefix := "guest-reports/"
		if priority == 1 {
			prefix = "urgent-reports/"
		}
		// Never trust a caller-supplied forwarding header. Keep a keyed digest
		// only for throttling, separate from the anonymous receipt.
		host, _, _ := net.SplitHostPort(r.RemoteAddr)
		mac := hmac.New(sha256.New, key)
		mac.Write([]byte(prefix + host))
		digest := mac.Sum(nil)
		code := 0
		var result any
		err := database.InTx(r.Context(), db, func(tx pgx.Tx) error {
			o := operation{r.Context(), tx, identity.Owner{}, flags}
			if err := o.exec("SELECT pg_advisory_xact_lock(hashtextextended($1::text,15))", hex.EncodeToString(digest)); err != nil {
				return err
			}
			var count int
			if err := o.row("SELECT count(*) FROM moderation.throttle WHERE digest=$1 AND created_at>now()-interval '1 hour'", digest).Scan(&count); err != nil {
				return err
			}
			if count >= 10 {
				code = 429
				return nil
			}
			if err := o.exec("INSERT INTO moderation.throttle(digest) VALUES($1)", digest); err != nil {
				return err
			}
			var e error
			code, result, e = o.intake(in, true)
			return e
		})
		if err != nil {
			code = 503
		}
		if code >= 400 {
			httpapi.Error(w, r, code)
			return
		}
		httpapi.JSON(w, r, code, result)
	})
}

// workdays skips weekends in the reporting calendar. Public holidays need
// an approved operational calendar before these targets become an SLA.
func workdays(t time.Time, n int) time.Time {
	t = t.In(time.FixedZone("Africa/Lagos", 3600))
	for n > 0 {
		t = t.AddDate(0, 0, 1)
		if t.Weekday() != time.Saturday && t.Weekday() != time.Sunday {
			n--
		}
	}
	return t
}

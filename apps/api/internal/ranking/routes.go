package ranking

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/modules"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

var uuid = regexp.MustCompile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")

type action struct {
	ctx  context.Context
	tx   pgx.Tx
	user identity.Owner
}

// Register keeps the archive readable when computation is paused. No ranking
// route is public, and no preview can trigger chart publication.
func Register(r chi.Router, guard identity.Guard, flags modules.Set) {
	if !flags[modules.RankingPreview] {
		return
	}
	for _, route := range []struct{ method, path, op string }{
		{"POST", "staff/ranking-runs", "start"},
		{"GET", "staff/ranking-runs/{id}", "read"},
		{"GET", "me/ranking-runs/{id}", "own"},
		{"POST", "staff/ranking-decisions", "decide"},
		{"GET", "staff/ranking-decisions", "decisions"},
	} {
		if route.method == "POST" && !flags[modules.RankingCompute] {
			continue
		}
		r.MethodFunc(route.method, "/v1/"+route.path, func(w http.ResponseWriter, r *http.Request) {
			var req request
			var d decision
			if route.op == "start" && !httpapi.ReadJSON(w, r, &req, 1024) {
				return
			}
			if route.op == "decide" && !httpapi.ReadJSON(w, r, &d, 8192) {
				return
			}
			guard(w, r, func(ctx context.Context, tx pgx.Tx, u identity.Owner) (int, any, error) {
				a := action{ctx, tx, u}
				code, body, err := a.run(route.op, r, req, d)
				if errors.Is(err, pgx.ErrNoRows) {
					return 404, nil, nil
				}
				return code, body, err
			})
		})
	}
}

func (a action) run(op string, r *http.Request, req request, d decision) (int, any, error) {
	if op != "own" && (!a.user.Staff || !a.user.Fresh) {
		return 403, nil, nil
	}
	var suspended bool
	if err := a.tx.QueryRow(a.ctx, "SELECT EXISTS(SELECT FROM profiles.owner WHERE account_id=$1 AND suspended)", a.user.ID).Scan(&suspended); err != nil {
		return 0, nil, err
	}
	if suspended {
		return 403, nil, nil
	}
	switch op {
	case "start":
		return a.enqueue(req)
	case "decide":
		return a.decide(d)
	case "decisions":
		q := r.URL.Query()
		if !subjectID(q.Get("kind"), q.Get("subject")) {
			return 422, nil, nil
		}
		var items []byte
		err := a.tx.QueryRow(a.ctx, `SELECT coalesce(jsonb_agg(d ORDER BY id DESC),'[]') FROM ranking.decision d WHERE kind=$1 AND subject=$2`, q.Get("kind"), q.Get("subject")).Scan(&items)
		return 200, json.RawMessage(items), err
	default:
		return a.read(r, op == "own")
	}
}

func subjectID(kind, id string) bool {
	if kind == "song" {
		return uuid.MatchString(id)
	}
	n, err := strconv.ParseInt(id, 10, 64)
	return kind == "event" && err == nil && n > 0 && strconv.FormatInt(n, 10) == id
}
func (d decision) valid() bool {
	if !subjectID(d.Kind, d.Subject) || d.Previous < 0 || strings.TrimSpace(d.Evidence) == "" || strings.ContainsRune(d.Evidence, 0) || utf8.RuneCountInString(d.Evidence) > 1000 {
		return false
	}
	switch d.State {
	case "eligible", "pending", "flagged", "quarantined", "ineligible", "duplicate", "confirmed_fraud", "restored":
		return true
	}
	return false
}

type candidate struct {
	entry
	Points   float64      `json:"points"`
	Position *int         `json:"candidate_position"`
	Shares   []allocation `json:"allocations,omitempty"`
}

func (a action) read(r *http.Request, own bool) (int, any, error) {
	id := chi.URLParam(r, "id")
	if !uuid.MatchString(id) {
		return 404, nil, nil
	}
	var actor string
	if own {
		if err := a.tx.QueryRow(a.ctx, "SELECT id::text FROM music.artist WHERE account_id=$1", a.user.ID).Scan(&actor); err != nil {
			return 0, nil, err
		}
	}
	var p period
	var state, v, hash, checksum string
	var watermark int64
	var out result
	err := a.tx.QueryRow(a.ctx, `SELECT cadence,starts_at,ends_at,cutoff,state,version,input_hash,watermark,coalesce(checksum,''),coalesce(result,'{}')
 FROM ranking.run WHERE id=$1`, id).Scan(&p.Cadence, &p.Start, &p.End, &p.Cutoff, &state, &v, &hash, &watermark, &checksum, &out)
	if err != nil {
		return 0, nil, err
	}
	body := object{"id": id, "simulation": true, "period": p, "state": state, "version": v, "units_per_point": scale}
	if own {
		if state != "completed" {
			return 404, nil, nil
		}
		// No supporter identities, moderation evidence, or provisional positions
		// leave the staff boundary. Group adverse decisions under a neutral message.
		for _, row := range out.Artists {
			if row.ID == actor {
				reason := row.Exclusion
				if reason != "" && reason != "insufficient_support" {
					reason = "not_eligible"
				}
				body["artist"] = object{"points": float64(row.Units) / float64(scale), "direct_units": row.Direct, "music_units": row.Music, "supporters": row.Supporters, "exclusion": reason}
				return 200, body, nil
			}
		}
		return 404, nil, nil
	}
	body["input_hash"] = hash
	body["watermark"] = watermark
	if state != "completed" {
		return 200, body, nil
	}
	q := r.URL.Query()
	kind, campus := q.Get("kind"), q.Get("institution")
	if kind == "" {
		kind = "artist"
	}
	offset := 0
	if q.Has("offset") {
		offset, err = strconv.Atoi(q.Get("offset"))
	}
	if err != nil || offset < 0 || kind != "artist" && kind != "song" || campus != "" && !uuid.MatchString(campus) || q.Has("excluded") && q.Get("excluded") != "true" && q.Get("excluded") != "false" {
		return 400, nil, nil
	}
	excluded := q.Get("excluded") == "true"
	rows := out.Artists
	if kind == "song" {
		rows = out.Songs
	}
	items, total, informational := selectPage(rows, campus, offset, excluded)
	if kind == "song" {
		index := map[string]int{}
		for i, row := range items {
			index[row.ID] = i
		}
		for _, share := range out.Shares {
			if i, ok := index[share.Song]; ok {
				items[i].Shares = append(items[i].Shares, share)
			}
		}
	}
	body["checksum"] = checksum
	body["kind"] = kind
	body["institution"] = campus
	body["items"] = items
	body["total"] = total
	body["informational"] = informational
	body["exclusions"] = out.Exclusions
	return 200, body, nil
}

// Filter the complete national order before applying any preview limit.
// Informational lists and entries outside the proposed publication size
// retain their scores without inventing a position.
func selectPage(rows []entry, campus string, offset int, excluded bool) ([]candidate, int, bool) {
	limit := 100
	if campus != "" {
		limit = 50
	}
	page := []candidate{}
	total, eligible := 0, 0
	for _, row := range rows {
		if campus != "" && !slices.Contains(row.Campuses, campus) {
			continue
		}
		if row.Exclusion == "" {
			eligible++
		}
		if (row.Exclusion != "") != excluded {
			continue
		}
		total++
		if total > offset && len(page) < 50 {
			page = append(page, candidate{entry: row, Points: float64(row.Units) / float64(scale)})
		}
	}
	info := eligible < baseline().Entries
	if !info && !excluded {
		for i := range page {
			n := offset + i + 1
			if n <= limit {
				page[i].Position = &n
			}
		}
	}
	return page, total, info
}

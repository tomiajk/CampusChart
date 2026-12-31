// Package charts publishes independently reviewed M09 editions. Ranking owns
// the formula. This package owns series identity, authorization and history.
package charts

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/modules"
	"campuscharts/api/internal/ranking"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type object map[string]any

var uuid = regexp.MustCompile("^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$")

type draft struct {
	Kind        string `json:"kind"`
	Cadence     string `json:"cadence"`
	Start       string `json:"start"`
	Institution string `json:"institution"`
	Previous    string `json:"previous"`
	Reason      string `json:"reason"`
}
type action struct {
	ctx   context.Context
	tx    pgx.Tx
	actor string
}

// Register keeps the public archive independent of staff and scoring switches.
func Register(r chi.Router, db *pgxpool.Pool, guard identity.Guard, flags modules.Set) {
	registerReads(r, db, flags)
	if !flags[modules.ChartPublish] || !flags[modules.RankingCompute] {
		return
	}
	for _, route := range []struct{ method, path, op string }{
		{"POST", "chart-activations", "activate"}, {"POST", "editions", "prepare"},
		{"GET", "editions/{id}", "review"}, {"POST", "editions/{id}/publish", "publish"},
	} {
		r.MethodFunc(route.method, "/v1/staff/"+route.path, func(w http.ResponseWriter, r *http.Request) {
			var d draft
			var activation struct {
				Simulation string `json:"simulation"`
			}
			var confirm struct {
				Checksum string `json:"checksum"`
			}
			valid := true
			switch route.op {
			case "activate":
				valid = httpapi.ReadJSON(w, r, &activation, 4096)
			case "prepare":
				valid = httpapi.ReadJSON(w, r, &d, 4096)
			case "publish":
				valid = httpapi.ReadJSON(w, r, &confirm, 4096)
			}
			if !valid {
				return
			}
			guard(w, r, func(ctx context.Context, tx pgx.Tx, u identity.Owner) (int, any, error) {
				a := action{ctx, tx, u.ID}
				code, v, err := a.execute(u, route.op, chi.URLParam(r, "id"), activation.Simulation, confirm.Checksum, d)
				if errors.Is(err, pgx.ErrNoRows) {
					return 404, nil, nil
				}
				return code, v, err
			})
		})
	}
}

func (a action) execute(u identity.Owner, op, id, simulation, checksum string, d draft) (int, any, error) {
	if !u.Staff || !u.Fresh {
		return 403, nil, nil
	}
	var suspended bool
	if err := a.tx.QueryRow(a.ctx, "SELECT EXISTS(SELECT FROM profiles.owner WHERE account_id=$1 AND suspended)", a.actor).Scan(&suspended); err != nil {
		return 0, nil, err
	}
	if suspended {
		return 403, nil, nil
	}
	switch op {
	case "activate":
		if !uuid.MatchString(simulation) {
			return 422, nil, nil
		}
		var start time.Time
		err := a.tx.QueryRow(a.ctx, `INSERT INTO charts.activation(version,simulation,checksum,reviewer)
 SELECT version,id,checksum,$2 FROM ranking.run WHERE id=$1 AND state='completed' AND requester<>$2
 ON CONFLICT DO NOTHING RETURNING effective_from`, simulation, a.actor).Scan(&start)
		if errors.Is(err, pgx.ErrNoRows) {
			return 409, nil, nil
		}
		return 201, object{"effective_from": start}, err
	case "prepare":
		return a.prepare(d)
	}
	if !uuid.MatchString(id) {
		return 404, nil, nil
	}
	if op == "review" {
		return a.review(id)
	}
	return a.publish(id, checksum)
}

func (a action) review(id string) (int, any, error) {
	var data json.RawMessage
	err := a.tx.QueryRow(a.ctx, `SELECT to_jsonb(p)||jsonb_build_object('kind',s.kind,'cadence',s.cadence,'institution',s.institution)
 FROM charts.proposal p JOIN charts.series s ON s.id=p.series WHERE p.id=$1`, id).Scan(&data)
	return 200, data, err
}

func (a action) prepare(d draft) (int, any, error) {
	d.Reason = strings.TrimSpace(d.Reason)
	if d.Institution != "" && !uuid.MatchString(d.Institution) || d.Previous != "" && !uuid.MatchString(d.Previous) ||
		(d.Previous == "") != (d.Reason == "") || utf8.RuneCountInString(d.Reason) > 500 || strings.ContainsRune(d.Reason, 0) {
		return 422, nil, nil
	}
	o, ok, err := ranking.Prepare(a.ctx, a.tx, d.Cadence, d.Start, d.Kind, d.Institution)
	if err != nil || !ok {
		return 409, nil, err
	}
	var active bool
	err = a.tx.QueryRow(a.ctx, "SELECT EXISTS(SELECT FROM charts.activation WHERE version=$1 AND effective_from<=$2)", o.Version, o.Start).Scan(&active)
	if err != nil || !active {
		return 409, nil, err
	}
	// A series row is the serialization point even before the first edition.
	_, err = a.tx.Exec(a.ctx, `INSERT INTO charts.series(kind,cadence,institution) VALUES($1,$2,nullif($3,'')::uuid) ON CONFLICT DO NOTHING`, d.Kind, d.Cadence, d.Institution)
	if err != nil {
		return 0, nil, err
	}
	var series, id, reason string
	err = a.tx.QueryRow(a.ctx, `SELECT id FROM charts.series WHERE kind=$1 AND cadence=$2 AND institution IS NOT DISTINCT FROM nullif($3,'')::uuid FOR UPDATE`, d.Kind, d.Cadence, d.Institution).Scan(&series)
	if err != nil {
		return 0, nil, err
	}
	var current, priorHash string
	err = a.tx.QueryRow(a.ctx, `SELECT o.revision,p.checksum FROM charts.official o JOIN charts.proposal p ON p.id=o.revision WHERE o.series=$1 AND o.starts_at=$2`, series, o.Start).Scan(&current, &priorHash)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return 0, nil, err
	}
	if current != d.Previous || priorHash == o.Checksum {
		return 409, nil, nil
	}
	_, err = a.tx.Exec(a.ctx, `INSERT INTO charts.calculation(checksum,input_hash,watermark,result)
 VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`, o.Checksum, o.InputHash, o.Watermark, o.Aggregate)
	if err != nil {
		return 0, nil, err
	}
	err = a.tx.QueryRow(a.ctx, `INSERT INTO charts.proposal(series,starts_at,ends_at,version,preparer,previous,reason,checksum,candidates)
 VALUES($1,$2,$3,$4,$5,nullif($6,'')::uuid,$7,$8,$9) ON CONFLICT DO NOTHING RETURNING id`,
		series, o.Start, o.End, o.Version, a.actor, d.Previous, d.Reason, o.Checksum, o.Rows).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		err = a.tx.QueryRow(a.ctx, `SELECT id,reason FROM charts.proposal WHERE series=$1 AND starts_at=$2 AND preparer=$3 AND checksum=$4 AND previous IS NOT DISTINCT FROM nullif($5,'')::uuid`, series, o.Start, a.actor, o.Checksum, d.Previous).Scan(&id, &reason)
		if err == nil && reason != d.Reason {
			return 409, nil, nil
		}
	}
	if err != nil {
		return 0, nil, err
	}
	return a.review(id)
}

func (a action) publish(id, checksum string) (int, any, error) {
	var series, author, hash, previous string
	var d draft
	// Take this lock before looking up the latest revision. A waiting publisher
	// then sees the winner's commit in the next READ COMMITTED statement.
	err := a.tx.QueryRow(a.ctx, `SELECT s.id,p.preparer,p.checksum,coalesce(p.previous::text,''),s.kind,s.cadence,coalesce(s.institution::text,''),to_char(p.starts_at AT TIME ZONE 'Africa/Lagos','YYYY-MM-DD')
 FROM charts.proposal p JOIN charts.series s ON s.id=p.series WHERE p.id=$1 FOR UPDATE OF s`, id).Scan(&series, &author, &hash, &previous, &d.Kind, &d.Cadence, &d.Institution, &d.Start)
	if err != nil {
		return 0, nil, err
	}
	if author == a.actor {
		return 403, nil, nil
	}
	if checksum != hash {
		return 409, nil, nil
	}
	var edition, latest string
	var number int
	receipt := func() object { return object{"id": edition, "revision": id, "number": number} }
	err = a.tx.QueryRow(a.ctx, "SELECT edition,number FROM charts.revision WHERE id=$1", id).Scan(&edition, &number)
	if err == nil {
		return 200, receipt(), nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return 0, nil, err
	}
	// Serialize with integrity decisions during the final evidence check.
	if _, err = a.tx.Exec(a.ctx, "LOCK TABLE ranking.decision IN SHARE MODE"); err != nil {
		return 0, nil, err
	}
	o, ok, err := ranking.Prepare(a.ctx, a.tx, d.Cadence, d.Start, d.Kind, d.Institution)
	if err != nil || !ok || o.Checksum != hash {
		return 409, nil, err
	}
	err = a.tx.QueryRow(a.ctx, "SELECT id,revision,number FROM charts.official WHERE series=$1 AND starts_at=$2", series, o.Start).Scan(&edition, &latest, &number)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return 0, nil, err
	}
	if latest != previous {
		return 409, nil, nil
	}
	events := []string{"EditionPublished"}
	if previous == "" {
		edition = id
		if _, err = a.tx.Exec(a.ctx, "INSERT INTO charts.edition VALUES($1,$2,$3)", id, series, o.Start); err != nil {
			return 0, nil, err
		}
	} else {
		events = []string{"EditionCorrected", "AwardReconciliationRequested"}
	}
	number++
	// The identity guard commits only after all placements and outbox rows
	// succeed. A reader can see either whole revision, never a partial one.
	_, err = a.tx.Exec(a.ctx, "INSERT INTO charts.revision(id,edition,number,reviewer) VALUES($1,$2,$3,$4)", id, edition, number, a.actor)
	if err != nil {
		return 0, nil, err
	}
	_, err = a.tx.Exec(a.ctx, `INSERT INTO charts.placement(revision,position,subject,units,institutions)
 SELECT $1,ord,(item->>'id')::uuid,(item->>'units')::bigint,ARRAY(SELECT jsonb_array_elements_text(item->'institutions')::uuid)
 FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS candidates(item,ord)`, id, o.Rows)
	if err != nil {
		return 0, nil, err
	}
	_, err = a.tx.Exec(a.ctx, "INSERT INTO charts.event(revision,kind) SELECT $1,unnest($2::text[])", id, events)
	return 201, receipt(), err
}

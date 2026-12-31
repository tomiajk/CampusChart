package ranking

import (
	"context"
	_ "embed"
	"errors"
	"time"

	"campuscharts/api/internal/platform/database"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed snapshot.sql
var snapshotSQL string

type request struct {
	RequestID string     `json:"request_id"`
	Cadence   string     `json:"cadence"`
	Start     string     `json:"start"`
	Cutoff    *time.Time `json:"cutoff,omitempty"`
}
type object = map[string]any

func (a action) enqueue(req request) (int, any, error) {
	if !uuid.MatchString(req.RequestID) {
		return 422, nil, nil
	}
	var cutoff time.Time
	if req.Cutoff != nil {
		cutoff = *req.Cutoff
		if cutoff.IsZero() {
			return 422, nil, nil
		}
	}
	p, err := window(req.Cadence, req.Start, cutoff)
	if err != nil {
		return 422, nil, nil
	}
	var id, state string
	var same bool
	err = a.tx.QueryRow(a.ctx, `SELECT id::text,state,(cadence=$3 AND starts_at=$4 AND cutoff=$5)
 FROM ranking.run WHERE requester=$1 AND request_id=$2`, a.user.ID, req.RequestID, p.Cadence, p.Start, p.Cutoff).Scan(&id, &state, &same)
	if err == nil {
		if !same {
			return 409, nil, nil
		}
		return 200, object{"id": id, "state": state}, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return 0, nil, err
	}
	in, err := capture(a.ctx, a.tx, p)
	if err == invalid {
		return 409, nil, nil
	}
	if err != nil {
		return 0, nil, err
	}
	// Freeze inputs before returning 202. Neither a later undo nor a review
	// may silently change the queued computation.
	err = a.tx.QueryRow(a.ctx, `INSERT INTO ranking.run(requester,request_id,cadence,starts_at,ends_at,cutoff,version,watermark,inputs,input_hash)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id::text`, a.user.ID, req.RequestID, p.Cadence, p.Start, p.End, p.Cutoff, version, in.Watermark, in.Data, digest(in)).Scan(&id)
	return 202, object{"id": id, "state": "queued"}, err
}

// Process handles one frozen run per invocation. A transaction-scoped row
// lock is sufficient because scoring performs no external IO. Cancellation
// rolls back both results and outbox, leaving the request available to retry.
func Process(ctx context.Context, db *pgxpool.Pool) error {
	return database.InTx(ctx, db, func(tx pgx.Tx) error {
		var id, expected string
		var in input
		err := tx.QueryRow(ctx, `SELECT r.id::text,r.cadence,r.starts_at,r.ends_at,r.cutoff,r.version,m.model,r.watermark,r.inputs,r.input_hash
 FROM ranking.run r JOIN ranking.ruleset m ON m.version=r.version
 WHERE state='queued' ORDER BY created_at,r.id LIMIT 1 FOR UPDATE OF r SKIP LOCKED`).
			Scan(&id, &in.Period.Cadence, &in.Period.Start, &in.Period.End, &in.Period.Cutoff, &in.Version, &in.Model, &in.Watermark, &in.Data, &expected)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		// timestamptz may decode in the worker's local zone. Canonical digests must
		// be identical on machines in different time zones.
		in.Period.Start = in.Period.Start.UTC()
		in.Period.End = in.Period.End.UTC()
		in.Period.Cutoff = in.Period.Cutoff.UTC()
		out, e := compute(in)
		if err = ctx.Err(); err != nil {
			return err
		}
		if e != nil || digest(in) != expected {
			_, err = tx.Exec(ctx, "UPDATE ranking.run SET state='blocked',finished_at=clock_timestamp() WHERE id=$1", id)
			return err
		}
		checksum := checksum(expected, out)
		_, err = tx.Exec(ctx, `WITH completed AS (
 UPDATE ranking.run SET state='completed',result=$2,checksum=$3,finished_at=clock_timestamp()
 WHERE id=$1 RETURNING id)
 INSERT INTO ranking.event(run_id) SELECT id FROM completed`, id, out, checksum)
		return err
	})
}

// Both simulation and publication must bind the result to the same evidence.
func checksum(hash string, out result) string {
	return digest(struct {
		Input  string
		Result result
	}{hash, out})
}

type decision struct {
	Kind     string `json:"kind"`
	Subject  string `json:"subject"`
	State    string `json:"state"`
	Evidence string `json:"evidence"`
	Previous int64  `json:"previous"`
}

// Require an explicit previous decision so competing reviewers cannot
// silently overwrite each other. This never upgrades an unverified event.
func (a action) decide(d decision) (int, any, error) {
	if !d.valid() {
		return 422, nil, nil
	}
	var owner bool
	var err error
	if d.Kind == "song" {
		err = a.tx.QueryRow(a.ctx, `SELECT EXISTS(SELECT FROM music.credit c JOIN profiles.artist p ON p.id=c.artist
 WHERE c.song=s.id AND p.account_id=$2) FROM music.song s WHERE id=$1 AND published IS NOT NULL FOR UPDATE`, d.Subject, a.user.ID).Scan(&owner)
	} else {
		err = a.tx.QueryRow(a.ctx, `SELECT actor=$2 OR EXISTS(SELECT FROM profiles.artist p WHERE p.account_id=$2 AND
 (p.id=e.artist OR EXISTS(SELECT FROM music.credit c WHERE c.artist=p.id AND c.song::text=e.target AND e.kind='song')))
 FROM engagement.event e WHERE id=$1::text::bigint AND eligible AND active FOR UPDATE`, d.Subject, a.user.ID).Scan(&owner)
	}
	if err != nil {
		return 0, nil, err
	}
	if owner {
		return 403, nil, nil
	}
	var previous int64
	var state string
	err = a.tx.QueryRow(a.ctx, "SELECT id,state FROM ranking.decision WHERE kind=$1 AND subject=$2 ORDER BY id DESC LIMIT 1", d.Kind, d.Subject).Scan(&previous, &state)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return 0, nil, err
	}
	if previous != d.Previous || d.State == "restored" && (previous == 0 || verified(state)) || d.State == "eligible" && previous != 0 && !verified(state) {
		return 409, nil, nil
	}
	var id int64
	err = a.tx.QueryRow(a.ctx, `INSERT INTO ranking.decision(kind,subject,state,reviewer,evidence) VALUES($1,$2,$3,$4,$5) RETURNING id`, d.Kind, d.Subject, d.State, a.user.ID, d.Evidence).Scan(&id)
	return 201, object{"id": id}, err
}

// Cleanup expires temporary simulations only. Independently gate retention
// so private previews can be paused without abandoning expired supporter data.
func Cleanup(ctx context.Context, db *pgxpool.Pool) error {
	_, err := db.Exec(ctx, `DELETE FROM ranking.run WHERE id IN (
 SELECT id FROM ranking.run WHERE created_at<now()-interval '2160 hours'
 ORDER BY created_at LIMIT 100 FOR UPDATE SKIP LOCKED)`)
	return err
}

// capture keeps supporter pseudonyms and the evidence boundary identical
// across private simulations and separately approved official computations.
func capture(ctx context.Context, tx pgx.Tx, p period) (input, error) {
	in := input{Period: p, Version: version}
	var covered bool
	err := tx.QueryRow(ctx, snapshotSQL, p.Start, p.Cutoff, version).Scan(&covered, &in.Model, &in.Watermark, &in.Data)
	if err != nil {
		return input{}, err
	}
	if !covered || in.Model != baseline() {
		return input{}, invalid
	}
	// Compare identities without storing fan account UUIDs in simulation JSON.
	// Use the same period-specific alias on both sides of the self-check.
	alias := func(id string) string { return digest([]string{version, p.Cadence, p.Start.Format(time.RFC3339), id}) }
	for id, artist := range in.Data.Artists {
		if artist.Owner != "" {
			artist.Owner = alias(artist.Owner)
		}
		in.Data.Artists[id] = artist
	}
	for i := range in.Data.Support {
		e := &in.Data.Support[i]
		if e.Actor != "" {
			e.Actor = alias(e.Actor)
		}
		e.Occurred = e.Occurred.UTC()
	}
	return in, nil
}

package ranking

import (
	"context"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
)

// Placement contains the publishable subset of a candidate. Neither fan
// identities nor review evidence belong in a public edition.
type Placement struct {
	ID           string   `json:"id"`
	Units        int64    `json:"units"`
	Institutions []string `json:"institutions"`
}

// Official is a proposed result. Only M09 can approve its publication.
type Official struct {
	Start, End        time.Time
	Version, Checksum string
	Rows              []Placement
	// Aggregate audit data includes excluded candidates, never individual fans.
	InputHash string
	Watermark int64
	Aggregate result
}

// Prepare recomputes a closed period from first-party sources. The boolean
// distinguishes a policy hold from a database outage. Never promote a
// simulation or trust caller-provided scores, cutoffs or positions.
func Prepare(ctx context.Context, tx pgx.Tx, cadence, date, kind, institution string) (Official, bool, error) {
	p, err := window(cadence, date, time.Time{})
	if err != nil || (kind != "artist" && kind != "song") {
		return Official{}, false, nil
	}
	grace := map[string]time.Duration{"weekly": 30 * time.Minute, "monthly": 2 * time.Hour, "yearly": 6 * time.Hour}
	var ready bool
	err = tx.QueryRow(ctx, `SELECT clock_timestamp()>=$1::timestamptz`, p.End.Add(grace[cadence])).Scan(&ready)
	if err != nil || !ready {
		return Official{}, false, err
	}
	in, err := capture(ctx, tx, p)
	if err == invalid {
		return Official{}, false, nil
	}
	if err != nil {
		return Official{}, false, err
	}
	// A pending investigation is a hold, not a silent zero. Conservatively
	// hold related national and local results until review has concluded.
	unresolved := func(v string) bool { return v == "flagged" || v == "pending" || v == "quarantined" }
	for _, s := range in.Data.Songs {
		if s.Active && unresolved(s.Decision) {
			return Official{}, false, nil
		}
	}
	for _, e := range in.Data.Support {
		if unresolved(e.Decision) {
			return Official{}, false, nil
		}
	}
	out, err := compute(in)
	if err != nil {
		return Official{}, false, nil
	}
	rows, limit := out.Artists, 100
	if kind == "song" {
		rows = out.Songs
	}
	if institution != "" {
		limit = 50
	}
	hash := digest(in)
	o := Official{Start: p.Start, End: p.End, Version: version, InputHash: hash, Watermark: in.Watermark, Aggregate: out, Checksum: checksum(hash, out)}
	for _, r := range rows {
		if r.Exclusion != "" || institution != "" && !slices.Contains(r.Campuses, institution) {
			continue
		}
		o.Rows = append(o.Rows, Placement{r.ID, r.Units, r.Campuses})
		if len(o.Rows) == limit {
			break
		}
	}
	return o, len(o.Rows) >= in.Model.Entries, nil
}

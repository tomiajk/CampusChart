// Package ranking computes private, deterministic M08 simulations.
// There is deliberately no chart publication or provider interface here.
package ranking

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"time"
	_ "time/tzdata"
)

const version = "ng-v1"
const scale int64 = 60

// The compiled version and the immutable database definition must agree.
// Changing a weight requires a new version, never a request parameter.
type rules struct {
	Scale      int64  `json:"scale"`
	SongLike   int64  `json:"song_like"`
	Save       int64  `json:"save"`
	SongCap    int64  `json:"song_cap"`
	Follow     int64  `json:"follow"`
	ArtistLike int64  `json:"artist_like"`
	DirectCap  int64  `json:"direct_cap"`
	MusicCap   int64  `json:"music_cap"`
	Minimum    int    `json:"minimum_supporters"`
	Entries    int    `json:"minimum_entries"`
	Tie        string `json:"tie"`
}

func baseline() rules {
	return rules{Scale: scale, SongLike: 3, Save: 4, SongCap: 5, Follow: 5, ArtistLike: 2, DirectCap: 6, MusicCap: 10, Minimum: 5, Entries: 3, Tie: "sha256-v1"}
}

type period struct {
	Cadence string    `json:"cadence"`
	Start   time.Time `json:"start"`
	End     time.Time `json:"end"`
	Cutoff  time.Time `json:"cutoff"`
}

// Use calendar arithmetic, not a fixed day count or the server's local zone.
func window(cadence, date string, cutoff time.Time) (period, error) {
	lagos, err := time.LoadLocation("Africa/Lagos")
	if err != nil {
		return period{}, err
	}
	start, err := time.ParseInLocation(time.DateOnly, date, lagos)
	if err != nil || start.Year() < 2026 {
		return period{}, invalid
	}
	var end time.Time
	switch {
	case cadence == "weekly" && start.Weekday() == time.Monday:
		end = start.AddDate(0, 0, 7)
	case cadence == "monthly" && start.Day() == 1:
		end = start.AddDate(0, 1, 0)
	case cadence == "yearly" && start.YearDay() == 1:
		end = start.AddDate(1, 0, 0)
	default:
		return period{}, invalid
	}
	if cutoff.IsZero() {
		cutoff = end
	}
	if !cutoff.After(start) || cutoff.After(end) || cutoff.Nanosecond()%1000 != 0 {
		return period{}, invalid
	}
	return period{cadence, start.UTC(), end.UTC(), cutoff.UTC()}, nil
}

var invalid = errors.New("invalid or incomplete ranking input")

type artist struct {
	Owner      string
	Account    *bool
	Active     bool
	Campus     string
	Recognized bool
}
type credit struct {
	Artist    string
	Role      string
	Confirmed bool
}
type song struct {
	Owner            string
	Revision         int
	Active, Approved bool
	Decision         string
	Review           int64
	Credits          []credit
}
type support struct {
	ID                          int64
	Actor, Kind, Target, Action string
	Occurred                    time.Time `json:"occurred_at"`
	Account                     *bool
	Retained                    bool
	Decision                    string
	Review                      int64
}
type snapshot struct {
	Artists map[string]artist
	Songs   map[string]song
	Support []support
}
type input struct {
	Period    period
	Version   string
	Model     rules
	Watermark int64
	Data      snapshot
}

// Internal points always use exact sixtieths. The HTTP projection adds raw
// decimal points only after the ordering and checksum have been finalized.
type entry struct {
	ID             string   `json:"id"`
	Campuses       []string `json:"institutions"`
	Units          int64    `json:"units"`
	Direct         int64    `json:"direct_units"`
	Music          int64    `json:"music_units"`
	Supporters     int      `json:"supporters"`
	SongSupporters int      `json:"song_supporters"`
	Follows        int      `json:"follows"`
	Likes          int      `json:"likes"`
	Saves          int      `json:"saves"`
	Tie            string   `json:"tie"`
	Exclusion      string   `json:"exclusion,omitempty"`
}
type allocation struct {
	Song     string `json:"song"`
	Artist   string `json:"artist"`
	Units    int64  `json:"units"`
	Included bool   `json:"included"`
}
type result struct {
	Artists    []entry        `json:"artists"`
	Songs      []entry        `json:"songs"`
	Shares     []allocation   `json:"shares"`
	Exclusions map[string]int `json:"exclusions"`
}

// Go's JSON encoder sorts map keys. All slices are canonicalized before
// hashing. Run IDs, requesters and execution time must never influence ties.
func digest(v any) string {
	b, err := json.Marshal(v)
	if err != nil {
		return ""
	}
	h := sha256.Sum256(b)
	return hex.EncodeToString(h[:])
}
func (in input) tie(kind, id string) string {
	return digest([]string{in.Version, in.Period.Cadence, in.Period.Start.Format(time.RFC3339), kind, id})
}

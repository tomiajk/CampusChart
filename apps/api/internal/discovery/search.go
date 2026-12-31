// Package discovery exposes current public catalogue projections and private
// discovery controls. It owns no competitive scores or chart positions.
package discovery

import (
	"context"
	"crypto/sha256"
	_ "embed"
	"encoding/base64"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/modules"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed search.sql
var searchSQL string
var uuid = regexp.MustCompile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")

type object map[string]any
type result struct {
	ID       string   `json:"id"`
	Kind     string   `json:"kind"`
	Name     string   `json:"name"`
	Credits  []string `json:"credits"`
	Explicit bool     `json:"explicit"`
	Released *string  `json:"released"`
	Rank     *int     `json:"rank"`
	Typo     bool     `json:"suggestion"`
}
type options struct {
	term, kind, period, sort, anchor, key string
	schools                               []string
	genres, languages                     []int32
	clean, handle                         bool
	limit                                 int
}

func ids(values []string) ([]int32, bool) {
	out := []int32{}
	for _, v := range values {
		n, err := strconv.ParseInt(v, 10, 32)
		if err != nil || n <= 0 {
			return nil, false
		}
		out = append(out, int32(n))
	}
	return out, true
}

// Bind the anchor to the filters without copying private search terms into
// cursors. A cursor is a navigation hint and conveys no access rights.
func parse(q url.Values, suggest, filters bool) (options, bool) {
	o := options{kind: q.Get("type"), sort: q.Get("sort"), period: q.Get("period"), limit: 20, schools: append([]string{}, q["institution"]...)}
	term := strings.TrimSpace(q.Get("q"))
	o.handle = strings.HasPrefix(term, "@")
	o.term = strings.TrimSpace(strings.TrimPrefix(term, "@"))
	if !utf8.ValidString(term) || strings.ContainsRune(term, 0) || utf8.RuneCountInString(term) > 100 || suggest && utf8.RuneCountInString(o.term) < 2 {
		return o, false
	}
	if o.kind == "" {
		o.kind = "all"
	}
	if o.sort == "" {
		o.sort = "relevance"
	}
	if o.period == "" {
		o.period = "all"
	}
	if !slices.Contains([]string{"all", "song", "artist", "institution"}, o.kind) || !slices.Contains([]string{"relevance", "alphabetical", "newest", "rank"}, o.sort) || !slices.Contains([]string{"all", "new", "added"}, o.period) {
		return o, false
	}
	if q.Has("limit") {
		n, e := strconv.Atoi(q.Get("limit"))
		if e != nil || n < 1 || n > 50 {
			return o, false
		}
		o.limit = n
	}
	if suggest {
		o.limit = min(o.limit, 8)
	}
	for _, id := range o.schools {
		if !uuid.MatchString(id) {
			return o, false
		}
	}
	var ok bool
	if o.genres, ok = ids(q["genre"]); !ok {
		return o, false
	}
	if o.languages, ok = ids(q["language"]); !ok {
		return o, false
	}
	count := len(o.schools) + len(o.genres) + len(o.languages)
	if count > 50 || !filters && (count > 0 || o.period != "all") {
		return o, false
	}
	if q.Has("clean") && q.Get("clean") != "true" && q.Get("clean") != "false" {
		return o, false
	}
	o.clean = q.Get("clean") == "true"
	cursor := q.Get("cursor")
	q.Del("cursor")
	o.key = fmt.Sprintf("%x:", sha256.Sum256([]byte(q.Encode())))
	if cursor != "" {
		b, err := base64.RawURLEncoding.DecodeString(cursor)
		if err != nil || !strings.HasPrefix(string(b), o.key) {
			return o, false
		}
		o.anchor = string(b[len(o.key):])
		k, id, _ := strings.Cut(o.anchor, ":")
		if !uuid.MatchString(id) || !slices.Contains([]string{"artist", "song", "institution"}, k) {
			return o, false
		}
	}
	return o, true
}

func search(db *pgxpool.Pool, flags modules.Set, suggest bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		o, ok := parse(r.URL.Query(), suggest, flags[modules.Filters])
		if !ok {
			httpapi.Error(w, r, 422)
			return
		}
		page, err := lookup(r.Context(), db, o)
		respond(w, r, page, err)
	}
}
func lookup(ctx context.Context, db *pgxpool.Pool, o options) (object, error) {
	rows, err := db.Query(ctx, searchSQL, o.term, o.kind, o.schools, o.genres, o.languages, o.clean, o.period, o.handle, o.sort, o.anchor, o.limit+1)
	if err != nil {
		return nil, err
	}
	items, err := pgx.CollectRows(rows, pgx.RowToStructByPos[result])
	if err != nil {
		return nil, err
	}
	next := ""
	if len(items) > o.limit {
		items = items[:o.limit]
		last := items[o.limit-1]
		next = base64.RawURLEncoding.EncodeToString([]byte(o.key + last.Kind + ":" + last.ID))
	}
	return object{"items": items, "next_cursor": next}, nil
}

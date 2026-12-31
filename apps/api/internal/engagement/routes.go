package engagement

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"
	_ "time/tzdata"

	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/modules"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Register keeps every private operation inside M01's session transaction.
// The public endpoints expose only aggregates and shareable destinations.
func Register(r chi.Router, db *pgxpool.Pool, guard identity.Guard, flags modules.Set, store Artwork) {
	if !flags.Engagement() && !flags[modules.SearchHistory] && !flags[modules.ForYou] && !flags[modules.Trends] {
		return
	}
	s := service{db, flags, store}
	if flags[modules.Shares] {
		r.Get("/v1/share/{type}/{id}", s.share)
		r.Get("/v1/share/{type}/{id}/card", httpapi.Limit(2, http.HandlerFunc(s.share)))
	}
	library := flags[modules.ArtistFollows] || flags[modules.InstitutionFollows] || flags[modules.GenreFollows] || flags[modules.ArtistLikes] || flags[modules.SongLikes] || flags[modules.Favourites] || flags[modules.Saves] || flags[modules.Mutes] || flags[modules.Blocks]
	if flags[modules.ArtistFollows] || flags[modules.ArtistLikes] || flags[modules.SongLikes] {
		r.Get("/v1/engagement/{type}/{id}", s.counts)
	}
	history := flags[modules.History]
	track := history || flags[modules.Views] || flags[modules.Shares] || flags[modules.Outbound]
	for _, route := range []struct {
		on               bool
		method, path, op string
	}{
		{library, "GET", "library", "list"},
		{library, "PUT", "library/{action}/{type}/{id}", "add"},
		{library, "DELETE", "library/{action}/{type}/{id}", "remove"},
		{library, "POST", "library/remove", "bulk"},
		{true, "GET", "preferences", "settings"},
		{true, "PATCH", "preferences", "update"},
		{track, "POST", "activity", "track"},
		{history, "GET", "history/{action}", "history"},
		{flags[modules.SearchHistory], "GET", "searches", "searches"},
		{flags[modules.SearchHistory], "POST", "searches", "saveSearch"},
		{flags[modules.SearchHistory], "DELETE", "searches", "clearSearches"},
		{flags[modules.SearchHistory], "DELETE", "searches/{id}", "forgetSearch"},
		{history, "DELETE", "history/{action}", "clear"},
		{history, "DELETE", "history/{action}/{id}", "forget"},
		{flags[modules.Recap], "GET", "recaps/{year}", "recap"},
		{flags[modules.Recap], "GET", "recaps/{year}/card", "card"},
		{flags[modules.Recommendations] && flags[modules.Music], "GET", "recommendations", "recommendations"},
	} {
		if !route.on {
			continue
		}
		handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			req := command{op: route.op}
			switch route.op {
			case "bulk":
				if !httpapi.ReadJSON(w, r, &req.batch, 16384) {
					return
				}
			case "saveSearch":
				var body struct {
					Query string `json:"query"`
				}
				if !httpapi.ReadJSON(w, r, &body, 1024) {
					return
				}
				req.activity = activity{key: key{Action: "search"}, Query: body.Query}
			case "track":
				if !httpapi.ReadJSON(w, r, &req.activity, 2048) {
					return
				}
			case "update":
				if !httpapi.ReadJSON(w, r, &req.settings, 2048) {
					return
				}
			}
			guard(w, r, func(ctx context.Context, tx pgx.Tx, u identity.Owner) (int, any, error) {
				o := operation{ctx, tx, u.ID, flags, automated(r.UserAgent())}
				code, value, err := o.run(r, req)
				if errors.Is(err, pgx.ErrNoRows) {
					return 404, nil, nil
				}
				return code, value, err
			})
		})
		if route.op == "card" {
			handler = httpapi.Limit(2, handler)
		}
		r.MethodFunc(route.method, "/v1/me/"+route.path, handler)
	}
}

// A coarse automation hint only excludes candidate activity. It cannot prove
// fraud and never results in a permanent account penalty.
func automated(agent string) bool {
	agent = strings.ToLower(agent)
	for _, tag := range []string{"bot", "crawler", "spider", "headless"} {
		if strings.Contains(agent, tag) {
			return true
		}
	}
	return false
}

type command struct {
	op       string
	activity activity
	batch    struct {
		Confirm bool  `json:"confirm"`
		Items   []key `json:"items"`
	}
	settings map[string]*bool
}

func (o operation) run(r *http.Request, c command) (int, any, error) {
	// M11 aliases share the M07 privacy, throttling and account-lock boundary.
	search := ""
	switch c.op {
	case "saveSearch":
		c.op = "track"
	case "searches":
		search = "search"
		c.op = "history"
	case "clearSearches":
		search = "search"
		c.op = "clear"
	case "forgetSearch":
		search = "search"
		c.op = "forget"
	}
	var suspended bool
	if err := o.row("SELECT EXISTS(SELECT FROM profiles.owner WHERE account_id=$1 AND suspended)", o.actor).Scan(&suspended); err != nil {
		return 0, nil, err
	}
	if suspended && c.op != "clear" && c.op != "forget" && c.op != "remove" && c.op != "bulk" {
		return 403, nil, nil
	}
	k := key{chi.URLParam(r, "action"), chi.URLParam(r, "type"), chi.URLParam(r, "id")}
	if search != "" {
		k.Action = search
	}
	switch c.op {
	case "add", "remove":
		code, e := o.change(k, c.op == "add")
		return code, nil, e
	case "bulk":
		if !c.batch.Confirm || len(c.batch.Items) < 1 || len(c.batch.Items) > 30 {
			return 422, nil, nil
		}
		for _, item := range c.batch.Items {
			if code, e := o.change(item, false); e != nil || code != 204 {
				return code, nil, e
			}
		}
		return 204, nil, nil
	case "list":
		for _, values := range r.URL.Query() {
			for _, v := range values {
				if strings.ContainsRune(v, 0) {
					return 400, nil, nil
				}
			}
		}
		return o.library(r.URL.Query())
	case "update":
		if len(c.settings) == 0 {
			return 422, nil, nil
		}
		for name, value := range c.settings {
			if value == nil {
				return 422, nil, nil
			}
			switch name {
			case "search_history", "recent_views", "recent_opens", "recommendations", "release_alerts", "achievement_alerts", "institution_chart_alerts":
			default:
				return 422, nil, nil
			}
		}
		if err := o.exec(`INSERT INTO engagement.preference AS p(actor,settings) VALUES($1,$2)
 ON CONFLICT(actor) DO UPDATE SET settings=p.settings||excluded.settings`, o.actor, c.settings); err != nil {
			return 0, nil, err
		}
		fallthrough
	case "settings":
		p, e := o.settings()
		return 200, p, e
	case "track":
		return o.track(c.activity)
	case "history":
		return o.recent(k.Action)
	case "clear", "forget":
		if !validHistory(k.Action) {
			return 422, nil, nil
		}
		if c.op == "forget" {
			id, e := strconv.ParseInt(k.ID, 10, 64)
			if e != nil || id < 1 {
				return 422, nil, nil
			}
			return 204, nil, o.exec("DELETE FROM engagement.history WHERE actor=$1 AND action=$2 AND id=$3", o.actor, k.Action, id)
		}
		return 204, nil, o.exec("DELETE FROM engagement.history WHERE actor=$1 AND action=$2", o.actor, k.Action)
	case "recommendations":
		p, e := o.settings()
		if e != nil {
			return 0, nil, e
		}
		if !p.Recommendations {
			return 200, []string{}, nil
		}
		return o.read(recommendSQL, o.actor)
	case "recap", "card":
		year, e := strconv.Atoi(chi.URLParam(r, "year"))
		zone, err := time.LoadLocation("Africa/Lagos")
		if err != nil {
			return 0, nil, err
		}
		if e != nil || year < 2026 || year > time.Now().In(zone).Year() {
			return 422, nil, nil
		}
		if c.op == "recap" {
			return o.read(recapSQL, o.actor, year)
		}
		var raw json.RawMessage
		if e = o.row(recapSQL, o.actor, year).Scan(&raw); e != nil {
			return 0, nil, e
		}
		data, e := recapCard(raw)
		// Guard renders the image after commit so PNG compression never holds the account lock.
		return 200, http.HandlerFunc(data.render), e
	}
	return 404, nil, nil
}

type service struct {
	db    *pgxpool.Pool
	flags modules.Set
	store Artwork
}

func (s service) share(w http.ResponseWriter, r *http.Request) {
	kind, id := chi.URLParam(r, "type"), chi.URLParam(r, "id")
	paths := map[string]string{"artist": "/artists/", "song": "/songs/", "institution": "/campuses/"}
	if !uuid.MatchString(id) || paths[kind] == "" || !s.visible(kind) {
		httpapi.Error(w, r, 404)
		return
	}
	var name, detail, art string
	err := s.db.QueryRow(r.Context(), `SELECT t.name,
 CASE WHEN t.kind='song' THEN t.artist_name WHEN t.show_campus AND t.kind='artist' THEN coalesce(i.name,'') ELSE '' END,
 coalesce(CASE WHEN t.kind='song' THEN s.artwork::text WHEN t.kind='artist' THEN m.id::text END,'')
 FROM engagement.target t LEFT JOIN membership.institution i ON i.id=t.institution
 LEFT JOIN music.catalogue s ON s.id::text=t.target AND t.kind='song'
 LEFT JOIN profiles.media m ON m.account_id=t.owner AND m.kind='artist' AND m.state='active'
 WHERE t.kind=$1 AND t.target=$2 AND t.shareable`, kind, id).Scan(&name, &detail, &art)
	if err != nil {
		readError(w, r, err)
		return
	}
	if strings.HasSuffix(r.URL.Path, "/card") {
		c := card{label: strings.ToUpper(kind), title: name, detail: detail, footer: paths[kind] + id}
		if kind == "artist" && s.flags[modules.Media] || kind == "song" && s.flags[modules.Artwork] {
			c.art = s.art(r.Context(), kind, art)
		}
		c.render(w, r)
		return
	}
	httpapi.JSON(w, r, 200, object{"name": name, "path": paths[kind] + id})
}
func (s service) visible(kind string) bool {
	return s.flags[subjectFlag(kind)]
}
func readError(w http.ResponseWriter, r *http.Request, err error) {
	if errors.Is(err, pgx.ErrNoRows) {
		httpapi.Error(w, r, 404)
		return
	}
	httpapi.Error(w, r, 503)
}

func (s service) counts(w http.ResponseWriter, r *http.Request) {
	kind, id := chi.URLParam(r, "type"), chi.URLParam(r, "id")
	if !uuid.MatchString(id) || !s.visible(kind) || kind != "artist" && kind != "song" {
		httpapi.Error(w, r, 404)
		return
	}
	var likes, follows int64
	var show bool
	// Derive counts from current relationships. No cached increment can drift
	// after a retry. Exclude blocked pairs without exposing either identity.
	err := s.db.QueryRow(r.Context(), `SELECT coalesce((p.settings->>'follower_count')::boolean,true),
 count(*) FILTER(WHERE r.action='like'),count(*) FILTER(WHERE r.action='follow')
 FROM engagement.target t LEFT JOIN profiles.privacy p ON p.artist_id=t.artist
 LEFT JOIN engagement.relationship r ON r.target=t.target AND r.kind=t.kind
 AND NOT EXISTS(SELECT FROM engagement.exclusion x WHERE x.actor=r.actor AND x.blocked
 AND (x.artist=t.artist::text OR t.kind='song' AND EXISTS(SELECT FROM music.catalogue s JOIN music.credit c ON (s.id,s.num)=(c.song,c.num)
 WHERE s.id::text=t.target AND c.artist::text=x.artist AND c.accepted)))
 AND NOT EXISTS(SELECT FROM profiles.owner o WHERE o.account_id=r.actor AND o.suspended)
 AND NOT EXISTS(SELECT FROM identity.deletion d WHERE d.account_id=r.actor)
 WHERE t.kind=$1 AND t.target=$2 GROUP BY p.settings`, kind, id).Scan(&show, &likes, &follows)
	if err != nil {
		readError(w, r, err)
		return
	}
	out := object{}
	if show && kind == "artist" && s.flags[modules.ArtistFollows] {
		out["followers"] = follows
	}
	if kind == "artist" && s.flags[modules.ArtistLikes] || kind == "song" && s.flags[modules.SongLikes] {
		out["likes"] = likes
	}
	httpapi.JSON(w, r, 200, out)
}

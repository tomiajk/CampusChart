package engagement

import (
	"context"
	"encoding/json"
	"strings"
	"unicode/utf8"

	"campuscharts/api/internal/modules"
	"github.com/jackc/pgx/v5/pgxpool"
)

type preferences struct {
	Searches        bool `json:"search_history"`
	Views           bool `json:"recent_views"`
	Opens           bool `json:"recent_opens"`
	Recommendations bool `json:"recommendations"`
	Releases        bool `json:"release_alerts"`
	Achievements    bool `json:"achievement_alerts"`
	Charts          bool `json:"institution_chart_alerts"`
}

func (o operation) settings() (preferences, error) {
	// Decode over defaults so accounts created before a new switch receive
	// the same defaults as new accounts. An explicit false always wins.
	p := preferences{Searches: true, Views: true, Opens: true, Recommendations: true, Releases: true, Achievements: true, Charts: true}
	var data []byte
	err := o.row("SELECT coalesce((SELECT settings FROM engagement.preference WHERE actor=$1),'{}'::jsonb)", o.actor).Scan(&data)
	if err == nil {
		err = json.Unmarshal(data, &p)
	}
	return p, err
}

type activity struct {
	Surface string `json:"surface"`
	key
	Link  string `json:"link_id"`
	Query string `json:"query"`
}

func (o operation) track(in activity) (int, any, error) {
	switch in.Surface {
	case "":
		in.Surface = "unknown"
	case "unknown", "search", "explore", "profile", "charts", "institution", "following", "editorial":
		if in.Action != "view" {
			return 422, nil, nil
		}
	default:
		return 422, nil, nil
	}
	p, err := o.settings()
	if err != nil {
		return 0, nil, err
	}
	var provider string
	keep := false
	if in.Action == "search" {
		if !o.flags[modules.History] && !o.flags[modules.SearchHistory] {
			return 404, nil, nil
		}
		query := strings.TrimSpace(in.Query)
		if query == "" || utf8.RuneCountInString(query) > 100 || strings.ContainsRune(query, 0) {
			return 422, nil, nil
		}
		if !p.Searches {
			return 204, nil, nil
		}
		in.Kind = "search"
		in.ID = query
		keep = true
	} else {
		if !o.flags[subjectFlag(in.Kind)] {
			return 404, nil, nil
		}
		if !in.key.validID() {
			return 422, nil, nil
		}
		switch in.Action {
		case "view":
			if !o.flags[modules.Views] || in.Kind != "artist" && in.Kind != "song" && in.Kind != "institution" {
				return 404, nil, nil
			}
			keep = p.Views
		case "share":
			if !o.flags[modules.Shares] || in.Kind == "genre" {
				return 404, nil, nil
			}
		case "outbound":
			if !o.flags[modules.Outbound] || !o.flags[modules.SongLinks] || !o.flags[modules.Music] || in.Kind != "song" || !uuid.MatchString(in.Link) {
				return 404, nil, nil
			}
			// The destination is resolved from M06. Never trust a submitted URL or
			// provider name and never require this request before opening a link.
			if err = o.row("SELECT provider FROM integrations.public_link WHERE song=$1 AND id=$2", in.ID, in.Link).Scan(&provider); err != nil {
				return 0, nil, err
			}
			if !o.flags["integrations."+provider] {
				return 404, nil, nil
			}
			keep = p.Opens
		default:
			return 422, nil, nil
		}
		t, e := o.lookup(in.key)
		if e != nil {
			return 0, nil, e
		}
		if in.Action == "share" && !t.shareable {
			return 403, nil, nil
		}
		blocked, e := o.blocked(t)
		if e != nil {
			return 0, nil, e
		}
		if blocked {
			return 403, nil, nil
		}
		if !t.own && !o.automated {
			// First surface wins. The provider comes from the verified link.
			// A later throttle failure rolls both daily projections back together.
			if o.flags[modules.Collect] && in.Kind != "institution" {
				if !o.flags[modules.Referrals] {
					in.Surface = "unknown"
				}
				if err = o.exec(`INSERT INTO analytics.daily(actor,action,kind,target,provider,surface)
 VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`, o.actor, in.Action, in.Kind, in.ID, provider, in.Surface); err != nil {
					return 0, nil, err
				}
			}
			if err = o.exec(`INSERT INTO engagement.daily(actor,action,kind,target) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`, o.actor, in.Action, in.Kind, in.ID); err != nil {
				return 0, nil, err
			}
		}
	}
	// Guard rolls back the whole command on 429, including a provisional daily
	// row. The public destination is a separate, independently usable URL.
	if ok, e := o.throttle(in.Action); e != nil || !ok {
		return 429, nil, e
	}
	if keep && (o.flags[modules.History] || in.Action == "search" && o.flags[modules.SearchHistory]) && !o.automated {
		err = o.exec(`INSERT INTO engagement.history(actor,action,kind,target,provider)
 VALUES($1,$2,$3,$4,nullif($5,''))`, o.actor, in.Action, in.Kind, in.ID, provider)
	}
	return 204, nil, err
}

func validHistory(action string) bool {
	return action == "search" || action == "view" || action == "outbound"
}

func (o operation) recent(action string) (int, any, error) {
	if !validHistory(action) {
		return 422, nil, nil
	}
	limit := 50
	if action == "search" {
		p, err := o.settings()
		if err != nil {
			return 0, nil, err
		}
		if !p.Searches {
			return 200, []string{}, nil
		}
		limit = 5
	}
	return o.read(`SELECT coalesce(jsonb_agg(t),'[]') FROM (
 SELECT h.id::text,h.kind AS type,h.target,h.provider,h.occurred_at,v.name FROM engagement.history h
 LEFT JOIN engagement.target v ON v.kind=h.kind AND v.target=h.target
 WHERE actor=$1 AND action=$2 AND occurred_at>now()-interval '2160 hours' ORDER BY h.id DESC LIMIT $3)t`, o.actor, action, limit)
}

// Cleanup is safe to replay. Readers enforce retention independently so
// delayed worker runs never make expired personal history visible again.
func Cleanup(ctx context.Context, db *pgxpool.Pool) error {
	_, err := db.Exec(ctx, `DELETE FROM engagement.history WHERE id IN (
 SELECT id FROM engagement.history WHERE occurred_at<=now()-interval '2160 hours'
 ORDER BY occurred_at LIMIT 5000 FOR UPDATE SKIP LOCKED)`)
	return err
}

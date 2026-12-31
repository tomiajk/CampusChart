package engagement

import (
	"encoding/base64"
	"encoding/json"
	"net/url"
	"strings"
	"unicode/utf8"
)

type object = map[string]any

type item struct {
	key
	Name      *string `json:"name"`
	Artist    *string `json:"artist"`
	Genre     *string `json:"genre"`
	Available bool    `json:"available"`
	Added     string  `json:"added_at"`
}

// A keyset cursor contains only public sort data and the stable unique key.
// It is never trusted for authorization. Every page binds the M01 actor again.
type cursor struct {
	Sort  string
	Value string
	Key   key
}

func (c cursor) encode() string {
	b, _ := json.Marshal(c)
	return base64.RawURLEncoding.EncodeToString(b)
}
func page(q url.Values) (cursor, bool) {
	var c cursor
	raw := q.Get("cursor")
	if raw == "" {
		return c, true
	}
	if len(raw) > 4096 {
		return c, false
	}
	b, err := base64.RawURLEncoding.DecodeString(raw)
	if err != nil || json.Unmarshal(b, &c) != nil {
		return c, false
	}
	return c, c.Sort == q.Get("sort") && c.Key.validID() && c.Key.rule().flag != "" && !strings.ContainsRune(c.Value, 0)
}

func (o operation) library(q url.Values) (int, any, error) {
	c, ok := page(q)
	if !ok || utf8.RuneCountInString(q.Get("q")) > 150 {
		return 400, nil, nil
	}
	switch q.Get("sort") {
	case "", "date", "name", "artist", "genre":
	default:
		return 400, nil, nil
	}
	switch q.Get("availability") {
	case "", "available", "unavailable":
	default:
		return 400, nil, nil
	}
	// Keep unavailable entries removable. LEFT JOIN hides private or archived
	// metadata and the filter respects the artist's campus visibility setting.
	rows, err := o.tx.Query(o.ctx, `WITH items AS (
 SELECT r.action,r.kind,r.target,t.name,t.artist_name,t.genre,t.target IS NOT NULL available,
 to_char(r.added_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') added,
 CASE $2::text WHEN 'name' THEN lower(coalesce(t.name,''))
 WHEN 'artist' THEN lower(coalesce(t.artist_name,''))
 WHEN 'genre' THEN lower(coalesce(t.genre,''))
 ELSE to_char(999999999999999999-floor(extract(epoch FROM r.added_at)*1000000),'FM000000000000000000') END sort_key
 FROM engagement.relationship r LEFT JOIN engagement.target t ON t.kind=r.kind AND t.target=r.target
 WHERE actor=$1 AND ($3='' OR action=$3) AND ($4='' OR r.kind=$4)
 AND ($5='' OR strpos(lower(concat_ws(' ',t.name,t.artist_name,t.genre)),lower($5))>0)
 AND ($6='' OR t.institution::text=$6 AND t.show_campus)
 AND ($7='' OR t.artist::text=$7) AND ($8='' OR lower(t.genre)=lower($8))
 AND ($9='' OR (t.target IS NOT NULL)=($9='available')))
 SELECT action,kind,target,name,artist_name,genre,available,added,sort_key FROM items
 WHERE (sort_key,action,kind,target)>($10,$11,$12,$13)
 ORDER BY sort_key,action,kind,target LIMIT 51`, o.actor, q.Get("sort"), q.Get("action"), q.Get("type"), q.Get("q"), q.Get("institution"), q.Get("artist"), q.Get("genre"), q.Get("availability"), c.Value, c.Key.Action, c.Key.Kind, c.Key.ID)
	if err != nil {
		return 0, nil, err
	}
	defer rows.Close()
	items := []item{}
	next := ""
	for rows.Next() {
		if len(items) == 50 {
			next = c.encode()
			break
		}
		var i item
		if err = rows.Scan(&i.Action, &i.Kind, &i.ID, &i.Name, &i.Artist, &i.Genre, &i.Available, &i.Added, &c.Value); err != nil {
			return 0, nil, err
		}
		items = append(items, i)
		c.Key = i.key
		c.Sort = q.Get("sort")
	}
	return 200, object{"items": items, "next_cursor": next}, rows.Err()
}

func (o operation) read(query string, args ...any) (int, any, error) {
	var b json.RawMessage
	err := o.row(query, args...).Scan(&b)
	return 200, b, err
}

// Recaps are recomputed from first positives. Stable tie breakers make two
// clients agree, even when two targets have identical activity totals.
const recapSQL = `WITH firsts AS (SELECT * FROM engagement.annual WHERE actor=$1 AND year=$2),
 visible AS (SELECT f.*,t.name,t.artist_name,t.show_campus FROM firsts f
 JOIN engagement.target t USING(kind,target))
 SELECT jsonb_build_object('year',$2::integer,
  'fan_name',(SELECT username FROM profiles.owner WHERE account_id=$1),
 'campus',(SELECT i.name FROM profiles.owner o JOIN membership.institution i ON i.id=o.affiliation WHERE o.account_id=$1),
 'genres',coalesce((SELECT jsonb_object_agg(genre,n) FROM (SELECT genre,count(*) n FROM firsts WHERE genre IS NOT NULL GROUP BY genre)g),'{}'),
 'awards',(SELECT count(*) FROM badges.award WHERE subject='fan' AND subject_id=$1 AND revoked_at IS NULL AND extract(year FROM earned_at AT TIME ZONE 'Africa/Lagos')=$2),
 'saves',count(*) FILTER(WHERE action='save'),
 'likes',count(*) FILTER(WHERE action='like'),
 'favourites',count(*) FILTER(WHERE action='favourite'),
 'follows',count(*) FILTER(WHERE action='follow'),
 'artists_supported',count(DISTINCT artist),
 'institutions_explored',(SELECT count(DISTINCT institution) FROM visible WHERE show_campus),
 'genres_explored',count(DISTINCT genre),
 'top_genre',(SELECT genre FROM firsts WHERE genre IS NOT NULL GROUP BY genre ORDER BY count(*) DESC,genre LIMIT 1),
 'top_artist',(SELECT artist_name FROM visible WHERE artist_name IS NOT NULL GROUP BY artist,artist_name ORDER BY count(*) DESC,artist LIMIT 1),
 'top_song',(SELECT name FROM visible WHERE kind='song' GROUP BY target,name ORDER BY count(*) DESC,target LIMIT 1),
 'top_institution',(SELECT i.name FROM visible v JOIN membership.institution i ON i.id=v.institution WHERE v.show_campus GROUP BY i.id,i.name ORDER BY count(*) DESC,i.id LIMIT 1))
 FROM firsts`

// A private feed of recent releases from followed subjects. This is deliberately
// independent of charts. M11 can expand discovery without changing fan state.
const recommendSQL = `SELECT coalesce(jsonb_agg(id ORDER BY published_at DESC,id),'[]') FROM (
 SELECT s.id,s.published_at FROM music.catalogue s
 WHERE s.metadata->>'explicit'='false' AND EXISTS(SELECT FROM engagement.relationship r WHERE r.actor=$1 AND r.action='follow'
 AND (r.kind='artist' AND r.target=s.artist::text OR r.kind='genre' AND r.target=s.metadata->'genres'->>0
 OR r.kind='institution' AND EXISTS(SELECT FROM music.campus c WHERE c.song=s.id AND r.target=c.institution_id::text)))
 AND NOT EXISTS(SELECT FROM engagement.exclusion x JOIN music.credit c ON c.artist::text=x.artist
 WHERE x.actor=$1 AND c.song=s.id AND c.num=s.num AND c.accepted)
 ORDER BY s.published_at DESC,s.id LIMIT 50)t`

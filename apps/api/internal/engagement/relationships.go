// Package engagement owns private fan activity. Relationships describe the
// current library. Events, recap projections and daily activity answer
// different questions and must not be substituted for one another.
package engagement

import (
	"context"
	"errors"
	"regexp"
	"strconv"

	"campuscharts/api/internal/modules"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

type key struct {
	Action string `json:"action"`
	Kind   string `json:"type"`
	ID     string `json:"id"`
}

type rule struct {
	flag  string
	limit int
}

// Zero denotes an uncapped collection. Rate limits are still enforced.
func (k key) rule() rule {
	switch k.Kind + "/" + k.Action {
	case "artist/follow":
		return rule{modules.ArtistFollows, 5000}
	case "institution/follow":
		return rule{modules.InstitutionFollows, 50}
	case "genre/follow":
		return rule{modules.GenreFollows, 30}
	case "artist/favourite":
		return rule{modules.Favourites, 1000}
	case "artist/like":
		return rule{flag: modules.ArtistLikes}
	case "song/like":
		return rule{flag: modules.SongLikes}
	case "song/save":
		return rule{modules.Saves, 10000}
	case "artist/block":
		return rule{flag: modules.Blocks}
	case "artist/mute":
		return rule{flag: modules.Mutes}
	}
	return rule{}
}

var uuid = regexp.MustCompile("^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$")

func (k key) validID() bool {
	if k.Kind == "genre" {
		n, e := strconv.ParseInt(k.ID, 10, 32)
		return e == nil && n > 0 && strconv.FormatInt(n, 10) == k.ID
	}
	return uuid.MatchString(k.ID)
}

func subjectFlag(kind string) string {
	switch kind {
	case "artist":
		return modules.Artist
	case "song", "genre":
		return modules.Music
	case "institution":
		return modules.Directory
	}
	return ""
}

type operation struct {
	ctx       context.Context
	tx        pgx.Tx
	actor     string
	flags     modules.Set
	automated bool
}

func (o operation) row(q string, args ...any) pgx.Row { return o.tx.QueryRow(o.ctx, q, args...) }
func (o operation) exec(q string, args ...any) error {
	_, err := o.tx.Exec(o.ctx, q, args...)
	return err
}

type subject struct {
	artist, owner, campus, genre, song string
	own, shareable                     bool
}

func (o operation) lookup(k key) (subject, error) {
	var t subject
	if k.Kind == "song" {
		t.song = k.ID
	}
	err := o.row(`SELECT coalesce(artist::text,''),coalesce(owner::text,''),coalesce(institution::text,''),coalesce(genre,''),shareable,
 coalesce(owner=$3,false) OR (kind='song' AND EXISTS(
 SELECT FROM music.catalogue s JOIN music.credit c ON (c.song,c.num)=(s.id,s.num)
 JOIN profiles.artist a ON a.id=c.artist WHERE s.id::text=$2 AND c.accepted AND a.account_id=$3))
 FROM engagement.target WHERE kind=$1 AND target=$2`, k.Kind, k.ID, o.actor).Scan(&t.artist, &t.owner, &t.campus, &t.genre, &t.shareable, &t.own)
	return t, err
}

// M01 serializes commands for one account. Pair locks additionally serialize
// a follow racing a block from the other account, regardless of direction.
func (o operation) blocked(t subject) (bool, error) {
	if t.owner == "" {
		return false, nil
	}
	if err := o.exec(`SELECT pg_advisory_xact_lock(hashtextextended(least($1::text,$2::text)||greatest($1::text,$2::text),7))`, o.actor, t.owner); err != nil {
		return false, err
	}
	var b bool
	// A collaboration must not provide a path around an artist block.
	err := o.row(`SELECT EXISTS(SELECT FROM engagement.exclusion x WHERE x.actor=$1 AND x.blocked
 AND (x.artist=$2 OR EXISTS(SELECT FROM music.catalogue s JOIN music.credit c ON (s.id,s.num)=(c.song,c.num)
 WHERE s.id::text=$3 AND c.artist::text=x.artist AND c.accepted)))`, o.actor, t.artist, t.song).Scan(&b)
	return b, err
}

func (o operation) throttle(action string) (bool, error) {
	var allowed bool
	err := o.row(`WITH charge AS (
 INSERT INTO engagement.throttle AS t(actor,action,bucket,attempts) VALUES($1,$2,date_trunc('minute',clock_timestamp()),1)
 ON CONFLICT(actor,action) DO UPDATE SET bucket=excluded.bucket,
 attempts=CASE WHEN t.bucket=excluded.bucket THEN t.attempts+1 ELSE 1 END RETURNING attempts)
 SELECT attempts<=per_minute FROM charge,engagement.policy WHERE action=$2`, o.actor, action).Scan(&allowed)
	return allowed, err
}

// PUT and DELETE express desired state. Check for a no-op before consuming
// quota, even if the target has since become unavailable.
func (o operation) change(k key, add bool) (int, error) {
	r := k.rule()
	if !o.flags[r.flag] || !k.validID() || add && !o.flags[subjectFlag(k.Kind)] {
		return 404, nil
	}
	var present bool
	if err := o.row("SELECT EXISTS(SELECT FROM engagement.relationship WHERE actor=$1 AND action=$2 AND kind=$3 AND target=$4)", o.actor, k.Action, k.Kind, k.ID).Scan(&present); err != nil {
		return 0, err
	}
	if present == add {
		return 204, nil
	}
	var t subject
	var err error
	if add {
		t, err = o.lookup(k)
		if err != nil {
			return 0, err
		}
		if t.own && k.Action != "save" {
			return 403, nil
		}
		blocked, err := o.blocked(t)
		if err != nil {
			return 0, err
		}
		// Reversing a follow writes an event for the other account. Its FK
		// needs a key-share lock. Never wait for a second M01 account lock while
		// holding the pair lock, since the peer might be waiting for that pair.
		if k.Action == "block" {
			var owner string
			if e := o.row("SELECT id::text FROM identity.account WHERE id=$1 FOR KEY SHARE NOWAIT", t.owner).Scan(&owner); e != nil {
				var pe *pgconn.PgError
				if errors.As(e, &pe) && pe.Code == "55P03" {
					return 409, nil
				}
				return 0, e
			}
		}
		if blocked && k.Action != "block" && k.Action != "mute" {
			return 403, nil
		}
		if r.limit > 0 {
			var full bool
			if err = o.row("SELECT count(*)>=$4 FROM engagement.relationship WHERE actor=$1 AND action=$2 AND kind=$3", o.actor, k.Action, k.Kind, r.limit).Scan(&full); err != nil {
				return 0, err
			}
			if full {
				return 409, nil
			}
		}
	}
	if ok, e := o.throttle(k.Action); e != nil || !ok {
		return 429, e
	}
	if !add {
		return 204, o.remove(k)
	}
	if err = o.exec("INSERT INTO engagement.relationship(actor,action,kind,target) VALUES($1,$2,$3,$4)", o.actor, k.Action, k.Kind, k.ID); err != nil {
		return 0, err
	}
	// SET LOCAL lasts only for this transaction. A pooled connection must
	// never carry analytics consent into another request.
	if o.flags[modules.Collect] && o.flags[modules.Audience] {
		if err = o.exec("SET LOCAL analytics.capture = 'on'"); err != nil {
			return 0, err
		}
	}
	candidate := !t.own && !o.automated && (k.Action == "like" || k.Action == "save" || k.Action == "follow" && k.Kind == "artist")
	if err = o.exec(`INSERT INTO engagement.event(actor,action,kind,target,active,artist,institution,genre,eligible,fan_eligible)
 VALUES($1,$2,$3,$4,true,nullif($5,'')::uuid,nullif($6,'')::uuid,nullif($7,''),$8,$9)`, o.actor, k.Action, k.Kind, k.ID, t.artist, t.campus, t.genre, candidate, candidate || k.Action == "favourite" && !t.own && !o.automated); err != nil {
		return 0, err
	}
	if k.Action == "block" {
		// Remove follows in both directions, preserving private likes. Never
		// synthesize a follow when the block is lifted.
		if err = o.remove(key{"follow", "artist", k.ID}); err != nil {
			return 0, err
		}
		var mine string
		err = o.row("SELECT coalesce((SELECT id::text FROM profiles.artist WHERE account_id=$1),'')", o.actor).Scan(&mine)
		if err != nil {
			return 0, err
		}
		if mine != "" {
			other := o
			other.actor = t.owner
			return 204, other.remove(key{"follow", "artist", mine})
		}
	}
	return 204, nil
}

func (o operation) remove(k key) error {
	// RETURNING guarantees an undo event only when a row was actually deleted.
	return o.exec(`WITH gone AS (DELETE FROM engagement.relationship WHERE actor=$1 AND action=$2 AND kind=$3 AND target=$4 RETURNING *)
 INSERT INTO engagement.event(actor,action,kind,target,active,eligible)
 SELECT actor,action,kind,target,false,false FROM gone`, o.actor, k.Action, k.Kind, k.ID)
}

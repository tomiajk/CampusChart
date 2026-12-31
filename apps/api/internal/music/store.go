package music

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"campuscharts/api/internal/identity"
	"github.com/jackc/pgx/v5"
)

type action struct {
	ctx    context.Context
	tx     pgx.Tx
	user   identity.Owner
	artist string
}

func (a action) row(q string, args ...any) pgx.Row { return a.tx.QueryRow(a.ctx, q, args...) }
func (a action) exec(q string, args ...any) error  { _, err := a.tx.Exec(a.ctx, q, args...); return err }

type result = map[string]any

type song struct {
	id, artist, state, submission string
	head, version                 int
	published                     int
	archived                      bool
	data                          metadata
}

// All writes lock the song before touching a submission. The scheduler follows
// this order too. A reviewer always decides on the exact submitted revision.
func (a action) lock(id string) (song, error) {
	s := song{id: id}
	err := a.row(`SELECT artist::text,head,version,coalesce(published,0),archived FROM music.song WHERE id=$1 FOR UPDATE`, id).Scan(&s.artist, &s.head, &s.version, &s.published, &s.archived)
	if err != nil {
		return s, err
	}
	err = a.row(`SELECT r.metadata,coalesce(p.state,'draft'),coalesce(p.id::text,'')
 FROM music.revision r LEFT JOIN music.submission p ON (r.song,r.num)=(p.song,p.num)
 WHERE r.song=$1 AND r.num=$2 ORDER BY p.submitted_at DESC LIMIT 1`, id, s.head).Scan(&s.data, &s.state, &s.submission)
	return s, err
}
func (s song) pending() bool {
	return s.state == "submitted" || s.state == "in_review" || s.state == "scheduled"
}

// The event is part of the transition. A rollback removes both, and the
// unique (song,version) key gives downstream consumers a stable replay key.
func (a action) finish(s song, kind string) (int, any, error) {
	err := a.row(`WITH changed AS (UPDATE music.song SET version=version+1,warned_at=NULL,updated_at=clock_timestamp(),head=$2,published=nullif($3,0),archived=$4
 WHERE id=$1 RETURNING id,version)
 INSERT INTO music.event(song,version,actor,kind) SELECT id,version,nullif($5,'')::uuid,$6 FROM changed RETURNING version`, s.id, s.head, s.published, s.archived, a.user.ID, kind).Scan(&s.version)
	return 200, result{"id": s.id, "version": s.version, "submission_id": s.submission, "state": s.state}, err
}

func (a action) save(s song, m metadata) error {
	if !m.valid(s.artist, false) || m.Related == s.id || s.published != 0 && recording(m.Type) != recording(s.data.Type) {
		return invalid
	}
	var ok bool
	err := a.row(`SELECT
 (SELECT count(*) FROM music.term WHERE id=ANY($1::int[]) AND kind='genre' AND NOT retired)=$2 AND
 (SELECT count(*) FROM music.term WHERE id=ANY($3::int[]) AND kind='language' AND NOT retired)=$4 AND
 ($5='' OR EXISTS(SELECT FROM music.artwork WHERE id=nullif($5,'')::uuid AND artist=$6 AND ready FOR SHARE)) AND
 ($7='' OR EXISTS(SELECT FROM music.catalogue WHERE id=nullif($7,'')::uuid))`, m.Genres, len(m.Genres), m.Languages, len(m.Languages), m.Art, s.artist, m.Related).Scan(&ok)
	if err != nil {
		return err
	}
	if !ok {
		return invalid
	}
	if err = a.exec(`INSERT INTO music.revision(song,num,metadata,artwork) VALUES($1,$2,$3,nullif($4,'')::uuid)`, s.id, s.head, m, m.Art); err != nil {
		return err
	}
	// Invitations belong to this snapshot. A renamed or materially altered
	// recording must never inherit another artist's previous consent.
	for i, c := range append([]credit{{Role: "primary", Artist: s.artist}}, m.Credits...) {
		if c.Artist != "" {
			if err = a.row("SELECT EXISTS(SELECT FROM music.artist WHERE id=$1)", c.Artist).Scan(&ok); err != nil {
				return err
			}
			if !ok {
				return invalid
			}
		}
		if err = a.exec(`INSERT INTO music.credit(song,num,position,role,artist,name,accepted)
 VALUES($1,$2,$3,$4,nullif($5,'')::uuid,nullif($6,''),CASE WHEN $3=0 OR $5='' THEN true END)`, s.id, s.head, i, c.Role, c.Artist, c.Name); err != nil {
			return err
		}
	}
	return nil
}

var invalid = errors.New("invalid music metadata")

type command struct {
	Version  int        `json:"version"`
	Request  string     `json:"request_id"`
	Data     *metadata  `json:"metadata"`
	Rights   string     `json:"declaration"`
	Decision string     `json:"decision"`
	Reason   string     `json:"reason"`
	Publish  *time.Time `json:"publish_at"`
	Accept   *bool      `json:"accept"`
}

func (a action) create(c command) (int, any, error) {
	if !uuid.MatchString(c.Request) {
		return 422, nil, nil
	}
	var s song
	err := a.row("SELECT id::text,version FROM music.song WHERE artist=$1 AND request_id=$2", a.artist, c.Request).Scan(&s.id, &s.version)
	if err == nil {
		return 200, result{"id": s.id, "version": s.version}, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return 0, nil, err
	}
	if err = a.draftLimit(); err != nil {
		return 0, nil, err
	}
	s.artist = a.artist
	s.head = 1
	if err = a.row("INSERT INTO music.song(artist,request_id) VALUES($1,$2) RETURNING id::text", s.artist, c.Request).Scan(&s.id); err != nil {
		return 0, nil, err
	}
	if c.Data == nil {
		c.Data = &metadata{}
	}
	if err = a.save(s, *c.Data); err != nil {
		return 0, nil, err
	}
	return 201, result{"id": s.id, "version": 1}, nil
}

var limited = errors.New("artist quota reached")

func (a action) draftLimit() error {
	var full bool
	err := a.row(`SELECT count(*)>=coalesce((SELECT drafts FROM music.quota WHERE artist=$1),50) FROM music.song s WHERE artist=$1 AND head IS DISTINCT FROM published
 AND NOT EXISTS(SELECT FROM music.submission WHERE song=s.id AND state IN ('submitted','in_review','scheduled'))`, a.artist).Scan(&full)
	if err == nil && full {
		return limited
	}
	return err
}

// PostgreSQL builds private read models without leaking declaration data into
// the separate public query. Only trusted SQL constants reach this helper.
func (a action) read(q string, args ...any) (int, any, error) {
	var b json.RawMessage
	err := a.row(q, args...).Scan(&b)
	return 200, b, err
}

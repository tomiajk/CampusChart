package music

import (
	"context"
	"time"

	"campuscharts/api/internal/platform/database"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func (a action) change(op, id string, c command, scheduling bool) (int, any, error) {
	var sub string
	switch op {
	case "withdraw", "decide", "start", "cancel":
		sub = id
		if err := a.row("SELECT song::text FROM music.submission WHERE id=$1", sub).Scan(&id); err != nil {
			return 0, nil, err
		}
	}
	s, err := a.lock(id)
	if err != nil {
		return 0, nil, err
	}
	staff := op == "decide" || op == "start"
	if !staff && op != "respond" && s.artist != a.artist {
		return 404, nil, nil
	}
	if op == "respond" {
		// Check membership of the invitation before exposing a version conflict.
		var invited bool
		if err = a.row("SELECT EXISTS(SELECT FROM music.credit WHERE song=$1 AND num=$2 AND artist=$3 AND position>0)", id, s.head, a.artist).Scan(&invited); err != nil {
			return 0, nil, err
		}
		if !invited {
			return 404, nil, nil
		}
	}
	if s.version != c.Version || sub != "" && s.submission != sub {
		return 409, nil, nil
	}
	if staff {
		var involved bool
		if err = a.row(`SELECT EXISTS(SELECT FROM music.credit c JOIN profiles.artist a ON a.id=c.artist WHERE song=$1 AND num=$2 AND account_id=$3)`, id, s.head, a.user.ID).Scan(&involved); err != nil {
			return 0, nil, err
		}
		if involved {
			return 403, nil, nil
		}
	}
	switch op {
	case "edit":
		if s.pending() {
			return 409, nil, nil
		}
		if c.Data == nil {
			return 422, nil, nil
		}
		if s.published == s.head {
			if err = a.draftLimit(); err != nil {
				return 0, nil, err
			}
		}
		s.head++
		if err = a.save(s, *c.Data); err != nil {
			return 0, nil, err
		}
		s.state = "draft"
		s.submission = ""
		return a.finish(s, "RevisionSaved")
	case "delete":
		if s.pending() || s.published != 0 {
			return 409, nil, nil
		}
		tag, e := a.tx.Exec(a.ctx, "DELETE FROM music.song WHERE id=$1 AND NOT EXISTS(SELECT FROM music.submission WHERE song=$1)", id)
		if e == nil && tag.RowsAffected() == 0 {
			return 409, nil, nil
		}
		return 204, nil, e
	case "respond":
		if c.Accept == nil {
			return 422, nil, nil
		}
		tag, e := a.tx.Exec(a.ctx, `UPDATE music.credit SET accepted=$4 WHERE song=$1 AND num=$2 AND artist=$3 AND accepted IS NULL AND expires>now()`, id, s.head, a.artist, *c.Accept)
		if e == nil && tag.RowsAffected() == 0 {
			return 409, nil, nil
		}
		return a.finish(s, "CreditAnswered")
	case "submit":
		return a.submit(s, c)
	case "archive", "restore":
		if s.published == 0 || s.archived == (op == "archive") || s.pending() {
			return 409, nil, nil
		}
		s.archived = op == "archive"
		if s.archived {
			return a.finish(s, "ReleaseArchived")
		}
		if ok, e := a.eligible(s.id, s.published); !ok || e != nil {
			return 409, nil, e
		}
		return a.finish(s, "ReleaseRestored")
	case "cancel":
		if s.state != "scheduled" {
			return 409, nil, nil
		}
		return a.transition(s, "cancelled", "ScheduleCancelled", nil)
	}
	if s.state != "submitted" && s.state != "in_review" {
		return 409, nil, nil
	}
	switch op {
	case "withdraw":
		return a.transition(s, "withdrawn", "ReleaseWithdrawn", nil)
	case "start":
		if s.state != "submitted" {
			return 409, nil, nil
		}
		return a.transition(s, "in_review", "ReviewStarted", nil)
	case "decide":
		return a.decide(s, c, scheduling)
	}
	return 404, nil, nil
}

// A submission freezes this head until withdrawal or a staff decision.
func (a action) submit(s song, c command) (int, any, error) {
	id := s.id
	var err error

	if s.pending() || s.head == s.published {
		return 409, nil, nil
	}
	if !s.data.valid(s.artist, true) || c.Rights != "v1" {
		return 422, nil, nil
	}
	var ready, full bool
	// M01 serializes commands for the same account. Two concurrent requests
	// cannot both consume the last daily submission slot.
	err = a.row(`SELECT NOT EXISTS(SELECT FROM music.credit WHERE song=$1 AND num=$2 AND accepted IS NOT TRUE),
 count(*) FILTER(WHERE state IN ('submitted','in_review','scheduled'))>=coalesce((SELECT pending FROM music.quota WHERE artist=$3),10) OR
 count(*) FILTER(WHERE submitted_at>=date_trunc('day',now(),'Africa/Lagos'))>=coalesce((SELECT daily FROM music.quota WHERE artist=$3),10)
 FROM music.submission p JOIN music.song s ON s.id=p.song WHERE s.artist=$3`, id, s.head, s.artist).Scan(&ready, &full)
	if err != nil {
		return 0, nil, err
	}
	if !ready {
		return 409, nil, nil
	}
	if full {
		return 429, nil, nil
	}
	if err = a.row("INSERT INTO music.submission(song,num,declaration) VALUES($1,$2,$3) RETURNING id::text", id, s.head, c.Rights).Scan(&s.submission); err != nil {
		return 0, nil, err
	}
	s.state = "submitted"
	return a.finish(s, "ReleaseSubmitted")

}

// Approval is the only path to a schedule. A worker may publish an approved
// submission later but cannot make a review decision on its own.
func (a action) decide(s song, c command, scheduling bool) (int, any, error) {
	id, sub := s.id, s.submission
	var err error

	if !fits(c.Reason, 2000) {
		return 422, nil, nil
	}
	switch c.Decision {
	case "approve":
		if ok, e := a.eligible(id, s.head); !ok || e != nil {
			return 409, nil, e
		}
		if c.Publish != nil {
			if !scheduling {
				return 403, nil, nil
			}
			var valid bool
			if err = a.row(`SELECT $1::timestamptz>now() AND $1<=now()+interval '4320 hours'`, *c.Publish).Scan(&valid); err != nil {
				return 0, nil, err
			}
			if !valid {
				return 422, nil, nil
			}
		}
	case "changes_requested", "rejected":
		if c.Reason == "" || c.Publish != nil {
			return 422, nil, nil
		}
	default:
		return 422, nil, nil
	}
	if err = a.exec("INSERT INTO music.review(submission,reviewer,decision,reason) VALUES($1,$2,$3,$4)", sub, a.user.ID, c.Decision, c.Reason); err != nil {
		return 0, nil, err
	}
	if c.Decision != "approve" {
		return a.transition(s, c.Decision, "ReleaseReviewed", nil)
	}
	if c.Publish != nil {
		return a.transition(s, "scheduled", "ReleaseScheduled", c.Publish)
	}
	return a.publish(s)
}
func (a action) eligible(id string, num int) (bool, error) {
	var ok bool
	err := a.row(`SELECT EXISTS(SELECT FROM music.revision r JOIN music.artwork art ON art.id=r.artwork AND art.ready
 WHERE song=$1 AND num=$2) AND NOT EXISTS(SELECT FROM music.credit c LEFT JOIN music.artist a ON a.id=c.artist
 WHERE song=$1 AND num=$2 AND (accepted IS NOT TRUE OR (c.artist IS NOT NULL AND a.id IS NULL)))`, id, num).Scan(&ok)
	return ok, err
}
func (a action) publish(s song) (int, any, error) {
	s.published = s.head
	s.archived = false
	return a.transition(s, "published", "ReleasePublished", nil)
}
func (a action) transition(s song, state, kind string, at *time.Time) (int, any, error) {
	s.state = state
	if err := a.exec(`UPDATE music.submission SET state=$2,publish_at=coalesce($3,publish_at),
 published_at=CASE WHEN $2='published' THEN clock_timestamp() END WHERE id=$1`, s.submission, state, at); err != nil {
		return 0, nil, err
	}
	return a.finish(s, kind)
}

// PublishDue claims a bounded batch. SKIP LOCKED lets multiple schedulers work
// concurrently. The row lock keeps cancellation and publication mutually exclusive.
func PublishDue(ctx context.Context, db *pgxpool.Pool) error {
	return database.InTx(ctx, db, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT s.id::text FROM music.song s JOIN music.submission p ON p.song=s.id
 JOIN music.artist a ON a.id=s.artist WHERE p.state='scheduled' AND publish_at<=now()
 AND NOT EXISTS(SELECT FROM music.credit c LEFT JOIN music.artist x ON x.id=c.artist WHERE c.song=s.id AND c.num=s.head AND c.artist IS NOT NULL AND x.id IS NULL)
 ORDER BY publish_at LIMIT 50 FOR UPDATE OF s SKIP LOCKED`)
		if err != nil {
			return err
		}
		ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			return err
		}
		a := action{ctx: ctx, tx: tx}
		for _, id := range ids {
			s, err := a.lock(id)
			if err != nil {
				return err
			}
			if s.state != "scheduled" {
				continue
			}
			ok, err := a.eligible(id, s.head)
			if err != nil {
				return err
			}
			if !ok {
				continue
			}
			if _, _, err = a.publish(s); err != nil {
				return err
			}
		}
		return nil
	})
}

package integrations

import (
	"context"
	"encoding/json"
	"errors"
	"net/url"

	"campuscharts/api/internal/config"
	"campuscharts/api/internal/platform/database"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/oauth2"
)

var (
	denied      = errors.New("permission required")
	rateLimited = errors.New("provider rate limited")
	removed     = errors.New("recording unavailable")
)

// Counts represents one video only. A missing field must never become zero.
type Counts struct {
	Views    *uint64 `json:"viewCount,string"`
	Likes    *uint64 `json:"likeCount,string"`
	Comments *uint64 `json:"commentCount,string"`
}

// Reader is the worker's only provider dependency. No publication or scoring
// API receives a Reader or has a reason to query this table.
type Reader interface {
	Observe(context.Context, *oauth2.Token, string, string) (Counts, *oauth2.Token, error)
}

func (y youtube) Observe(ctx context.Context, t *oauth2.Token, ch, id string) (Counts, *oauth2.Token, error) {
	ctx = context.WithValue(ctx, oauth2.HTTPClient, y.client)
	fresh, err := y.TokenSource(ctx, t).Token()
	if err != nil {
		var failure *oauth2.RetrieveError
		if errors.As(err, &failure) && failure.ErrorCode == "invalid_grant" {
			return Counts{}, nil, denied
		}
		return Counts{}, nil, unavailable
	}
	var list struct {
		Items []struct {
			ID         string
			Snippet    struct{ ChannelID string }
			Status     struct{ PrivacyStatus string }
			Statistics Counts
		}
	}
	err = y.get(ctx, fresh, "videos?part=snippet,status,statistics&id="+url.QueryEscape(id), &list)
	if err != nil {
		return Counts{}, fresh, err
	}
	if len(list.Items) != 1 || list.Items[0].Status.PrivacyStatus != "public" {
		return Counts{}, fresh, removed
	}
	v := list.Items[0]
	if v.ID != id || v.Snippet.ChannelID != ch {
		return Counts{}, fresh, denied
	}
	return v.Statistics, fresh, nil
}

func (a action) analytics(op, id string, in input) (int, any, error) {
	if op == "stats" {
		return a.read(`SELECT jsonb_build_object('provider','youtube','recording_id',l.recording,
 'status',CASE WHEN j.status='current' AND j.due<now() THEN 'stale' ELSE j.status END,
 'attempted_at',attempted_at,'succeeded_at',succeeded_at,'views',views,'likes',likes,'comments',comments,
 'unavailable',jsonb_strip_nulls(jsonb_build_object('views',CASE WHEN views IS NULL THEN CASE WHEN status='current' THEN 'hidden' ELSE status END END,
 'likes',CASE WHEN likes IS NULL THEN CASE WHEN status='current' THEN 'hidden' ELSE status END END,
 'comments',CASE WHEN comments IS NULL THEN CASE WHEN status='current' THEN 'hidden' ELSE status END END)))
 FROM integrations.sync j JOIN integrations.connection c ON c.id=j.connection
 JOIN integrations.claim l ON l.id=j.claim WHERE j.claim=$1 AND c.artist=$2`, id, a.artist)
	}
	if !a.owner.Fresh {
		return 403, nil, nil
	}
	switch op {
	case "enable":
		if !uuid.MatchString(in.Connection) {
			return 422, nil, nil
		}
		tag, e := a.tx.Exec(a.ctx, `INSERT INTO integrations.sync(claim,connection)
 SELECT l.id,c.id FROM integrations.public_link l JOIN music.song s ON s.id=l.song
 JOIN integrations.connection c ON c.artist=s.artist AND c.provider=l.provider
 WHERE s.artist=$1 AND l.id=$2 AND c.id=$3 AND c.expires>now() ON CONFLICT (claim) DO NOTHING`, a.artist, id, in.Connection)
		if e != nil {
			return 0, nil, e
		}
		if tag.RowsAffected() != 1 {
			return 409, nil, nil
		}
	case "disable":
		tag, e := a.tx.Exec(a.ctx, `DELETE FROM integrations.sync j USING integrations.connection c
 WHERE c.id=j.connection AND c.artist=$1 AND j.claim=$2`, a.artist, id)
		if e != nil {
			return 0, nil, e
		}
		if tag.RowsAffected() != 1 {
			return 404, nil, nil
		}
	case "refresh":
		tag, e := a.tx.Exec(a.ctx, `UPDATE integrations.sync j SET due=now(),last_manual=now(),failures=0
 FROM integrations.connection c WHERE c.id=j.connection AND c.artist=$1 AND j.claim=$2 AND j.status<>'permission_required'
 AND (j.lease IS NULL OR j.due<now()) AND (j.last_manual IS NULL OR j.last_manual<=now()-interval '1 hour')`, a.artist, id)
		if e != nil {
			return 0, nil, e
		}
		if tag.RowsAffected() != 1 {
			return 429, nil, nil
		}
	}
	return a.audit(id, "Analytics:"+op)
}

type job struct {
	claim, connection, artist, channel, recording, lease string
	secret                                               []byte
	older                                                bool
}

// Sync leases work without holding a connection over provider IO. A new
// lease, disconnection or consent withdrawal fences out in-flight responses.
func Sync(ctx context.Context, db *pgxpool.Pool, c config.Providers, reader Reader) error {
	for range 10 {
		var j job
		err := db.QueryRow(ctx, `WITH task AS (
 SELECT j.claim,c.id,c.artist,c.external_id,c.credential,l.recording,s.published_at<now()-interval '30 days' older
 FROM integrations.sync j JOIN integrations.connection c ON c.id=j.connection
 JOIN integrations.public_link l ON l.id=j.claim JOIN music.catalogue s ON s.id=l.song
 WHERE j.due<=now() AND j.failures<6 AND j.status NOT IN ('permission_required','removed')
 AND c.connected_at>now()-interval '28 days'
 ORDER BY j.due LIMIT 1 FOR UPDATE OF j SKIP LOCKED)
 UPDATE integrations.sync j SET lease=gen_random_uuid(),due=now()+interval '2 minutes',attempted_at=now()
 FROM task t WHERE j.claim=t.claim RETURNING j.claim::text,t.id::text,t.artist::text,t.external_id,t.credential,t.recording,j.lease::text,t.older`).
			Scan(&j.claim, &j.connection, &j.artist, &j.channel, &j.secret, &j.recording, &j.lease, &j.older)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		t, err := token(c, j.artist, j.connection, j.secret)
		if err != nil {
			return err
		}
		counts, fresh, failure := reader.Observe(ctx, t, j.channel, j.recording)
		if err = j.save(ctx, db, c, counts, fresh, failure); err != nil {
			return err
		}
	}
	return nil
}

func (j job) save(ctx context.Context, db *pgxpool.Pool, c config.Providers, v Counts, fresh *oauth2.Token, failure error) error {
	return database.InTx(ctx, db, func(tx pgx.Tx) error {
		// Lock the parent first, following the same order as disconnect. Avoid
		// overwriting a concurrent reauthorization with an old refresh result.
		var exists bool
		if err := tx.QueryRow(ctx, "SELECT EXISTS(SELECT FROM integrations.connection WHERE id=$1 AND credential=$2 FOR UPDATE)", j.connection, j.secret).Scan(&exists); err != nil || !exists {
			return err
		}
		// If consent was withdrawn during network IO, discard the response,
		// including any token refresh. A job lease is scoped to one attempt.
		if err := tx.QueryRow(ctx, "SELECT EXISTS(SELECT FROM integrations.sync WHERE claim=$1 AND lease=$2)", j.claim, j.lease).Scan(&exists); err != nil || !exists {
			return err
		}
		if fresh != nil {
			raw, err := json.Marshal(fresh)
			if err != nil {
				return err
			}
			sealed, err := seal(c.Key, "youtube:"+j.artist+":"+j.connection, raw)
			if err != nil {
				return err
			}
			if _, err = tx.Exec(ctx, "UPDATE integrations.connection SET credential=$2,expires=$3 WHERE id=$1", j.connection, sealed, fresh.Expiry); err != nil {
				return err
			}
		}
		if failure == nil {
			hours := 12
			if j.older {
				hours = 48
			}
			_, err := tx.Exec(ctx, `UPDATE integrations.sync SET succeeded_at=now(),status='current',failures=0,
 views=$3,likes=$4,comments=$5,lease=NULL,due=now()+interval '1 hour'*$6 WHERE claim=$1 AND lease=$2`, j.claim, j.lease, v.Views, v.Likes, v.Comments, hours)
			return err
		}
		status := "temporarily_unavailable"
		switch failure {
		case rateLimited:
			status = "rate_limited"
		case denied:
			status = "permission_required"
		case removed:
			// Losing public availability invalidates the link itself. Losing
			// permission alone must leave independently approved links untouched.
			_, err := tx.Exec(ctx, `UPDATE integrations.claim SET state='unavailable',preferred=false,version=version+1
 WHERE id=$1 AND state='confirmed' AND EXISTS(SELECT FROM integrations.sync WHERE claim=$1 AND lease=$2)`, j.claim, j.lease)
			return err
		}
		_, err := tx.Exec(ctx, `UPDATE integrations.sync SET status=$3,failures=failures+1,lease=NULL,
 views=CASE WHEN $3 NOT IN ('permission_required','removed') THEN views END,
 likes=CASE WHEN $3 NOT IN ('permission_required','removed') THEN likes END,
 comments=CASE WHEN $3 NOT IN ('permission_required','removed') THEN comments END,
 due=now()+interval '5 minutes'*power(2,failures) WHERE claim=$1 AND lease=$2`, j.claim, j.lease, status)
		return err
	})
}

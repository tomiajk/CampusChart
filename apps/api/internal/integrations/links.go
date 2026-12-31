package integrations

import (
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

const ownerSQL = `SELECT coalesce(jsonb_agg(t),'[]') FROM (
 SELECT c.id,c.version,c.state,c.provider,c.recording,c.url,c.preferred,c.declared_at,
 (SELECT reason FROM integrations.review WHERE claim=c.id ORDER BY version DESC LIMIT 1) feedback
 FROM integrations.claim c WHERE song=$1 AND state<>'unconfirmed'
 ORDER BY created_at DESC,id LIMIT 50 OFFSET $2)t`

const queueSQL = `SELECT coalesce(jsonb_agg(t),'[]') FROM (
 SELECT c.id,c.song,c.version,c.provider,c.recording,c.url,c.state,c.evidence,c.declared_at,s.artist,
 (SELECT jsonb_agg(category) FROM integrations.report WHERE claim=c.id AND resolved_at IS NULL) reports
 FROM integrations.claim c JOIN music.song s ON s.id=c.song
 WHERE provider=ANY($1::text[]) AND (state IN ('pending','disputed','unavailable') OR
 (state='confirmed' AND EXISTS(SELECT FROM integrations.report WHERE claim=c.id AND resolved_at IS NULL)))
 ORDER BY declared_at,id LIMIT 50 OFFSET $2)t`

func (a action) preview(song, raw string) (int, any, error) {
	d, ok := parse(raw, false)
	if !ok {
		return 422, nil, nil
	}
	if !a.flags["integrations."+d.Provider] {
		return 404, nil, nil
	}
	var id string
	// The confirmation refers to this exact normalized URL. An artist cannot
	// substitute a second URL after inspecting a preview.
	err := a.row(`INSERT INTO integrations.claim(song,provider,recording,url)
 SELECT $1,$2,$3,$4 WHERE (SELECT count(*) FROM integrations.claim c JOIN music.song s ON s.id=c.song
 WHERE s.artist=$5 AND c.created_at>now()-interval '1 hour')<60 RETURNING id::text`, song, d.Provider, d.Recording, d.URL, a.artist).Scan(&id)
	if err == pgx.ErrNoRows {
		return 429, nil, nil
	}
	if err != nil {
		return 0, nil, err
	}
	var title, name, kind string
	err = a.row(`SELECT coalesce(metadata->>'title',''),a.username,coalesce(metadata->>'version_type','') FROM music.song s JOIN music.revision r ON (r.song,r.num)=(s.id,s.head) JOIN music.artist a ON a.id=s.artist WHERE s.id=$1`, song).Scan(&title, &name, &kind)
	return 201, object{"claim_id": id, "destination": d, "song_title": title, "artist": name, "version_type": kind}, err
}

func (a action) confirm(song string, in input) (int, any, error) {
	if utf8.RuneCountInString(in.Evidence) > 1000 || strings.ContainsRune(in.Evidence, 0) {
		return 422, nil, nil
	}
	var id string
	err := a.row(`UPDATE integrations.claim SET state='pending',version=version+1,declared_at=now(),evidence=$3
 WHERE song=$1 AND id=$2 AND provider=ANY($4::text[]) AND
 ((state='unconfirmed' AND created_at>now()-interval '15 minutes') OR
 (state='evidence_required' AND version=$5 AND trim($3)<>''))
 RETURNING id::text`, song, in.Claim, in.Evidence, a.providers, in.Version).Scan(&id)
	if err == pgx.ErrNoRows {
		return 409, nil, nil
	}
	if err != nil {
		return 0, nil, err
	}
	return a.audit(id, "ClaimSubmitted")
}

func (a action) audit(id, kind string) (int, any, error) {
	_, err := a.tx.Exec(a.ctx, "INSERT INTO integrations.event(artist,subject,kind) VALUES($1,nullif($2,'')::uuid,$3)", a.artist, id, kind)
	return 204, nil, err
}

func (a action) report(id, category string) (int, any, error) {
	switch category {
	case "broken", "incorrect", "ownership", "private":
	default:
		return 422, nil, nil
	}
	tag, err := a.tx.Exec(a.ctx, `INSERT INTO integrations.report(claim,reporter,category)
 SELECT id,$2,$3 FROM integrations.public_link WHERE id=$1 AND provider=ANY($4::text[])
 ON CONFLICT(claim,reporter) DO UPDATE SET category=excluded.category,reported_at=now(),resolved_at=NULL`, id, a.owner.ID, category, a.providers)
	if err == nil && tag.RowsAffected() == 0 {
		return 404, nil, nil
	}
	return 204, nil, err
}

// Lock the song first to serialize preferred-link replacement and review.
// A stale reviewer cannot approve a link the artist has already withdrawn.
func (a action) change(op, id string, in input) (int, any, error) {
	var song, artist, provider, recording, state string
	var version int
	err := a.row(`SELECT s.id::text,s.artist::text,c.provider,c.recording,c.state,c.version
 FROM integrations.claim c JOIN music.song s ON s.id=c.song WHERE c.id=$1 FOR UPDATE OF s,c`, id).Scan(&song, &artist, &provider, &recording, &state, &version)
	if err != nil {
		return 0, nil, err
	}
	if op != "review" && artist != a.artist {
		return 404, nil, nil
	}
	if op != "remove" && !a.flags["integrations."+provider] {
		return 404, nil, nil
	}
	if version != in.Version || state == "unconfirmed" || state == "revoked" {
		return 409, nil, nil
	}
	switch op {
	case "prefer":
		if state != "confirmed" {
			return 409, nil, nil
		}
		if _, err = a.tx.Exec(a.ctx, "UPDATE integrations.claim SET preferred=false,version=version+1 WHERE song=$1 AND preferred AND id<>$2", song, id); err != nil {
			return 0, nil, err
		}
		_, err = a.tx.Exec(a.ctx, "UPDATE integrations.claim SET preferred=true,version=version+1 WHERE id=$1", id)
	case "remove":
		_, err = a.tx.Exec(a.ctx, "UPDATE integrations.claim SET state='revoked',preferred=false,version=version+1 WHERE id=$1", id)
	case "review":
		a.artist = artist
		var involved bool
		err = a.row(`SELECT EXISTS(SELECT FROM music.credit c JOIN profiles.artist a ON a.id=c.artist WHERE song=$1 AND account_id=$2)`, song, a.owner.ID).Scan(&involved)
		if err != nil {
			return 0, nil, err
		}
		if involved {
			return 403, nil, nil
		}
		if !allowed(state, in.Decision) {
			return 409, nil, nil
		}
		if strings.TrimSpace(in.Reason) == "" || strings.ContainsRune(in.Reason, 0) || utf8.RuneCountInString(in.Reason) > 1000 {
			return 422, nil, nil
		}
		if in.Decision == "confirmed" {
			// A unique provider key arbitrates competing approvals on different songs.
			// Retain the mapping after removal to prevent reassignment by repasting.
			tag, e := a.tx.Exec(a.ctx, `INSERT INTO integrations.recording(provider,recording,song) VALUES($1,$2,$3)
 ON CONFLICT(provider,recording) DO UPDATE SET song=excluded.song WHERE integrations.recording.song=excluded.song`, provider, recording, song)
			if e != nil {
				return 0, nil, e
			}
			if tag.RowsAffected() != 1 {
				return 409, nil, nil
			}
		}
		for _, stmt := range []struct {
			q    string
			args []any
		}{
			{"INSERT INTO integrations.review(claim,version,reviewer,decision,reason) VALUES($1,$2,$3,$4,$5)", []any{id, version, a.owner.ID, in.Decision, in.Reason}},
			{"UPDATE integrations.claim SET version=version+1,state=$2,preferred=preferred AND $2='confirmed' WHERE id=$1", []any{id, in.Decision}},
			{"UPDATE integrations.report SET resolved_at=now() WHERE claim=$1 AND resolved_at IS NULL AND reported_at<=now()", []any{id}},
		} {
			if _, err = a.tx.Exec(a.ctx, stmt.q, stmt.args...); err != nil {
				return 0, nil, err
			}
		}
	}
	if err != nil {
		return 0, nil, err
	}
	return a.audit(id, "Link:"+op)
}

func allowed(state, decision string) bool {
	switch state {
	case "pending", "confirmed", "disputed", "unavailable":
	default:
		return false
	}
	switch decision {
	case "confirmed", "rejected", "disputed", "unavailable", "evidence_required", "revoked":
		return true
	}
	return false
}

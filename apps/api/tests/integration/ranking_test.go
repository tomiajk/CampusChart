package integration

import (
	"context"
	"log/slog"
	"strconv"
	"strings"
	"testing"
	"time"

	"campuscharts/api/internal/config"
	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/modules"
	"campuscharts/api/internal/ranking"
)

func (f *fixture) rankingRoutes(compute, preview bool) {
	flags := modules.Set{modules.RankingCompute: compute, modules.RankingPreview: preview}
	r := httpapi.New(slog.New(slog.DiscardHandler), flags.Public())
	ranking.Register(r, identity.Protect(f.p, config.Identity{Key: f.key}), flags)
	f.h = r
}

const runs = "/v1/staff/ranking-runs"
const decisions = "/v1/staff/ranking-decisions"

func TestRankingWorkflow(t *testing.T) {
	f := install(t)
	admin, lead := f.user(true), f.user(false)
	campus, other := f.school(admin), f.school(admin)
	artistID := f.create(lead, "Rising "+random()[:8], campus)["artist_id"].(string)
	f.musicRoutes(true)
	song := f.call(lead, "POST", "/v1/me/songs", jsonMap{"request_id": admin.account}, 201)["id"].(string)
	f.sql("INSERT INTO music.submission(song,num,declaration,state,published_at) VALUES($1,1,'v1','published',now())", song)
	f.sql("INSERT INTO music.review(submission,reviewer,decision,reason) SELECT id,$2,'approve','fixture' FROM music.submission WHERE song=$1", song, admin.account)
	f.sql("UPDATE music.song SET published=1 WHERE id=$1", song)
	f.engage(true)
	fan := f.user(false)
	path := library + "/save/song/" + song
	for i := range 5 {
		m := fan
		if i != 0 {
			m = f.user(false)
		}
		f.call(m, "PUT", path, nil, 204)
		f.call(m, "PUT", library+"/follow/artist/"+artistID, nil, 204)
	}
	var cutoff time.Time
	if err := f.p.QueryRow(t.Context(), "SELECT clock_timestamp()").Scan(&cutoff); err != nil {
		t.Fatal(err)
	}
	year := cutoff.UTC().Add(time.Hour).Year()
	req := jsonMap{"cadence": "yearly", "start": strconv.Itoa(year) + "-01-01", "cutoff": cutoff, "request_id": lead.account}
	f.rankingRoutes(true, false)
	f.call(admin, "POST", runs, req, 404)
	f.rankingRoutes(true, true)
	f.call(member{}, "POST", runs, req, 401)
	f.call(fan, "POST", runs, req, 403)
	stale := f.user(true)
	f.sql("UPDATE identity.session SET fresh_until=now()-interval '1 hour' WHERE account_id=$1", stale.account)
	f.call(stale, "POST", runs, req, 403)
	enqueue := func(key string) string {
		t.Helper()
		req["request_id"] = key
		return f.call(admin, "POST", runs, req, 202)["id"].(string)
	}
	id := enqueue(lead.account)
	if f.call(admin, "POST", runs, req, 200)["id"] != id {
		t.Fatal("changed retry ID")
	}
	req["cutoff"] = cutoff.Add(-time.Second)
	f.call(admin, "POST", runs, req, 409)
	req["cutoff"] = cutoff
	get := func(runID string) jsonMap {
		t.Helper()
		return f.call(admin, "GET", runs+"/"+runID+"?institution="+campus, nil, 200)
	}
	if get(id)["state"] != "queued" {
		t.Fatal("preview computed on HTTP request")
	}
	// All these mutations occur after the frozen cutoff. A fresh request for
	// that same cutoff must use dated state and produce identical evidence.
	f.engage(true)
	f.call(fan, "DELETE", path, nil, 204)
	f.sql("UPDATE membership.period SET ends_at=now() WHERE artist_id=$1 AND ends_at IS NULL", artistID)
	f.sql("INSERT INTO membership.period(artist_id,institution_id) VALUES($1,$2)", artistID, other)
	f.sql("UPDATE profiles.owner SET suspended=true WHERE account_id=$1", lead.account)
	f.sql("UPDATE music.song SET archived=true WHERE id=$1", song)
	f.rankingRoutes(true, true)
	replay := enqueue(admin.account)
	work := func() {
		t.Helper()
		if e := ranking.Process(t.Context(), f.p); e != nil {
			t.Fatal(e)
		}
	}
	// Cancellation leaves both jobs available and the completion ledger empty.
	stopped, cancel := context.WithCancel(t.Context())
	cancel()
	if ranking.Process(stopped, f.p) == nil {
		t.Fatal("cancelled worker succeeded")
	}
	f.number(0, "SELECT count(*) FROM ranking.event WHERE run_id=$1", id)
	f.number(0, "SELECT count(*) FROM ranking.run WHERE id=$1 AND inputs::text LIKE '%'||$2::text||'%'", id, fan.account)
	work()
	work()
	work()
	got := get(id)
	again := get(replay)
	if got["state"] != "completed" || got["checksum"] != again["checksum"] || got["input_hash"] != again["input_hash"] {
		t.Fatal(got, again)
	}
	if got["total"] != float64(1) || got["informational"] != true {
		t.Fatal(got)
	}
	artist := got["items"].([]any)[0].(jsonMap)
	if artist["points"] != float64(45) || artist["candidate_position"] != nil || artist["supporters"] != float64(5) {
		t.Fatal(artist)
	}
	songResult := f.call(admin, "GET", runs+"/"+id+"?kind=song&institution="+campus, nil, 200)
	if songResult["items"].([]any)[0].(jsonMap)["points"] != float64(20) {
		t.Fatal(songResult)
	}
	f.number(1, "SELECT count(*) FROM ranking.event WHERE run_id=$1", id)
	f.call(fan, "GET", runs+"/"+id, nil, 403)
	f.sql("UPDATE profiles.owner SET suspended=false WHERE account_id=$1", lead.account)
	f.sql("UPDATE music.song SET archived=false WHERE id=$1", song)
	if w := f.send(lead, "GET", "/v1/me/ranking-runs/"+id, nil); w.Code != 200 || strings.Contains(w.Body.String(), fan.account) || strings.Contains(w.Body.String(), "candidate_position") {
		t.Fatal(w.Body.String())
	}
	f.rankingRoutes(false, true)
	f.call(admin, "POST", runs, req, 404)
	if get(id)["checksum"] != got["checksum"] {
		t.Fatal("archive changed during pause")
	}
	f.rankingRoutes(true, true)
	decision := jsonMap{"kind": "song", "subject": song, "state": "duplicate", "evidence": "Review case 123"}
	f.call(lead, "POST", decisions, decision, 403)
	previous := f.call(admin, "POST", decisions, decision, 201)["id"]
	f.call(admin, "POST", decisions, decision, 409)
	f.call(admin, "GET", decisions+"?kind=song&subject="+song, nil, 200)
	excluded := enqueue(fan.account)
	work()
	if get(excluded)["total"] != float64(0) || get(id)["checksum"] != got["checksum"] {
		t.Fatal("review was not isolated")
	}
	decision["state"] = "restored"
	decision["previous"] = previous
	f.call(admin, "POST", decisions, decision, 201)
	fresh := enqueue(stale.account)
	work()
	if get(fresh)["total"] != float64(1) {
		t.Fatal("verified restoration failed")
	}
	var eventID string
	if err := f.p.QueryRow(t.Context(), "SELECT id::text FROM engagement.acquisition WHERE actor=$1 AND target=$2", fan.account, song).Scan(&eventID); err != nil {
		t.Fatal(err)
	}
	f.call(admin, "POST", decisions, jsonMap{"kind": "event", "subject": eventID, "state": "quarantined", "evidence": "test review"}, 201)
	// Incomplete publication evidence must block the entire run. An isolated
	// preview should never silently turn absent inputs into zero points.
	f.sql("DELETE FROM music.review WHERE submission IN (SELECT id FROM music.submission WHERE song=$1)", song)
	blocked := enqueue(f.user(false).account)
	work()
	if get(blocked)["state"] != "blocked" {
		t.Fatal("incomplete evidence accepted")
	}
	f.number(0, "SELECT count(*) FROM ranking.event WHERE run_id=$1", blocked)
	f.sql("INSERT INTO music.review(submission,reviewer,decision,reason) SELECT id,$2,'approve','restored fixture' FROM music.submission WHERE song=$1", song, admin.account)
	if _, err := f.p.Exec(t.Context(), "UPDATE ranking.run SET state='blocked',result=NULL,checksum=NULL WHERE id=$1", id); err == nil {
		t.Fatal("completed result mutable")
	}
}

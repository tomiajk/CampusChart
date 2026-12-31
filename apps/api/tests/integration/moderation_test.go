package integration

import (
	"log/slog"
	"strings"
	"testing"

	"campuscharts/api/internal/config"
	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/moderation"
	"campuscharts/api/internal/modules"
)

func TestModeration(t *testing.T) {
	f := chartFixture(t)
	owner, fan, reviewer, second, third := f.user(false), f.user(false), f.user(true), f.user(true), f.user(true)
	artist := f.create(owner, "Band "+random()[:7], f.school(reviewer))["artist_id"].(string)
	flags := modules.Set{modules.CaseReports: true, modules.CaseReview: true, modules.Appeals: true, modules.Evidence: true, modules.Inbox: true, modules.Rights: true, modules.Escalation: true, modules.CaseCleanup: true}
	mount := func() {
		r := httpapi.New(slog.New(slog.DiscardHandler), flags.Public())
		moderation.Register(r, f.p, identity.Protect(f.p, config.Identity{Key: f.key}), flags, f.key)
		f.h = r
	}
	mount()
	reports := "/v1/reports"
	cases := "/v1/staff/cases"
	body := jsonMap{"kind": "artist", "target": artist, "category": "impersonation", "explanation": "confidential reporter text"}
	f.call(member{}, "POST", reports, body, 401)
	f.call(fan, "POST", reports, jsonMap{"files": []string{"bad.exe"}}, 400)
	receipt := f.call(fan, "POST", reports, body, 201)
	for i := 1; i < 10; i++ {
		f.call(fan, "POST", reports, body, 201)
	}
	f.call(fan, "POST", reports, body, 429)
	f.call(owner, "GET", receipt["status_url"].(string), nil, 404)
	f.call(fan, "GET", receipt["status_url"].(string), nil, 200)
	f.number(1, "SELECT count(*) FROM moderation.ticket WHERE target=$1", artist)
	f.number(0, "SELECT count(*) FROM profiles.owner WHERE suspended AND account_id=$1", owner.account)
	f.call(fan, "GET", cases, nil, 403)
	for _, u := range []member{reviewer, second, third} {
		f.sql("INSERT INTO moderation.grant_scope VALUES($1,'general'),($1,'safety')", u.account)
	}
	queue := f.call(reviewer, "GET", cases, nil, 200)
	id := queue["items"].([]any)[0].(map[string]any)["id"].(string)
	path := cases + "/" + id
	f.call(reviewer, "GET", path, nil, 200)
	cmd := func(u member, v int, action string, hours, want int) {
		t.Helper()
		suffix := "/transitions"
		switch action {
		case "hold", "release", "approve", "suspend", "overturn", "dismiss":
			suffix = "/decisions"
		}
		f.call(u, "POST", path+suffix, jsonMap{"version": v, "action": action, "reason": "private staff note", "hours": hours}, want)
	}
	cmd(reviewer, 1, "triage", 0, 200)
	cmd(reviewer, 2, "assign", 0, 200)
	cmd(reviewer, 3, "investigate", 0, 200)
	cmd(reviewer, 4, "suspend", 24, 200)
	cmd(reviewer, 5, "approve", 0, 403)
	cmd(second, 5, "approve", 0, 200)
	cmd(second, 5, "approve", 0, 409)
	flags[modules.CaseReports] = false
	flags[modules.CaseReview] = false
	mount()
	f.call(fan, "POST", reports, body, 404)
	f.number(1, "SELECT count(*) FROM profiles.owner WHERE suspended AND account_id=$1", owner.account)
	mine := "/v1/me/moderation"
	response := f.send(owner, "GET", mine, nil)
	if strings.Contains(response.Body.String(), "private staff") || strings.Contains(response.Body.String(), fan.account) || strings.Contains(response.Body.String(), "confidential") {
		t.Fatal("disclosure")
	}
	d := f.call(owner, "GET", mine, nil, 200)["items"].([]any)[0].(map[string]any)["id"]
	appeal := jsonMap{"decision_id": d, "explanation": "new evidence"}
	f.call(fan, "POST", "/v1/appeals", appeal, 404)
	a := f.call(owner, "POST", "/v1/appeals", appeal, 201)
	f.call(owner, "POST", "/v1/appeals", appeal, 409)
	flags[modules.CaseReview] = true
	flags[modules.CaseReports] = true
	mount()
	cmd(second, 7, "assign", 0, 403)
	cmd(reviewer, 7, "assign", 0, 403)
	cmd(third, 7, "assign", 0, 200)
	cmd(third, 8, "investigate", 0, 200)
	cmd(third, 9, "request_info", 0, 200)
	reply := jsonMap{"version": 10, "explanation": "confidential additional information"}
	responseURL := mine + "/" + id + "/responses"
	f.call(reviewer, "POST", responseURL, reply, 404)
	f.call(owner, "POST", responseURL, reply, 204)
	f.call(owner, "POST", responseURL, reply, 409)
	f.call(fan, "POST", responseURL, reply, 204)
	f.call(third, "GET", path, nil, 200)
	cmd(third, 10, "investigate", 0, 200)
	// Race independent sessions against the same version. Exactly one
	// transaction may issue the outcome and its downstream event.
	other := f.session(third.account)
	codes := make(chan int, 2)
	for _, session := range []member{third, other} {
		go func() {
			codes <- f.send(session, "POST", path+"/decisions", jsonMap{"version": 11, "action": "overturn", "reason": "independent review"}).Code
		}()
	}
	first, last := <-codes, <-codes
	if !(first == 200 && last == 409 || first == 409 && last == 200) {
		t.Fatal(first, last)
	}
	f.number(0, "SELECT count(*) FROM profiles.owner WHERE suspended AND account_id=$1", owner.account)
	f.number(2, "SELECT count(*) FROM moderation.event e JOIN moderation.decision d ON d.id=e.decision WHERE d.ticket=$1", id)
	if f.call(owner, "GET", a["status_url"].(string), nil, 200)["outcome"] != "overturn" {
		t.Fatal("failed appeal")
	}
	for _, source := range []string{"chart", "award", "music"} {
		f.call(owner, "POST", "/v1/appeals", jsonMap{"source": source, "decision_id": artist, "explanation": "unauthorized"}, 404)
	}
	f.musicRoutes(true)
	song := f.call(owner, "POST", "/v1/me/songs", jsonMap{"request_id": fan.account, "metadata": jsonMap{"title": "Harmony", "explicit": false}}, 201)["id"].(string)
	f.sql("INSERT INTO music.submission(song,num,declaration,state,published_at) VALUES($1,1,'v1','published',now())", song)
	f.sql("UPDATE music.song SET published=1 WHERE id=$1", song)
	mount()
	f.call(second, "POST", reports, jsonMap{"kind": "song", "target": song, "category": "threats", "explanation": "labelling"}, 201)
	var songCase string
	if err := f.p.QueryRow(t.Context(), "SELECT id::text FROM moderation.ticket WHERE target=$1", song).Scan(&songCase); err != nil {
		t.Fatal(err)
	}
	path = cases + "/" + songCase
	cmd(reviewer, 1, "triage", 0, 200)
	cmd(reviewer, 2, "assign", 0, 200)
	cmd(reviewer, 3, "investigate", 0, 200)
	cmd(reviewer, 4, "hold", 24, 200)
	f.number(0, "SELECT count(*) FROM music.catalogue WHERE id=$1", song)
	cmd(third, 5, "release", 0, 200)
	f.number(1, "SELECT count(*) FROM music.catalogue WHERE id=$1", song)
	// External appeals preserve the original review and enforce the
	// original reviewer's conflict even though no M14 report preceded it.
	var submission string
	if err := f.p.QueryRow(t.Context(), "INSERT INTO music.submission(song,num,declaration,state) VALUES($1,1,'v1','rejected') RETURNING id::text", song).Scan(&submission); err != nil {
		t.Fatal(err)
	}
	f.sql("INSERT INTO music.review(submission,reviewer,decision,reason) VALUES($1,$2,'rejected','review fixture')", submission, reviewer.account)
	external := jsonMap{"source": "music", "decision_id": submission, "explanation": "new documentation"}
	f.call(owner, "POST", "/v1/appeals", external, 201)
	f.call(owner, "POST", "/v1/appeals", external, 409)
	f.number(0, "SELECT count(*) FROM moderation.allowed WHERE target=$1 AND reviewer=$2", submission, reviewer.account)
	f.number(1, "SELECT count(*) FROM music.review WHERE submission=$1 AND decision='rejected'", submission)
	f.sql("UPDATE moderation.ticket SET finalized=now()-interval '91 days' WHERE id=$1", id)
	guest := jsonMap{"kind": "location", "target": "public reference", "explanation": "danger", "category": "threats"}
	f.call(member{}, "POST", reports+"/guest", guest, 201)
	guest["category"] = "rights"
	f.call(member{}, "POST", reports+"/guest", guest, 422)
	guest["rights"] = jsonMap{"authority": "author", "work": "track", "basis": "ownership", "remedy": "review", "declaration": true}
	guest["contact"] = "contact@example.test"
	f.call(member{}, "POST", reports+"/guest", guest, 201)
	f.sql("UPDATE moderation.ticket SET due=now()-interval '1 hour' WHERE kind='location'")
	for i := 0; i < 2; i++ {
		if err := moderation.Maintain(f.Context(), f.p, flags); err != nil {
			t.Fatal(err)
		}
	}
	f.number(0, "SELECT count(*) FROM moderation.report WHERE ticket=$1 AND explanation IS NOT NULL", id)
	f.number(0, "SELECT count(*) FROM moderation.response WHERE ticket=$1", id)
	f.number(2, "SELECT count(*) FROM moderation.escalation WHERE reason='overdue'")
}

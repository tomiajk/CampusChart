package integration

import (
	"campuscharts/api/internal/config"
	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/modules"
	"campuscharts/api/internal/notifications"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"
)

func (f *fixture) notices(inbox bool) {
	flags := modules.Set{modules.Inbox: inbox, modules.NoticePrefs: true}
	r := httpapi.New(slog.New(slog.DiscardHandler), flags.Public())
	notifications.Register(r, identity.Protect(f.p, config.Identity{Key: f.key}), flags)
	f.h = r
}

func TestNoticeWorkflow(t *testing.T) {
	f := chartFixture(t)
	owner, other, listener, guest := f.user(false), f.user(false), f.user(false), f.user(false)
	school := f.school(f.user(true))
	artist := f.create(owner, "Melody One", school)["artist_id"].(string)
	second := f.create(other, "Melody Two", school)["artist_id"].(string)
	f.musicRoutes(true)
	song := f.call(owner, "POST", "/v1/me/songs", jsonMap{"request_id": listener.account, "metadata": jsonMap{"title": "Harmony", "explicit": false}}, 201)["id"].(string)
	f.sql("INSERT INTO music.credit(song,num,position,role,artist,accepted) VALUES($1,1,1,'primary',$2,true)", song, second)
	f.notices(true)
	const path = "/v1/me/notifications"
	const prefs = "/v1/me/notification-preferences"
	f.call(member{}, "GET", path+"?role=fan", nil, 401)
	f.call(listener, "GET", path+"?role=artist", nil, 403)
	f.call(listener, "PATCH", prefs, jsonMap{"version": 0, "email": jsonMap{"account.security": false}}, 422)
	update := jsonMap{"version": 0, "quiet_start": 0, "quiet_end": 0, "email": jsonMap{"fan.releases": true}}
	f.call(listener, "PATCH", prefs, update, 200)
	f.call(listener, "PATCH", prefs, update, 409)
	follow := func(m member, id string) {
		f.sql("INSERT INTO engagement.relationship(actor,action,kind,target) VALUES($1,'follow','artist',$2)", m.account, id)
	}
	follow(listener, artist)
	follow(listener, second)
	f.sql("INSERT INTO music.submission(song,num,declaration,state,published_at) VALUES($1,1,'v1','published',now())", song)
	f.sql("UPDATE music.song SET published=1 WHERE id=$1", song)
	f.sql("INSERT INTO music.event(song,version,kind) VALUES($1,2,'ReleasePublished')", song)
	follow(guest, artist)
	flags := modules.Set{modules.NoticeDelivery: true, modules.NoticeReleases: true}
	run := func() {
		t.Helper()
		if err := notifications.Run(t.Context(), f.p, flags, config.NoticeSink{}); err != nil {
			t.Fatal(err)
		}
	}
	run()
	run()
	page := f.call(listener, "GET", path+"?role=fan", nil, 200)
	if len(page["items"].([]any)) != 1 {
		t.Fatal(page)
	}
	id := page["items"].([]any)[0].(jsonMap)["id"].(string)
	if f.call(guest, "GET", path+"/unread-count?role=fan", nil, 200)["unread"] != float64(0) {
		t.Fatal("late follow")
	}
	f.call(guest, "PATCH", path+"/"+id, jsonMap{"role": "fan", "read": true}, 404)
	f.call(listener, "PATCH", path+"/"+id, jsonMap{"role": "fan", "read": true}, 204)
	f.call(listener, "PATCH", path+"/"+id, jsonMap{"role": "fan", "read": false}, 204)
	f.call(listener, "POST", path+"/"+id+"/open?role=fan", nil, 200)
	// An archived release must be safe to open and cannot send delayed mail.
	f.sql("UPDATE music.song SET archived=true WHERE id=$1", song)
	if f.call(listener, "POST", path+"/"+id+"/open?role=fan", nil, 200)["available"] != false {
		t.Fatal("stale target")
	}
	f.call(listener, "PATCH", path+"/"+id, jsonMap{"role": "fan", "archived": true}, 204)
	f.sql("DELETE FROM engagement.relationship WHERE actor=$1", listener.account)
	f.sql("INSERT INTO identity.activity(account_id,event,request_id) VALUES($1,'new_device','one')", listener.account)
	account := f.call(listener, "GET", path+"?role=account", nil, 200)
	f.sql("INSERT INTO identity.activity(account_id,event,request_id) VALUES($1,'new_device','two')", listener.account)
	f.call(listener, "POST", path+"/read-all", jsonMap{"role": "account", "through": account["through"]}, 204)
	if f.call(f.session(listener.account), "GET", path+"/unread-count?role=fan", nil, 200)["account_unread"] != float64(1) {
		t.Fatal("mark all crossed cutoff")
	}
	f.number(1, "SELECT count(*) FROM notifications.notice WHERE role='artist' AND account=$1", owner.account)
	f.sql("UPDATE profiles.artist SET inactive_since=now() WHERE id=$1", artist)
	f.call(owner, "GET", path+"?role=artist", nil, 403)
	// No real external provider is used. A transient response must preserve
	// the idempotency key and a subsequent successful call must stop retries.
	var mu sync.Mutex
	var keys []string
	sink := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		keys = append(keys, r.Header.Get("Idempotency-Key"))
		if len(keys) == 1 {
			w.WriteHeader(503)
			return
		}
		w.Header().Set("X-Message-ID", "accepted")
		w.WriteHeader(202)
	}))
	defer sink.Close()
	f.sql("INSERT INTO identity.activation(account_id,request_id) VALUES($1,'test')", listener.account)
	run()
	mail := func() {
		t.Helper()
		if err := notifications.Run(t.Context(), f.p, modules.Set{modules.NoticeEmail: true}, config.NoticeSink{URL: sink.URL}); err != nil {
			t.Fatal(err)
		}
	}
	mail()
	f.number(1, "SELECT count(*) FROM notifications.mail WHERE attempts=1 AND state='queued'")
	f.sql("UPDATE notifications.mail SET available_at=now() WHERE state='queued'")
	mail()
	mail()
	mu.Lock()
	if len(keys) != 2 || keys[0] == "" || keys[0] != keys[1] {
		t.Errorf("delivery keys %v", keys)
	}
	mu.Unlock()
	f.number(1, "SELECT count(*) FROM notifications.mail WHERE state='sent'")
	// A mute at event time must survive an opt-in before the next job.
	flags[modules.NoticeAwards] = true
	f.call(listener, "PATCH", prefs, jsonMap{"version": 1, "inbox": jsonMap{"fan.awards": false}}, 200)
	f.sql("INSERT INTO badges.award(code,subject,subject_id,cadence,earned_at) VALUES('fan.join','fan',$1,'lifetime',now())", listener.account)
	f.call(listener, "PATCH", prefs, jsonMap{"version": 2, "inbox": jsonMap{"fan.awards": true}}, 200)
	run()
	f.number(0, "SELECT count(*) FROM notifications.notice WHERE topic='awards' AND visible")
	f.sql("UPDATE badges.award SET revoked_at=now(),reason='corrected' WHERE subject_id=$1", listener.account)
	run()
	run()
	f.number(1, "SELECT count(*) FROM notifications.notice WHERE topic='corrections' AND visible")
	if w := f.send(listener, "GET", path+"/events?role=fan", nil); w.Code != 200 || w.Header().Get("Content-Type") != "text/event-stream" {
		t.Fatal(w.Body.String())
	}
	f.sql("UPDATE notifications.notice SET created_at=$1", time.Now().Add(-91*24*time.Hour))
	if len(f.call(listener, "GET", path+"?role=account", nil, 200)["items"].([]any)) != 0 {
		t.Fatal("expired")
	}
	if err := notifications.Run(t.Context(), f.p, modules.Set{modules.NoticeCleanup: true}, config.NoticeSink{}); err != nil {
		t.Fatal(err)
	}
	f.number(0, "SELECT count(*) FROM notifications.notice")
}

func TestNoticeMandatory(t *testing.T) {
	f := chartFixture(t)
	user := f.user(false)
	f.notices(false)
	f.call(user, "GET", "/v1/me/notifications?role=fan", nil, 404)
	f.call(user, "PATCH", "/v1/me/notification-preferences", jsonMap{"version": 0, "pause_until": time.Now().Add(time.Hour)}, 200)
	f.routes(true)
	// A real account deletion request must still commit mandatory encrypted
	// mail and a shared security record without optional delivery or inbox.
	f.call(user, "DELETE", "/v1/me", nil, 202)
	f.number(1, "SELECT count(*) FROM identity.delivery WHERE account_id=$1 AND challenge_id IS NULL", user.account)
	f.number(1, "SELECT count(*) FROM notifications.notice WHERE account=$1 AND topic='security'", user.account)
}

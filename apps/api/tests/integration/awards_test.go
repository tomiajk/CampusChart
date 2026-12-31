package integration

import (
	"campuscharts/api/internal/badges"
	"campuscharts/api/internal/config"
	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/modules"
	"log/slog"
	"testing"
)

// Supply sealed M09 facts in an isolated database. Advancing the synthetic
// calendar avoids backdating an immutable M10 activation in production code.
func TestAwardReplay(t *testing.T) {
	f := chartFixture(t)
	staff, artist, other, third := f.user(true), f.user(false), f.user(false), f.user(false)
	f.sql("INSERT INTO charts.activation VALUES('ng-v1',$1,'test',$1,now())", staff.account)
	f.sql("INSERT INTO charts.series(id,kind,cadence) VALUES($1,'artist','weekly')", artist.account)
	week := func(i int, correct bool) {
		t.Helper()
		var id, edition string
		if err := f.p.QueryRow(t.Context(), `INSERT INTO charts.proposal(series,starts_at,ends_at,version,preparer,checksum,candidates,previous,reason)
 SELECT $1,date_trunc('week',now())+$2::int*interval '7 days',date_trunc('week',now())+($2::int+1)*interval '7 days',
 'ng-v1',$3,gen_random_uuid()::text,'[]',CASE WHEN $4 THEN (SELECT id FROM charts.edition WHERE starts_at=date_trunc('week',now())+$2::int*interval '7 days') END,
 CASE WHEN $4 THEN 'correction' ELSE '' END RETURNING id,coalesce(previous,id)`, artist.account, i, staff.account, correct).Scan(&id, &edition); err != nil {
			t.Fatal(err)
		}
		number, kind := 1, "EditionPublished"
		if !correct {
			f.sql("INSERT INTO charts.edition SELECT id,series,starts_at FROM charts.proposal WHERE id=$1", id)
		} else {
			number, kind = 2, "EditionCorrected"
		}
		f.sql("INSERT INTO charts.revision(id,edition,number,reviewer) VALUES($1,$2,$3,$4)", id, edition, number, other.account)
		subjects := []string{artist.account, other.account, third.account}
		if correct {
			subjects[0], subjects[2] = subjects[2], subjects[0]
		}
		for j, s := range subjects {
			f.sql("INSERT INTO charts.placement VALUES($1,$2,$3,60,ARRAY[$4::uuid])", id, j+1, s, staff.account)
		}
		f.sql("INSERT INTO charts.event(revision,kind) VALUES($1,$2)", id, kind)
	}
	flags := modules.Set{modules.Awards: true, modules.FanAwards: true, modules.Releases: true, modules.Milestones: true}
	replay := func() {
		t.Helper()
		if err := badges.Reconcile(t.Context(), f.p, flags); err != nil {
			t.Fatal(err)
		}
	}
	check := func(n, want int) {
		t.Helper()
		var count int
		if err := f.p.QueryRow(t.Context(), "SELECT count(*) FROM badges.award a JOIN badges.definition d USING(code) WHERE a.subject_id=$1 AND d.number=$2 AND a.revoked_at IS NULL", artist.account, n).Scan(&count); err != nil || count != want {
			t.Fatalf("rule %d got %d want %d err %v", n, count, want, err)
		}
	}
	for i := 1; i <= 3; i++ {
		week(i, false)
	}
	replay()
	replay()
	check(1, 3)
	check(23, 1)
	check(10, 1)
	check(14, 0)
	check(59, 1)
	week(3, true)
	replay()
	replay()
	check(1, 2)
	check(3, 1)
	check(23, 0)
	for i := 4; i <= 16; i++ {
		week(i, false)
	}
	replay()
	check(17, 2)
	check(23, 1)
	var earned int
	if err := f.p.QueryRow(t.Context(), `SELECT count(*) FROM badges.event e JOIN badges.award a ON a.id=e.award WHERE a.subject_id=$1 AND a.code='artist.weekly.triple_champion' AND e.kind='BadgeEarned'`, artist.account).Scan(&earned); err != nil || earned != 1 {
		t.Fatal(earned, err)
	}
}

func TestAwardPrivacy(t *testing.T) {
	f := chartFixture(t)
	owner, fan, staff, second := f.user(false), f.user(false), f.user(true), f.user(true)
	school := f.school(staff)
	artist := f.create(owner, "Award "+random()[:8], school)["artist_id"].(string)
	other := f.create(second, "Other "+random()[:8], school)["artist_id"].(string)
	f.engage(true)
	for _, id := range []string{artist, other} {
		f.call(fan, "PUT", library+"/favourite/artist/"+id, nil, 204)
	}
	f.musicRoutes(true)
	song := f.call(owner, "POST", "/v1/me/songs", jsonMap{"request_id": owner.account}, 201)["id"].(string)
	f.sql("UPDATE music.revision SET metadata=jsonb_build_object('version_type','original') WHERE song=$1", song)
	f.sql("INSERT INTO music.submission(song,num,declaration,state,published_at) VALUES($1,1,'v1','published',now())", song)
	f.sql("INSERT INTO music.review(submission,reviewer,decision,reason) SELECT id,$2,'approve','fixture' FROM music.submission WHERE song=$1", song, staff.account)
	f.sql("UPDATE music.song SET published=1 WHERE id=$1", song)
	f.sql("INSERT INTO engagement.event(actor,action,kind,target,active,eligible) SELECT $1,'save','song',$2,true,true FROM generate_series(1,100)", fan.account, song)
	flags := modules.Set{modules.Collections: true, modules.AwardReview: true, modules.FanAwards: true, modules.Releases: true}
	replay := func() {
		t.Helper()
		if err := badges.Reconcile(t.Context(), f.p, flags); err != nil {
			t.Fatal(err)
		}
	}
	replay()
	r := httpapi.New(slog.New(slog.DiscardHandler), flags.Public())
	badges.Register(r, f.p, identity.Protect(f.p, config.Identity{Key: f.key}), flags)
	f.h = r
	f.call(member{}, "GET", "/v1/me/badges", nil, 401)
	f.call(fan, "GET", "/v1/me/badges/progress", nil, 200)
	if got := f.call(fan, "GET", "/v1/me/badges", nil, 200); got["total"] != float64(2) {
		t.Fatal(got)
	}
	public := "/v1/artists/" + artist + "/badges"
	first := f.call(member{}, "GET", public, nil, 200)
	if first["total"] != float64(1) {
		t.Fatal(first)
	}
	id := first["items"].([]any)[0].(jsonMap)["id"].(string)
	pin := jsonMap{"award_id": id}
	f.call(fan, "PUT", "/v1/me/badges/pins/1", pin, 404)
	f.call(owner, "PUT", "/v1/me/badges/pins/1", pin, 204)
	f.sql("INSERT INTO profiles.privacy VALUES($1,jsonb_build_object('medals',false)) ON CONFLICT(artist_id) DO UPDATE SET settings=excluded.settings", artist)
	f.call(member{}, "GET", public, nil, 404)
	f.call(owner, "GET", "/v1/me/badges", nil, 200)
	f.call(member{}, "GET", "/v1/songs/"+song+"/badges", nil, 200)
	f.sql("UPDATE music.song SET archived=true WHERE id=$1", song)
	f.call(member{}, "GET", "/v1/songs/"+song+"/badges", nil, 404)
	path := "/v1/staff/awards/" + id
	why := jsonMap{"reason": "attribution dispute"}
	f.call(fan, "POST", path+"/revoke", why, 403)
	f.call(staff, "POST", path+"/revoke", why, 204)
	replay()
	f.number(0, "SELECT count(*) FROM badges.pin")
	f.number(0, "SELECT count(*) FROM badges.award WHERE id=$1 AND revoked_at IS NULL", id)
	f.call(staff, "POST", path+"/reconsider", why, 403)
	f.call(second, "POST", path+"/reconsider", why, 204)
	replay()
	f.number(1, "SELECT count(*) FROM badges.award WHERE id=$1 AND revoked_at IS NULL", id)
	f.sql("DELETE FROM identity.session WHERE account_id=$1", fan.account)
	f.sql("DELETE FROM identity.account WHERE id=$1", fan.account)
	f.number(0, "SELECT count(*) FROM badges.award WHERE subject_id=$1", fan.account)
}

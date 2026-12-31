package integration

import (
	"campuscharts/api/internal/analytics"
	"campuscharts/api/internal/config"
	"campuscharts/api/internal/engagement"
	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/modules"
	"log/slog"
	"strings"
	"testing"
)

func TestAnalytics(t *testing.T) {
	f := chartFixture(t)
	owner, co, fan := f.user(false), f.user(false), f.user(false)
	school := f.school(f.user(true))
	f.create(owner, "Artist "+random()[:7], school)
	guest := f.create(co, "Guest "+random()[:7], school)["artist_id"].(string)
	f.musicRoutes(true)
	song := f.call(owner, "POST", "/v1/me/songs", jsonMap{"request_id": fan.account, "metadata": jsonMap{"title": "Harmony", "explicit": false}}, 201)["id"].(string)
	f.sql("INSERT INTO music.credit(song,num,position,role,artist,accepted) VALUES($1,1,8,'featured',$2,true)", song, guest)
	f.sql("INSERT INTO music.submission(song,num,declaration,state,published_at) VALUES($1,1,'v1','published',now()-interval '30 days')", song)
	f.sql("UPDATE music.song SET published=1 WHERE id=$1", song)
	f.engage(true)
	view := jsonMap{"action": "view", "type": "song", "id": song, "surface": "search"}
	f.call(fan, "POST", activity, view, 204)
	f.number(0, "SELECT count(*) FROM analytics.daily WHERE target=$1", song)
	flags := modules.Set{modules.Music: true, modules.Artist: true, modules.SongLikes: true, modules.Views: true, modules.Collect: true, modules.Reports: true, modules.SongReports: true, modules.ExportReports: true, modules.Audience: true, modules.Referrals: true, modules.ProviderReports: true, modules.Analytics: true, modules.YouTube: true, modules.ReleaseReports: true}
	r := httpapi.New(slog.New(slog.DiscardHandler), flags.Public())
	engagement.Register(r, f.p, identity.Protect(f.p, config.Identity{Key: f.key}), flags, f.store)
	analytics.Register(r, identity.Protect(f.p, config.Identity{Key: f.key}), flags)
	f.h = r
	f.call(fan, "POST", activity, view, 204)
	f.call(fan, "POST", activity, view, 204)
	f.call(owner, "POST", activity, view, 204)
	f.number(1, "SELECT count(*) FROM analytics.daily WHERE target=$1 AND surface='search'", song)
	f.call(fan, "PUT", library+"/like/song/"+song, nil, 204)
	f.number(1, "SELECT count(*) FROM analytics.audience a JOIN engagement.event e ON e.id=a.event WHERE target=$1", song)
	base := "/v1/me/analytics"
	path := "/v1/me/songs/" + song + "/analytics?period=7d"
	export := base + "/exports"
	input := jsonMap{"period": "7d", "song_id": song}
	f.call(fan, "GET", base, nil, 404)
	f.call(co, "GET", path, nil, 404)
	f.call(owner, "GET", base+"?period=7m", nil, 422)
	f.call(owner, "GET", base, nil, 200)
	f.call(owner, "POST", export, input, 409)
	f.sql("UPDATE music.credit SET role='primary' WHERE song=$1 AND position=8", song)
	f.sql("UPDATE music.song SET archived=true WHERE id=$1", song)
	f.sql(`INSERT INTO analytics.coverage VALUES(now()-interval '29 days',now(),ARRAY['engagement.views','engagement.song_likes','engagement.saves','engagement.outbound_clicks','integrations.song_links','music.public','engagement.artist_follows','profiles.artist','analytics.referrals','analytics.audience'])`)
	f.sql(`INSERT INTO analytics.daily(actor,kind,target,action,day,provider)
 SELECT $1,'song',$2,CASE WHEN p='' THEN 'view' ELSE 'outbound' END,(now() AT TIME ZONE 'Africa/Lagos')::date-1,p FROM unnest(ARRAY['','youtube','spotify']) p`, fan.account, song)
	f.call(owner, "GET", base+"?period=7d", nil, 200)
	f.call(co, "GET", "/v1/me/songs/"+song+"/provider-stats", nil, 200)
	got := f.call(co, "GET", path, nil, 200)
	metrics := got["current"].(map[string]any)["metrics"].(map[string]any)
	if metrics["openers"] != float64(1) || metrics["opens"] != float64(2) || metrics["referrals"] != nil || metrics["engagement_pct"] != float64(0) {
		t.Fatal(metrics)
	}
	job := export + "/" + f.call(co, "POST", export, input, 201)["id"].(string)
	f.call(owner, "GET", job, nil, 404)
	f.call(co, "GET", job, nil, 200)
	csv := f.send(co, "GET", job+"/download", nil)
	if csv.Code != 200 || strings.Contains(csv.Body.String(), fan.account) || !strings.Contains(csv.Body.String(), "openers") {
		t.Fatal(csv.Code)
	}
	f.sql("UPDATE music.credit SET accepted=false WHERE song=$1 AND position=8", song)
	f.call(co, "GET", job+"/download", nil, 404)
	f.call(co, "GET", path, nil, 404)
	f.sql("UPDATE music.credit SET accepted=true WHERE song=$1 AND position=8", song)
	f.call(co, "GET", job, nil, 404)
	for i := 0; i < 9; i++ {
		f.call(co, "POST", export, input, 201)
	}
	f.call(co, "POST", export, input, 429)
	f.sql("UPDATE analytics.export SET created_at=now()-interval '25 hours' WHERE account=$1", co.account)
	if err := analytics.Cleanup(f.Context(), f.p); err != nil {
		t.Fatal(err)
	}
	f.number(0, "SELECT count(*) FROM analytics.export WHERE account=$1", co.account)
}

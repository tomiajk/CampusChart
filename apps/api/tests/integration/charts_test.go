package integration

import (
	"context"
	"log/slog"
	"testing"
	"time"

	"campuscharts/api/internal/charts"
	"campuscharts/api/internal/config"
	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/modules"
	"campuscharts/api/internal/notifications"
	"campuscharts/api/internal/ranking"
	"campuscharts/api/migrations"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Backdating all observations is safe only in a fresh database owned by
// this test. Keep the shared migration ledger and simulation tests untouched.
func chartFixture(t *testing.T) *fixture {
	f := install(t)
	parent := f.p
	cfg := parent.Config()
	name := "charts_" + random()[:10]
	ident := pgx.Identifier{name}.Sanitize()
	f.sql("CREATE DATABASE " + ident)
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if _, err := parent.Exec(ctx, "DROP DATABASE "+ident); err != nil {
			t.Error(err)
		}
	})
	cfg.ConnConfig.Database = name
	db, err := pgxpool.NewWithConfig(t.Context(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(db.Close)
	if err = migrations.Apply(t.Context(), db, false); err != nil {
		t.Fatal(err)
	}
	f.p = db
	f.routes(true)
	return f
}

func TestChartActivation(t *testing.T) {
	f := chartFixture(t)
	author, reviewer := f.user(true), f.user(true)
	var cutoff time.Time
	if err := f.p.QueryRow(t.Context(), "SELECT clock_timestamp()").Scan(&cutoff); err != nil {
		t.Fatal(err)
	}
	f.rankingRoutes(true, true)
	simulation := f.call(author, "POST", runs, jsonMap{"request_id": author.account, "start": cutoff.UTC().Add(time.Hour).Format("2006") + "-01-01", "cadence": "yearly", "cutoff": cutoff}, 202)
	r := httpapi.New(slog.New(slog.DiscardHandler), nil)
	charts.Register(r, f.p, identity.Protect(f.p, config.Identity{Key: f.key}), modules.Set{modules.ChartPublish: true, modules.RankingCompute: true})
	f.h = r
	path := "/v1/staff/chart-activations"
	body := jsonMap{"simulation": simulation["id"]}
	f.call(reviewer, "POST", path, body, 409)
	if err := ranking.Process(t.Context(), f.p); err != nil {
		t.Fatal(err)
	}
	f.call(author, "POST", path, body, 409)
	f.call(reviewer, "POST", path, body, 201)
	f.call(reviewer, "POST", path, body, 409)
	f.call(member{}, "GET", "/v1/charts", nil, 404)
}

func TestChartPublication(t *testing.T) {
	f := chartFixture(t)
	author, reviewer, fan := f.user(true), f.user(true), f.user(false)
	school := f.school(author)
	var target string
	for range 3 {
		f.routes(true)
		lead := f.user(false)
		target = f.create(lead, "Artist "+random()[:8], school)["artist_id"].(string)
		f.musicRoutes(true)
		song := f.call(lead, "POST", "/v1/me/songs", jsonMap{"request_id": lead.account}, 201)["id"].(string)
		f.sql("INSERT INTO music.submission(song,num,declaration,state,published_at) VALUES($1,1,'v1','published',now())", song)
		f.sql("INSERT INTO music.review(submission,reviewer,decision,reason) SELECT id,$2,'approve','fixture' FROM music.submission WHERE song=$1", song, author.account)
		f.sql("UPDATE music.song SET published=1 WHERE id=$1", song)
		for range 6 {
			f.sql("INSERT INTO engagement.event(actor,action,kind,target,active,artist,eligible) VALUES($1,'follow','artist',$2,true,$2::text::uuid,true)", f.user(false).account, target)
		}
	}
	f.sql(`UPDATE ranking.coverage SET since='2026-01-01';
 UPDATE membership.period SET starts_at='2026-01-06';
 UPDATE music.submission SET published_at='2026-01-06';
 UPDATE music.review SET decided_at='2026-01-06';
 UPDATE ranking.status SET effective_at='2026-01-06';
 UPDATE engagement.event SET occurred_at='2026-01-07'`)
	routes := func(enabled bool) {
		flags := modules.Set{modules.ChartPublish: enabled, modules.RankingCompute: true, modules.ChartCurrent: true, modules.ChartHistory: true}
		r := httpapi.New(slog.New(slog.DiscardHandler), flags.Public())
		charts.Register(r, f.p, identity.Protect(f.p, config.Identity{Key: f.key}), flags)
		f.h = r
	}
	routes(true)
	const path = "/v1/staff/editions"
	body := jsonMap{"kind": "artist", "cadence": "weekly", "institution": school, "start": "2026-01-05"}
	f.call(fan, "POST", path, body, 403)
	f.call(author, "POST", path, body, 409)
	f.sql("INSERT INTO charts.activation VALUES('ng-v1',$1,'fixture',$2,'2026-01-01')", fan.account, reviewer.account)
	p := f.call(author, "POST", path, body, 200)
	id := p["id"].(string)
	f.call(reviewer, "GET", path+"/"+id, nil, 200)
	page := "/v1/editions/" + id
	f.call(member{}, "GET", page, nil, 404)
	url := path + "/" + id + "/publish"
	approve := jsonMap{"checksum": p["checksum"]}
	f.call(author, "POST", url, approve, 403)
	f.call(reviewer, "POST", url, jsonMap{"checksum": "stale"}, 409)
	// Fail the last statement to prove no partial edition escapes.
	f.sql("ALTER TABLE charts.event ADD CONSTRAINT fail_test CHECK(false)")
	f.call(reviewer, "POST", url, approve, 503)
	f.call(member{}, "GET", page, nil, 404)
	f.sql("ALTER TABLE charts.event DROP CONSTRAINT fail_test")
	other := f.user(true)
	codes := make(chan int, 2)
	for _, staff := range []member{reviewer, other} {
		go func() { codes <- f.send(staff, "POST", url, approve).Code }()
	}
	firstCode, secondCode := <-codes, <-codes
	if min(firstCode, secondCode) != 200 || max(firstCode, secondCode) != 201 {
		t.Fatal(firstCode, secondCode)
	}
	f.call(reviewer, "POST", url, approve, 200)
	f.call(author, "POST", path, body, 409)
	f.call(member{}, "GET", "/v1/charts", nil, 200)
	f.call(member{}, "GET", "/v1/charts/"+p["series"].(string)+"/editions", nil, 200)
	deliver := func() {
		t.Helper()
		if err := notifications.Run(t.Context(), f.p, modules.Set{modules.NoticeDelivery: true, modules.NoticeCharts: true}, config.NoticeSink{}); err != nil {
			t.Fatal(err)
		}
	}
	deliver()
	f.number(3, "SELECT count(*) FROM notifications.notice WHERE topic='charts' AND target=$1", id)
	first := f.call(member{}, "GET", page, nil, 200)
	if len(first["entries"].([]any)) != 3 {
		t.Fatal(first)
	}
	f.sql(`INSERT INTO ranking.decision(kind,subject,state,reviewer,evidence)
 SELECT 'event',min(id)::text,'ineligible',$2,'test' FROM engagement.event WHERE target=$1`, target, reviewer.account)
	body["previous"] = id
	body["reason"] = "Duplicate support excluded"
	fix := f.call(author, "POST", path, body, 200)
	f.call(reviewer, "POST", path+"/"+fix["id"].(string)+"/publish", jsonMap{"checksum": fix["checksum"]}, 201)
	routes(false)
	f.call(author, "POST", path, body, 404)
	corrected := f.call(member{}, "GET", page, nil, 200)
	if corrected["edition"].(jsonMap)["number"] != float64(2) {
		t.Fatal(corrected)
	}
	deliver()
	deliver()
	f.number(3, "SELECT count(*) FROM notifications.notice WHERE topic='corrections' AND target=$1", id)
	f.number(3, "SELECT count(*) FROM notifications.chart_context WHERE corrected")
	var deliveries int
	if err := f.p.QueryRow(t.Context(), "SELECT count(*) FROM charts.delivery_v1 WHERE event_kind='AwardReconciliationRequested' AND previous=$1", id).Scan(&deliveries); err != nil || deliveries != 3 {
		t.Fatal(deliveries, err)
	}
	var count int
	if err := f.p.QueryRow(t.Context(), "SELECT count(*) FROM charts.event").Scan(&count); err != nil || count != 3 {
		t.Fatal(count, err)
	}
}

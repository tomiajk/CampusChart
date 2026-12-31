package moderation

import (
	"testing"
	"time"
)

func TestModerationLimits(t *testing.T) {
	if appealDays("weekly") != 7 || appealDays("monthly") != 14 || appealDays("yearly") != 30 {
		t.Fatal("chart deadline")
	}
	friday := time.Date(2026, 12, 18, 12, 0, 0, 0, time.UTC)
	triage, action := deadlines(friday, 3)
	if triage.Weekday() != time.Monday || action.Weekday() != time.Wednesday {
		t.Fatal(triage, action)
	}
	if remedy("chart", "remove", 0) || remedy("account", "suspend", 48) || !remedy("link", "hold", 24) {
		t.Fatal("unsafe scope")
	}
	if _, p := classify("threats"); p != 1 {
		t.Fatal(p)
	}
}

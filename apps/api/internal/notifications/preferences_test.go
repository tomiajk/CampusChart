package notifications

import (
	"testing"
	"time"
)

func TestNoticeHours(t *testing.T) {
	s := defaults()
	for _, tc := range []struct{ hour, delay int }{{20, 0}, {21, 9}, {23, 7}, {5, 1}, {6, 0}} {
		now := time.Date(2026, 12, 20, tc.hour, 0, 0, 0, time.UTC)
		if got := s.nextAllowed(now).Sub(now); got != time.Duration(tc.delay)*time.Hour {
			t.Fatal(tc, got)
		}
	}
	s.Digest = "weekly"
	due := s.digestTime(time.Date(2026, 12, 20, 23, 0, 0, 0, time.UTC))
	if due.Weekday() != time.Monday || due.Hour() != 18 {
		t.Fatal(due)
	}
	s.Inbox["account.security"] = false
	if s.valid() {
		t.Fatal("security mute accepted")
	}
}

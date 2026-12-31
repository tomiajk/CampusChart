// Package notifications owns private inboxes and optional notification jobs.
// Mandatory security email stays with M01, independent of these switches.
package notifications

import (
	"context"
	"encoding/json"
	"errors"
	"regexp"
	"slices"
	"time"
	_ "time/tzdata"

	"github.com/jackc/pgx/v5"
)

var uuid = regexp.MustCompile("^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$")

type settings struct {
	Version int64             `json:"version"`
	Zone    string            `json:"timezone"`
	Start   int               `json:"quiet_start"`
	End     int               `json:"quiet_end"`
	Pause   *time.Time        `json:"pause_until"`
	Digest  string            `json:"digest"`
	Inbox   map[string]bool   `json:"inbox"`
	Email   map[string]bool   `json:"email"`
	Follows map[string]string `json:"follows"`
}

func defaults() settings {
	return settings{Zone: "Africa/Lagos", Start: 22, End: 7, Digest: "immediate", Inbox: map[string]bool{}, Email: map[string]bool{}, Follows: map[string]string{}}
}

func topicAllowed(key string) bool {
	switch key {
	case "account.account", "fan.charts", "artist.charts", "fan.awards", "artist.awards", "fan.releases", "artist.submissions", "artist.collaborations", "artist.integrations", "artist.reminders", "artist.corrections", "fan.corrections":
		return true
	}
	return false
}

func (s settings) valid() bool {
	if s.Zone == "" || s.Zone == "Local" || s.Start < 0 || s.Start > 23 || s.End < 0 || s.End > 23 || !slices.Contains([]string{"immediate", "daily", "weekly"}, s.Digest) {
		return false
	}
	if _, err := time.LoadLocation(s.Zone); err != nil {
		return false
	}
	for _, m := range []map[string]bool{s.Inbox, s.Email} {
		for k := range m {
			if !topicAllowed(k) {
				return false
			}
		}
	}
	for k, v := range s.Follows {
		if !uuid.MatchString(k) || !slices.Contains([]string{"important", "all", "music", "achievements", "muted"}, v) {
			return false
		}
	}
	return true
}

type preferenceEdit struct {
	Version *int64            `json:"version"`
	Reset   bool              `json:"reset"`
	Zone    *string           `json:"timezone"`
	Start   *int              `json:"quiet_start"`
	End     *int              `json:"quiet_end"`
	Pause   *time.Time        `json:"pause_until"`
	Resume  bool              `json:"resume"`
	Digest  *string           `json:"digest"`
	Inbox   map[string]bool   `json:"inbox"`
	Email   map[string]bool   `json:"email"`
	Follows map[string]string `json:"follows"`
}

// Owner authentication already locked this account. The version protects
// against a stale settings screen from another device, even after a reset.
func preferences(ctx context.Context, tx pgx.Tx, account string, p *preferenceEdit) (int, any, error) {
	s := defaults()
	err := tx.QueryRow(ctx, "SELECT settings FROM notifications.preference WHERE account=$1 ORDER BY version DESC LIMIT 1", account).Scan(&s)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return 0, nil, err
	}
	if p == nil {
		return 200, s, nil
	}
	if p.Version == nil {
		return 422, nil, nil
	}
	if *p.Version != s.Version {
		return 409, nil, nil
	}
	if p.Reset {
		s = defaults()
	} else {
		if p.Zone != nil {
			s.Zone = *p.Zone
		}
		if p.Start != nil {
			s.Start = *p.Start
		}
		if p.End != nil {
			s.End = *p.End
		}
		if p.Digest != nil {
			s.Digest = *p.Digest
		}
		if p.Pause != nil {
			s.Pause = p.Pause
		}
		if p.Resume {
			s.Pause = nil
		}
		for k, v := range p.Inbox {
			s.Inbox[k] = v
		}
		for k, v := range p.Email {
			s.Email[k] = v
		}
		for k, v := range p.Follows {
			s.Follows[k] = v
		}
	}
	if !s.valid() {
		return 422, nil, nil
	}
	s.Version = *p.Version + 1
	_, err = tx.Exec(ctx, "INSERT INTO notifications.preference(account,version,settings) VALUES($1,$2,$3)", account, s.Version, s)
	return 200, s, err
}

// Use civil time rather than a fixed UTC offset. Equal hours disable quiet
// time. A cross-midnight interval spans two local dates.
func (s settings) nextAllowed(now time.Time) time.Time {
	loc, err := time.LoadLocation(s.Zone)
	if err != nil {
		return now.Add(time.Hour)
	}
	local := now.In(loc)
	h := local.Hour()
	inside := s.Start < s.End && h >= s.Start && h < s.End || s.Start > s.End && (h >= s.Start || h < s.End)
	if !inside {
		return now
	}
	day := local.Day()
	if h >= s.Start && s.Start > s.End {
		day++
	}
	return time.Date(local.Year(), local.Month(), day, s.End, 0, 0, 0, loc)
}

type object map[string]any
type raw = json.RawMessage

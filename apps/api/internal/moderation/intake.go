package moderation

import (
	"net/mail"
	"strings"
	"time"
	"unicode/utf8"

	"campuscharts/api/internal/modules"
)

type rights struct {
	Authority   string `json:"authority"`
	Work        string `json:"work"`
	Basis       string `json:"basis"`
	Remedy      string `json:"remedy"`
	Declaration bool   `json:"declaration"`
}
type complaint struct {
	Kind        string  `json:"kind"`
	Target      string  `json:"target"`
	Category    string  `json:"category"`
	Explanation string  `json:"explanation"`
	Reference   string  `json:"reference"`
	Contact     string  `json:"contact"`
	Rights      *rights `json:"rights"`
}

func valid(s string, max int) bool {
	return strings.TrimSpace(s) != "" && !strings.ContainsRune(s, 0) && utf8.RuneCountInString(s) <= max
}

func classify(category string) (string, int) {
	switch category {
	case "threats", "privacy", "compromise":
		return "safety", 1
	case "harassment", "hate":
		return "safety", 2
	case "rights":
		return "rights", 2
	case "manipulation", "scam":
		return "integrity", 2
	case "misconduct":
		return "conduct", 2
	case "impersonation":
		return "general", 2
	case "affiliation", "credits", "link", "duplicate", "explicit", "artwork", "spam", "other":
		return "general", 3
	case "metadata":
		return "general", 4
	}
	return "", 0
}

func deadlines(t time.Time, p int) (time.Time, time.Time) {
	switch p {
	case 1:
		return t.Add(15 * time.Minute), t.Add(time.Hour)
	case 2:
		return t.Add(4 * time.Hour), t.Add(24 * time.Hour)
	case 3:
		return workdays(t, 1), workdays(t, 3)
	default:
		return workdays(t, 2), workdays(t, 5)
	}
}

// Resolve identifiers without using discovery visibility or the caller's
// block list. Snapshot affected accounts from domain records, never input.
func (o operation) resolve(in complaint) (string, []string, error) {
	var q string
	switch in.Kind {
	case "artist", "institution":
		q = "SELECT o.version::text,ARRAY[o.account_id::text] FROM profiles.artist a JOIN profiles.owner o USING(account_id) WHERE a.id::text=$1"
	case "account":
		q = "SELECT version::text,ARRAY[account_id::text] FROM profiles.owner WHERE account_id::text=$1"
	case "song", "credit", "artwork":
		q = `SELECT s.published::text,array_agg(DISTINCT a.account_id::text) FROM music.song s
 JOIN music.credit c ON (s.id,s.published)=(c.song,c.num) JOIN profiles.artist a ON a.id=c.artist
 WHERE s.id::text=$1 AND c.accepted AND c.role='primary' GROUP BY s.published`
	case "link":
		q = "SELECT l.version::text,ARRAY[a.account_id::text] FROM integrations.claim l JOIN music.song s ON s.id=l.song JOIN profiles.artist a ON a.id=s.artist WHERE l.id::text=$1"
	case "chart":
		q = "SELECT revision::text,ARRAY[]::text[] FROM charts.official WHERE id::text=$1"
	case "award":
		q = `SELECT coalesce(b.revision::text,b.earned_at::text),array_remove(ARRAY[coalesce(a.account_id::text,CASE WHEN b.subject='fan' THEN b.subject_id::text END)],NULL)
 FROM badges.award b LEFT JOIN music.song s ON b.subject='song' AND s.id=b.subject_id
 LEFT JOIN profiles.artist a ON a.id=coalesce(s.artist,b.subject_id) WHERE b.id::text=$1`
	case "location":
		return "external", []string{}, nil
	default:
		return "", nil, nil
	}
	var rev string
	var parties []string
	err := o.row(q, in.Target).Scan(&rev, &parties)
	return rev, parties, err
}

func (o operation) intake(in complaint, guest bool) (int, any, error) {
	queue, p := classify(in.Category)
	if queue == "" || !valid(in.Explanation, 2000) || !valid(in.Target, 500) || strings.ContainsRune(in.Reference, 0) || utf8.RuneCountInString(in.Reference) > 500 {
		return 422, nil, nil
	}
	if guest && in.Kind != "location" || in.Kind == "location" && queue != "rights" && queue != "safety" {
		return 422, nil, nil
	}
	if in.Reference != "" && !o.flags[modules.Evidence] {
		return 404, nil, nil
	}
	if in.Contact != "" {
		a, err := mail.ParseAddress(in.Contact)
		if err != nil || a.Address != in.Contact || len(in.Contact) > 254 {
			return 422, nil, nil
		}
	}
	if queue == "rights" {
		if !o.flags[modules.Rights] {
			return 404, nil, nil
		}
		x := in.Rights
		if x == nil || in.Contact == "" || !x.Declaration || !valid(x.Authority, 500) || !valid(x.Work, 500) || !valid(x.Basis, 500) || !valid(x.Remedy, 500) {
			return 422, nil, nil
		}
	} else if in.Rights != nil {
		return 422, nil, nil
	}
	if !guest {
		var count int
		if err := o.row("SELECT count(*) FROM moderation.report r JOIN moderation.ticket t ON t.id=r.ticket WHERE reporter=$1 AND r.created_at>now()-interval '1 hour' AND (priority=1)=$2", o.ID, p == 1).Scan(&count); err != nil {
			return 0, nil, err
		}
		if count >= 10 {
			return 429, nil, nil
		}
	}
	rev, parties, err := o.resolve(in)
	if err != nil || rev == "" {
		return 422, nil, err
	}
	triage, action := deadlines(time.Now(), p)
	var ticket, id string
	// The partial unique index serializes competing reporters. Updating only
	// the key preserves assignment, deadlines and the current investigation.
	err = o.row(`INSERT INTO moderation.ticket(kind,target,revision,category,queue,priority,triage_due,action_due,due)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$7)
 ON CONFLICT(kind,target,revision,category) WHERE finalized IS NULL AND NOT appeal_track DO UPDATE SET kind=excluded.kind RETURNING id::text`,
		in.Kind, in.Target, rev, in.Category, queue, p, triage, action).Scan(&ticket)
	if err != nil {
		return 0, nil, err
	}
	if err = o.exec("INSERT INTO moderation.party SELECT $1,x::uuid FROM unnest($2::text[]) x ON CONFLICT DO NOTHING", ticket, parties); err != nil {
		return 0, nil, err
	}
	if err = o.exec("INSERT INTO moderation.history(ticket,version,state,due) VALUES($1,1,'received',$2) ON CONFLICT DO NOTHING", ticket, triage); err != nil {
		return 0, nil, err
	}
	err = o.row(`INSERT INTO moderation.report(ticket,reporter,explanation,reference,contact,rights)
 VALUES($1,nullif($2,'')::uuid,$3,nullif($4,''),nullif($5,''),$6) RETURNING id::text`, ticket, o.ID, in.Explanation, in.Reference, in.Contact, in.Rights).Scan(&id)
	out := object{"id": id, "state": "received"}
	if !guest {
		out["status_url"] = "/v1/me/reports/" + id
	}
	return 201, out, err
}

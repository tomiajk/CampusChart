package moderation

import (
	"encoding/json"
	"fmt"
	"time"

	"campuscharts/api/internal/modules"
)

type command struct {
	Version int64  `json:"version"`
	Action  string `json:"action"`
	Reason  string `json:"reason"`
	Hours   int    `json:"hours"`
}
type ticket struct {
	id, kind, target, revision, state, assigned, category string
	version                                               int64
	deadline                                              time.Time
}

// Access is checked after locking the case so a waiting reviewer sees the
// winning version and any new conflict. Read access is audited separately.
func (o operation) staff(op, id string, c command) (int, any, error) {
	if !o.Staff || !o.Fresh {
		return 403, nil, nil
	}
	var data json.RawMessage
	if op == "queue" {
		err := o.row(`SELECT jsonb_build_object('items',coalesce(jsonb_agg(x),'[]')) FROM (
 SELECT id,kind,category,queue,priority,state,version,due,due<now() overdue,
 EXISTS(SELECT FROM moderation.escalation e WHERE e.ticket=t.id AND e.version=t.version) escalated
 FROM moderation.allowed t WHERE reviewer=$1
 AND (queue<>'rights' OR $2) AND (queue<>'integrity' OR $3)
 AND (finalized IS NULL OR EXISTS(SELECT FROM moderation.sanction s JOIN moderation.decision d ON d.id=s.decision
 WHERE d.ticket=t.id AND s.released_at IS NULL))
 ORDER BY priority,due,id LIMIT 100)x`, o.ID, o.flags[modules.Rights], o.flags[modules.Integrity]).Scan(&data)
		return 200, data, err
	}
	var t ticket
	err := o.row("SELECT id::text,kind,target,revision,state,coalesce(assigned::text,''),category,version,action_due FROM moderation.ticket WHERE id::text=$1 FOR UPDATE", id).Scan(&t.id, &t.kind, &t.target, &t.revision, &t.state, &t.assigned, &t.category, &t.version, &t.deadline)
	if err != nil {
		return 0, nil, err
	}
	var ok bool
	err = o.row(`SELECT EXISTS(SELECT FROM moderation.allowed WHERE id=$1 AND reviewer=$2
 AND (queue<>'rights' OR $3) AND (queue<>'integrity' OR $4))`, id, o.ID, o.flags[modules.Rights], o.flags[modules.Integrity]).Scan(&ok)
	if err != nil || !ok {
		return 403, nil, err
	}
	if op == "detail" {
		if err = o.exec("INSERT INTO moderation.access_log(ticket,actor) VALUES($1,$2)", id, o.ID); err != nil {
			return 0, nil, err
		}
		err = o.row(`SELECT jsonb_build_object('id',id,'version',version,'kind',kind,'target',target,'revision',revision,'category',category,'state',state,'due',due,
 'assigned_to_me',assigned=$2,
 'reports',(SELECT jsonb_agg(jsonb_build_object('explanation',explanation,'reference',CASE WHEN $3 THEN reference END,'rights',rights,'contact',CASE WHEN queue IN ('rights','safety') THEN contact END)) FROM moderation.report WHERE ticket=t.id),
 'responses',(SELECT jsonb_agg(jsonb_build_object('explanation',explanation,'reference',CASE WHEN $3 THEN reference END,'at',received_at)) FROM moderation.response WHERE ticket=t.id),
 'history',(SELECT jsonb_agg(jsonb_build_object('state',state,'reason',reason,'at',occurred_at) ORDER BY version) FROM moderation.history WHERE ticket=t.id),
 'decisions',(SELECT jsonb_agg(jsonb_build_object('action',d.action,'hours',d.hours,'issued',d.issued,'appeal',a.explanation,'reference',CASE WHEN $3 THEN a.reference END) ORDER BY d.version) FROM moderation.decision d LEFT JOIN moderation.appeal a ON a.decision=d.id WHERE d.ticket=t.id))
 FROM moderation.ticket t WHERE id=$1`, id, o.ID, o.flags[modules.Evidence]).Scan(&data)
		return 200, data, err
	}
	if c.Version != t.version {
		return 409, nil, nil
	}
	if !valid(c.Reason, 1000) {
		return 422, nil, nil
	}
	if op == "decide" {
		return o.decide(t, c)
	}
	if c.Hours != 0 {
		return 422, nil, nil
	}
	next := ""
	due := t.deadline
	switch c.Action {
	case "triage":
		if t.state == "received" {
			next = "triaged"
		}
	case "assign":
		if t.state == "triaged" || t.state == "appealed" {
			next = "assigned"
			t.assigned = o.ID
		}
	case "investigate":
		if t.assigned == o.ID && (t.state == "assigned" || t.state == "awaiting") {
			next = "investigating"
		}
	case "request_info":
		if t.assigned == o.ID && t.state == "investigating" {
			next = "awaiting"
			due = time.Now().AddDate(0, 0, 7)
		}
	case "extend":
		if t.assigned == o.ID && t.state == "awaiting" {
			next = "awaiting"
			if err = o.row("SELECT greatest(due,now())+interval '7 days' FROM moderation.ticket WHERE id=$1", id).Scan(&due); err != nil {
				return 0, nil, err
			}
		}
	case "reject_proposal":
		if t.state == "pending_approval" {
			next = "triaged"
			t.assigned = ""
		}
	case "recuse":
		if t.assigned == o.ID && (t.state == "assigned" || t.state == "investigating" || t.state == "awaiting") {
			next = "triaged"
			t.assigned = ""
		}
	default:
		return 422, nil, nil
	}
	if next == "" {
		return 409, nil, nil
	}
	return o.move(t, next, c.Reason, due)
}

func (o operation) move(t ticket, state, reason string, due time.Time) (int, any, error) {
	err := o.exec(`WITH changed AS (UPDATE moderation.ticket SET version=version+1,state=$2,
 assigned=nullif($3,'')::uuid,due=$4,finalized=CASE WHEN $2 IN ('resolved','dismissed','closed') THEN now() END
 WHERE id=$1 RETURNING id,version,state,due)
 INSERT INTO moderation.history(ticket,version,state,due,actor,reason) SELECT id,version,state,due,$5,$6 FROM changed`,
		t.id, state, t.assigned, due, o.ID, reason)
	if err == nil && state == "awaiting" && o.flags[modules.Inbox] {
		err = o.exec(`INSERT INTO notifications.notice(account,role,topic,source,template,priority,target_type,occurred_at,group_key)
 SELECT account,'account','account','request:'||$1::text||':'||$2::text,'case_update',2,'moderation',now(),'request:'||$1::text
 FROM (SELECT account FROM moderation.party WHERE ticket::text=$1 UNION SELECT reporter FROM moderation.report WHERE ticket::text=$1 AND reporter IS NOT NULL) recipients ON CONFLICT DO NOTHING`, t.id, fmt.Sprint(t.version+1))
	}
	return 200, object{"id": t.id, "state": state, "version": t.version + 1}, err
}

// Sanctions are intentionally limited to resources with a reversible
// enforcement path. Corrections to immutable history go to domain review.
func remedy(kind, action string, hours int) bool {
	switch action {
	case "dismiss", "warn", "correct", "refer", "uphold", "overturn", "remand", "amend":
		return hours == 0
	case "remove":
		return hours == 0 && (kind == "song" || kind == "link")
	case "hold":
		return (kind == "song" || kind == "link") && (hours == 24 || hours == 168 || hours == 720)
	case "suspend":
		return (kind == "artist" || kind == "account") && (hours == 24 || hours == 168 || hours == 720)
	}
	return false
}

func (o operation) decide(t ticket, c command) (int, any, error) {
	var appealID, decision string
	err := o.row(`SELECT coalesce((SELECT a.id::text FROM moderation.appeal a JOIN moderation.decision d ON d.id=a.decision
 WHERE d.ticket=$1 AND a.outcome IS NULL),'')`, t.id).Scan(&appealID)
	if err != nil {
		return 0, nil, err
	}
	// A term reaching review time raises an escalation, never an automatic
	// reinstatement. A scoped reviewer can explicitly clear this case alone.
	if c.Action == "release" && (t.state == "resolved" || t.state == "closed") {
		if c.Hours != 0 {
			return 422, nil, nil
		}
		var active bool
		if err = o.row(`SELECT EXISTS(SELECT FROM moderation.sanction s JOIN moderation.decision d ON d.id=s.decision
 WHERE d.ticket=$1 AND s.released_at IS NULL)`, t.id).Scan(&active); err != nil || !active {
			return 409, nil, err
		}
		err = o.row(`INSERT INTO moderation.decision(ticket,version,reviewer,action,hours,reason)
 VALUES($1,$2,$3,'release',0,$4) RETURNING id::text`, t.id, t.version+1, o.ID, c.Reason).Scan(&decision)
		if err != nil {
			return 0, nil, err
		}
	} else if t.state == "pending_approval" {
		if o.Confirm != nil && !o.flags[modules.StaffApprovals] {
			return 403, nil, nil
		}
		if c.Action != "approve" || c.Hours != 0 {
			return 409, nil, nil
		}
		err = o.row(`UPDATE moderation.decision SET approver=$2 WHERE ticket=$1 AND version=$3 AND reviewer<>$2 AND issued IS NULL
 AND EXISTS(SELECT FROM moderation.history h WHERE h.ticket=$1 AND h.version=$3 AND h.occurred_at>now()-interval '24 hours')
 AND (nullif(current_setting('staff.reviewer',true),'') IS NULL OR EXISTS(
 SELECT FROM staff.live l JOIN moderation.ticket t ON t.id=$1 WHERE l.account=moderation.decision.reviewer
 AND (l.scope='*' OR l.scope=t.id::text) AND l.role=CASE WHEN t.appeal_track THEN 'appeals' WHEN t.queue='rights' THEN 'rights' WHEN t.queue='integrity' THEN 'integrity' ELSE 'moderator' END))
 RETURNING id::text,action,hours`, t.id, o.ID, t.version).Scan(&decision, &c.Action, &c.Hours)
		if err != nil {
			return 0, nil, err
		}
	} else {
		if t.state != "investigating" {
			return 409, nil, nil
		}
		if t.assigned != o.ID {
			return 403, nil, nil
		}
		isAppeal := c.Action == "uphold" || c.Action == "overturn" || c.Action == "amend" || c.Action == "remand"
		if isAppeal != (appealID != "") || !remedy(t.kind, c.Action, c.Hours) {
			return 422, nil, nil
		}
		err = o.row(`INSERT INTO moderation.decision(ticket,version,reviewer,action,hours,reason)
 VALUES($1,$2,$3,$4,$5,$6) RETURNING id::text`, t.id, t.version+1, o.ID, c.Action, c.Hours, c.Reason).Scan(&decision)
		if err != nil {
			return 0, nil, err
		}
		if c.Action == "remove" || c.Hours > 24 || c.Action == "suspend" || c.Action == "hold" && t.category != "threats" && t.category != "privacy" && t.category != "compromise" {
			return o.move(t, "pending_approval", c.Reason, t.deadline)
		}
	}
	// Never apply a restriction to an edited target without a fresh review.
	if c.Action == "remove" || c.Action == "hold" || c.Action == "suspend" {
		rev, _, e := o.resolve(complaint{Kind: t.kind, Target: t.target})
		if e != nil || rev != t.revision {
			return 409, nil, e
		}
	}
	if err = o.issue(t, c, decision, appealID); err != nil {
		return 0, nil, err
	}
	state := "resolved"
	if c.Action == "dismiss" {
		state = "dismissed"
	}
	if appealID != "" || c.Action == "release" && t.state == "closed" {
		state = "closed"
	}
	if c.Action == "remand" {
		state = "triaged"
		t.assigned = ""
	}
	return o.move(t, state, c.Reason, time.Now().AddDate(0, 0, 14))
}

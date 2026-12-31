package moderation

import (
	"campuscharts/api/internal/modules"
	"encoding/json"
	"time"
)

type response struct {
	Explanation string `json:"explanation"`
	Reference   string `json:"reference"`
	Version     int64  `json:"version"`
}

// A shared lock prevents a late response from landing after a decision.
// The primary key limits each participant to one response per request.
func (o operation) respond(id string, r response) (int, any, error) {
	if !valid(r.Explanation, 2000) || r.Version < 1 || r.Reference != "" && !valid(r.Reference, 500) {
		return 422, nil, nil
	}
	if r.Reference != "" && !o.flags[modules.Evidence] {
		return 404, nil, nil
	}
	var open bool
	err := o.row(`SELECT state='awaiting' AND version=$3 AND due>now() FROM moderation.ticket t WHERE id::text=$1 AND
 (EXISTS(SELECT FROM moderation.party WHERE ticket=t.id AND account=$2)
 OR EXISTS(SELECT FROM moderation.report WHERE ticket=t.id AND reporter=$2)) FOR SHARE`, id, o.ID, r.Version).Scan(&open)
	if err != nil || !open {
		return 409, nil, err
	}
	err = o.exec("INSERT INTO moderation.response(ticket,version,account,explanation,reference) VALUES($1,$2,$3,$4,nullif($5,''))", id, r.Version, o.ID, r.Explanation, r.Reference)
	return 204, nil, err
}

type appeal struct {
	Source      string `json:"source"`
	Decision    string `json:"decision_id"`
	Explanation string `json:"explanation"`
	Reference   string `json:"reference"`
}

// The receiver sees a rule and a fixed action description. Internal reasons,
// contacts, references and reviewer identities never cross this boundary.
func (o operation) private(op, id string) (int, any, error) {
	var data json.RawMessage
	var err error
	switch op {
	case "receipt":
		err = o.row(`SELECT jsonb_build_object('id',r.id,'state',t.state,'category',t.category,'created_at',r.created_at,'request',CASE WHEN t.state='awaiting' THEN jsonb_build_object('id',t.id,'version',t.version,'due',t.due) END)
 FROM moderation.report r JOIN moderation.ticket t ON t.id=r.ticket
 WHERE r.id::text=$1 AND reporter=$2`, id, o.ID).Scan(&data)
	case "status":
		err = o.row(`SELECT jsonb_build_object('id',a.id,'decision_id',a.decision,'state',t.state,'outcome',x.action,'created_at',a.created_at)
 FROM moderation.appeal a JOIN moderation.decision d ON d.id=a.decision JOIN moderation.ticket t ON t.id=d.ticket
 LEFT JOIN moderation.decision x ON x.id=a.outcome WHERE a.id::text=$1 AND a.appellant=$2`, id, o.ID).Scan(&data)
	default:
		err = o.row(`SELECT jsonb_build_object('requests',coalesce((SELECT jsonb_agg(jsonb_build_object('id',t.id,'category',category,'kind',kind,'target',target,'version',version,'due',due)) FROM moderation.ticket t JOIN moderation.party p ON p.ticket=t.id WHERE account=$1 AND state='awaiting'),'[]'),'items',coalesce(jsonb_agg(x),'[]')) FROM (
 SELECT d.id,d.action,d.hours,d.issued,d.appeal_until,t.kind,t.target,t.revision,t.category,t.state,
 (s.decision IS NOT NULL AND s.released_at IS NULL) restricted,s.review_at
 FROM moderation.party p JOIN moderation.ticket t ON t.id=p.ticket JOIN moderation.decision d ON d.ticket=t.id
 LEFT JOIN moderation.sanction s ON s.decision=d.id
 WHERE p.account=$1 AND d.issued IS NOT NULL AND d.action NOT IN ('dismiss','original')
 ORDER BY d.issued DESC LIMIT 100)x`, o.ID).Scan(&data)
	}
	return 200, data, err
}

func (o operation) appeal(a appeal) (int, any, error) {
	if !valid(a.Explanation, 2000) || !valid(a.Decision, 64) || a.Reference != "" && !valid(a.Reference, 500) {
		return 422, nil, nil
	}
	if a.Reference != "" && !o.flags[modules.Evidence] {
		return 404, nil, nil
	}
	if a.Source != "" && a.Source != "moderation" {
		decision, code, err := o.origin(a)
		if err != nil || code != 0 {
			return code, nil, err
		}
		a.Decision = decision
	}
	var t ticket
	var open bool
	err := o.row(`SELECT t.id::text,t.version,t.state,d.appeal_until>now() FROM moderation.decision d
 JOIN moderation.ticket t ON t.id=d.ticket JOIN moderation.party p ON p.ticket=t.id
 WHERE d.id::text=$1 AND p.account=$2 AND d.issued IS NOT NULL AND d.appeal_until IS NOT NULL FOR UPDATE OF t`, a.Decision, o.ID).Scan(&t.id, &t.version, &t.state, &open)
	if err != nil {
		return 0, nil, err
	}
	if !open || t.state != "resolved" {
		return 409, nil, nil
	}
	var id string
	err = o.row(`INSERT INTO moderation.appeal(decision,appellant,explanation,reference)
 VALUES($1,$2,$3,nullif($4,'')) RETURNING id::text`, a.Decision, o.ID, a.Explanation, a.Reference).Scan(&id)
	if err != nil {
		return 0, nil, err
	}
	deadline := workdays(time.Now(), 7)
	if err = o.exec("UPDATE moderation.ticket SET action_due=$2,appeal_track=true WHERE id=$1", t.id, deadline); err != nil {
		return 0, nil, err
	}
	_, _, err = o.move(t, "appealed", "appeal received", deadline)
	return 201, object{"id": id, "state": "appealed", "status_url": "/v1/me/appeals/" + id}, err
}

// The decision, its effects, M12 notices and domain event commit together.
// A failed audit or notification insert therefore cannot leave a hidden ban.
func (o operation) issue(t ticket, c command, id, appealID string) error {
	if err := o.exec(`UPDATE moderation.decision SET issued=now(),appeal_until=CASE WHEN $2 AND action<>'dismiss' THEN now()+interval '14 days' END WHERE id=$1`, id, appealID == "" && c.Action != "release"); err != nil {
		return err
	}
	if appealID != "" {
		if err := o.exec("UPDATE moderation.appeal SET outcome=$2 WHERE id=$1", appealID, id); err != nil {
			return err
		}
	}
	switch c.Action {
	case "hold", "remove":
		if err := o.exec(`INSERT INTO moderation.sanction(decision,kind,target,review_at)
 VALUES($1,$2,$3,now()+nullif($4::int,0)*interval '1 hour')`, id, t.kind, t.target, c.Hours); err != nil {
			return err
		}
	case "suspend":
		if err := o.exec(`INSERT INTO moderation.sanction(decision,kind,target,review_at)
 SELECT $1,'account',account::text,now()+$3::int*interval '1 hour' FROM moderation.party WHERE ticket=$2`, id, t.id, c.Hours); err != nil {
			return err
		}
	case "overturn", "amend", "release":
		if err := o.exec(`UPDATE moderation.sanction s SET released_at=now() FROM moderation.decision d
 WHERE d.ticket=$1 AND d.id=s.decision AND released_at IS NULL`, t.id); err != nil {
			return err
		}
	}
	if (t.kind == "artist" || t.kind == "account") && (c.Action == "suspend" || c.Action == "overturn" || c.Action == "amend" || c.Action == "release") {
		if err := o.exec(`UPDATE profiles.owner SET administrative_suspend=administrative_suspend,version=version+1
 WHERE account_id IN (SELECT account FROM moderation.party WHERE ticket=$1)`, t.id); err != nil {
			return err
		}
	}
	if err := o.exec(`INSERT INTO moderation.event(decision,destination) VALUES($1,$2)`, id, t.kind); err != nil {
		return err
	}
	if !o.flags[modules.Inbox] {
		return nil
	}
	return o.exec(`INSERT INTO notifications.notice(account,role,topic,source,template,priority,target_type,target,occurred_at,group_key)
 SELECT account,'account','account','case:'||$2::text,'case_update',2,'moderation',NULL,now(),'case:'||$2::text
 FROM (SELECT account FROM moderation.party WHERE ticket=$1 AND $3<>'dismiss'
 UNION SELECT reporter FROM moderation.report WHERE ticket=$1 AND reporter IS NOT NULL) recipients
 ON CONFLICT DO NOTHING`, t.id, id, c.Action)
}

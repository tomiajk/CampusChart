package moderation

import "time"

// Only the affected account can import a decision. These queries return
// recorded publication times, never dates supplied by the appealing party.
const chartOrigin = `SELECT o.revision::text,o.published_at,s.cadence,r.reviewer::text
 FROM charts.official o JOIN charts.series s ON s.id=o.series JOIN charts.revision r ON r.id=o.revision
 WHERE o.id::text=$1 AND EXISTS(
 SELECT FROM charts.placement p JOIN profiles.artist a ON a.account_id=$2
 WHERE p.revision=o.revision AND (p.subject=a.id OR EXISTS(
 SELECT FROM music.credit c JOIN music.song m ON m.id=c.song AND m.published=c.num
 WHERE c.song=p.subject AND c.artist=a.id AND c.role='primary' AND c.accepted)))`

const awardOrigin = `SELECT coalesce(b.revision::text,b.id::text)||':'||coalesce(b.revoked_at::text,'earned'),
 coalesce(b.revoked_at,r.published_at,b.granted_at),CASE WHEN r.id IS NULL THEN 'ordinary' ELSE b.cadence END,
 coalesce(b.reviewer,r.reviewer)::text
 FROM badges.award b LEFT JOIN charts.revision r ON r.id=b.revision
 WHERE b.id::text=$1 AND ((b.subject='fan' AND b.subject_id=$2) OR EXISTS(
 SELECT FROM profiles.artist a WHERE a.account_id=$2 AND ((b.subject='artist' AND b.subject_id=a.id) OR
 (b.subject='song' AND EXISTS(SELECT FROM music.song m JOIN music.credit c ON c.song=m.id AND c.num=m.published
 WHERE m.id=b.subject_id AND c.artist=a.id AND c.role='primary' AND c.accepted)))))`

const musicOrigin = `SELECT s.id::text,r.decided_at,'ordinary',r.reviewer::text
 FROM music.review r JOIN music.submission s ON s.id=r.submission JOIN music.song m ON m.id=s.song
 JOIN profiles.artist a ON a.id=m.artist WHERE s.id::text=$1 AND a.account_id=$2 AND r.decision<>'approve'`

func appealDays(cadence string) int {
	switch cadence {
	case "weekly":
		return 7
	case "yearly":
		return 30
	}
	return 14
}

func (o operation) origin(a appeal) (string, int, error) {
	q, kind, queue := "", a.Source, "integrity"
	switch a.Source {
	case "chart":
		q = chartOrigin
	case "award":
		q = awardOrigin
	case "music":
		q = musicOrigin
		kind = "credit"
		queue = "general"
	default:
		return "", 422, nil
	}
	var revision, cadence, id, decision string
	var reviewer *string
	var issued time.Time
	err := o.row(q, a.Decision, o.ID).Scan(&revision, &issued, &cadence, &reviewer)
	if err != nil {
		return "", 0, err
	}
	deadline := issued.Add(time.Duration(appealDays(cadence)) * 24 * time.Hour)
	if !time.Now().Before(deadline) {
		return "", 409, nil
	}
	err = o.row(`INSERT INTO moderation.ticket(kind,target,revision,category,queue,priority,state,triage_due,action_due,due,finalized,appeal_track)
 VALUES($1,$2,$3,'domain_appeal',$4,2,'resolved',$5,$5,$5,now(),true) RETURNING id::text`, kind, a.Decision, revision, queue, deadline).Scan(&id)
	if err != nil {
		return "", 0, err
	}
	if err = o.exec("INSERT INTO moderation.party VALUES($1,$2)", id, o.ID); err != nil {
		return "", 0, err
	}
	err = o.row(`INSERT INTO moderation.decision(ticket,version,reviewer,action,hours,reason,issued,appeal_until)
 VALUES($1,1,$2,'original',0,'domain decision',$3,$4) RETURNING id::text`, id, reviewer, issued, deadline).Scan(&decision)
	if err != nil {
		return "", 0, err
	}
	err = o.exec("INSERT INTO moderation.origin VALUES($1,$2,$3,$4,$5)", decision, a.Source, a.Decision, revision, o.ID)
	return decision, 0, err
}

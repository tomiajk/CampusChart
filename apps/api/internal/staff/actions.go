package staff

import (
	"campuscharts/api/internal/modules"
)

// confirm runs after domain conflict and version checks, while the target
// row is locked. Both reviewers submit the same domain command. Only the
// second can commit its effect, together with the approval and audit record.
func (o operation) confirm(id *string, op, target, role, ref, revision, payload string) (bool, error) {
	if !o.flags[modules.StaffApprovals] {
		return false, nil
	}
	fingerprint := digest(revision + "\x00" + ref + "\x00" + payload)
	if *id == "" {
		err := o.row(`INSERT INTO staff.action(environment,operation,target,fingerprint,proposer,role,proposer_version)
 SELECT $1,$2,$3,$4,$5,$6,version FROM staff.principal WHERE account=$5 RETURNING id::text`, o.env, op, target, fingerprint, o.ID, role).Scan(id)
		return false, err
	}
	tag, err := o.Exec(o.Context, `UPDATE staff.action a SET approved_by=$1,approved_at=now()
 WHERE id::text=$2 AND proposer<>$1 AND approved_at IS NULL AND environment=$3 AND operation=$4 AND target=$5 AND fingerprint=$6
 AND created_at>now()-interval '24 hours' AND EXISTS(SELECT FROM staff.live l WHERE l.account=a.proposer
 AND l.version=a.proposer_version AND l.role=a.role AND (l.scope='*' OR l.scope=a.target))`, o.ID, *id, o.env, op, target, fingerprint)
	return tag.RowsAffected() == 1, err
}

// Previously prepared editions and picks retain their own domain checks.
// Also reject stale proposals and proposers who lost publication permission.
func (o operation) current(path, target string) (bool, error) {
	var q string
	switch path {
	case "/v1/staff/editions/{id}/publish":
		q = `SELECT EXISTS(SELECT FROM charts.proposal p JOIN staff.live l ON p.preparer=l.account
 WHERE p.id::text=$1 AND p.created_at>now()-interval '24 hours' AND l.role='publisher' AND l.scope='*')`
	case "/v1/staff/discovery-picks/{id}/approve":
		q = `SELECT EXISTS(SELECT FROM discovery.pick p JOIN staff.live l ON p.author=l.account
 WHERE p.id::text=$1 AND p.proposed_at>now()-interval '24 hours' AND l.role='editor' AND l.scope='*')`
	default:
		return true, nil
	}
	var ok bool
	err := o.row(q, target).Scan(&ok)
	return ok, err
}

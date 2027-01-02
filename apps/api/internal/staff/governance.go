package staff

import (
	"context"
	"errors"

	"campuscharts/api/internal/platform/database"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Bootstrap provisions two named, already verified M01 identities in one
// ceremony. Lock the environment before checking prior grants. The worker
// may already have a deployment row before any principal exists.
func Bootstrap(ctx context.Context, pool *pgxpool.Pool, env, owner, admin string) error {
	if env != "staging" && env != "production" || !uuid.MatchString(owner) || !uuid.MatchString(admin) || owner == admin {
		return errors.New("invalid staff bootstrap inputs")
	}
	return database.InTx(ctx, pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "INSERT INTO staff.deployment(environment) VALUES($1) ON CONFLICT (singleton) DO NOTHING", env); err != nil {
			return err
		}
		var deployed string
		if err := tx.QueryRow(ctx, "SELECT environment FROM staff.deployment FOR UPDATE").Scan(&deployed); err != nil {
			return err
		}
		if deployed != env {
			return errors.New("staff environment mismatch")
		}
		// A separate statement sees a competing bootstrap after the lock wait.
		var provisioned bool
		if err := tx.QueryRow(ctx, "SELECT EXISTS(SELECT FROM staff.principal) OR EXISTS(SELECT FROM staff.audit WHERE operation='bootstrap')").Scan(&provisioned); err != nil {
			return err
		}
		if provisioned {
			// The existing owner and a distinct administrator can graduate staging
			// to normal MFA governance. A failed proof rolls the marker deletion back.
			if env != "staging" {
				return errors.New("staff already provisioned")
			}
			tag, err := tx.Exec(ctx, "DELETE FROM staff.staging_founder WHERE account=$1 AND EXISTS(SELECT FROM staff.live WHERE account=$1 AND role='owner')", owner)
			if err != nil {
				return err
			}
			if tag.RowsAffected() != 1 {
				return errors.New("staff already provisioned")
			}
		}
		for account, role := range map[string]string{owner: "owner", admin: "access_admin"} {
			tag, err := tx.Exec(ctx, `UPDATE identity.account a SET staff=true WHERE id=$1 AND factor IS NOT NULL AND email_verified_at IS NOT NULL
 AND EXISTS(SELECT FROM identity.session s WHERE s.account_id=a.id AND s.revoked_at IS NULL AND s.expires_at>now() AND s.authenticator_until>now())
 AND NOT EXISTS(SELECT FROM profiles.owner WHERE account_id=a.id AND suspended)
 AND NOT EXISTS(SELECT FROM identity.deletion WHERE account_id=a.id)`, account)
			if err != nil {
				return err
			}
			if tag.RowsAffected() != 1 {
				return errors.New("bootstrap requires two verified and recently authenticated accounts")
			}
			if _, err = tx.Exec(ctx, "UPDATE profiles.artist SET inactive_since=now() WHERE account_id=$1 AND inactive_since IS NULL", account); err != nil {
				return err
			}
			if provisioned && role == "owner" {
				// The identity update above invalidates prior sessions and proofs.
				if _, err = tx.Exec(ctx, "INSERT INTO staff.audit(environment,actor,role,operation,target,reason,request_id,outcome,high_impact) VALUES('staging',$1,'owner','end-founder',$1::uuid::text,'deployment','bootstrap',201,true)", account); err != nil {
					return err
				}
				continue
			}
			if _, err = tx.Exec(ctx, "INSERT INTO staff.principal(account,environment) VALUES($1,$2)", account, env); err != nil {
				return err
			}
			if _, err = tx.Exec(ctx, "INSERT INTO staff.entitlement(account,role,scope) VALUES($1,$2,'*')", account, role); err != nil {
				return err
			}
			if _, err = tx.Exec(ctx, `INSERT INTO staff.audit(environment,actor,role,operation,target,reason,request_id,outcome,high_impact)
 VALUES($1,$2,$3,'bootstrap',$2::uuid::text,'deployment','bootstrap',201,true)`, env, account, role); err != nil {
				return err
			}
		}
		return nil
	})
}

type grant struct {
	Account string `json:"account_id"`
	Role    string `json:"role"`
	Scope   string `json:"scope"`
	Minutes int    `json:"minutes"`
	Version int64  `json:"version"`
}

func (g grant) valid() bool {
	if !uuid.MatchString(g.Account) || g.Minutes < 0 || g.Minutes > 60 || g.Version < 0 {
		return false
	}
	if g.Scope != "*" {
		if !uuid.MatchString(g.Scope) {
			return false
		}
		switch g.Role {
		case "institutions", "music", "integrations", "moderator", "rights", "appeals", "integrity", "publisher", "editor", "support":
		default:
			return false
		}
	}
	return g.Role != "owner" || g.Minutes == 0
}

func (o operation) propose(g grant, ref string) (int, any, error) {
	if g.Account == o.ID {
		return 403, nil, nil
	}
	if !g.valid() {
		return 422, nil, nil
	}
	var id string
	// Version zero explicitly means a first invitation. A concurrent grant
	// or credential recovery invalidates an outstanding proposal.
	err := o.row(`INSERT INTO staff.proposal(environment,proposer,target,role,scope,minutes,version,generation,reference,proposer_version)
 SELECT $1,$2,a.id,$4,$5,$6,$7,a.generation,$8,p.version FROM identity.account a
 JOIN staff.principal p ON p.account=$2 LEFT JOIN staff.principal target ON target.account=a.id
 WHERE a.id=$3 AND a.factor IS NOT NULL AND coalesce(target.version,0)=$7 AND EXISTS(SELECT FROM staff.role WHERE name=$4)
 RETURNING id::text`, o.env, o.ID, g.Account, g.Role, g.Scope, g.Minutes, g.Version, ref).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return 409, nil, nil
	}
	return 201, object{"id": id, "state": "pending"}, err
}

func (o operation) approve(id string, accept bool) (int, any, error) {
	// Serialize governance changes, including final-owner checks, across
	// replicas. This lock is unrelated to the public read and worker paths.
	if err := o.exec("SELECT pg_advisory_xact_lock(150028)"); err != nil {
		return 0, nil, err
	}
	var g grant
	var proposer, approver string
	var current bool
	err := o.row(`SELECT q.target::text,q.role,q.scope,q.minutes,q.version,q.proposer::text,coalesce(q.approver::text,''),
 q.created_at>now()-interval '24 hours' AND q.accepted_at IS NULL AND a.generation=q.generation AND a.factor IS NOT NULL
 AND coalesce(p.version,0)=q.version AND EXISTS(SELECT FROM staff.live WHERE account=q.proposer AND version=q.proposer_version AND scope='*' AND role IN ('owner','access_admin'))
 AND (q.approver IS NULL OR EXISTS(SELECT FROM staff.live WHERE account=q.approver AND version=q.approver_version AND scope='*' AND role IN ('owner','access_admin')))
 FROM staff.proposal q JOIN identity.account a ON a.id=q.target LEFT JOIN staff.principal p ON p.account=q.target
 WHERE q.id::text=$1 AND q.environment=$2 FOR UPDATE OF q`, id, o.env).Scan(&g.Account, &g.Role, &g.Scope, &g.Minutes, &g.Version, &proposer, &approver, &current)
	if err != nil {
		return 0, nil, err
	}
	if accept && o.ID != g.Account || !accept && (o.ID == proposer || o.ID == g.Account) {
		return 403, nil, nil
	}
	if !current || accept != (approver != "") {
		return 409, nil, nil
	}
	if !accept {
		err = o.exec(`UPDATE staff.proposal SET approver=$2,approved_at=now(),approver_version=(SELECT version FROM staff.principal WHERE account=$2) WHERE id=$1`, id, o.ID)
		return 200, object{"id": id, "state": "invited"}, err
	}
	if err = o.exec("UPDATE staff.proposal SET accepted_at=now() WHERE id=$1", id); err != nil {
		return 0, nil, err
	}
	// An explicit reactivation must not revive unrelated dormant roles.
	if err = o.exec(`UPDATE staff.entitlement SET revoked_at=now() WHERE account=$1 AND revoked_at IS NULL
 AND EXISTS(SELECT FROM staff.principal WHERE account=$1 AND (NOT active OR last_active<=now()-interval '30 days'))`, o.ID); err != nil {
		return 0, nil, err
	}
	if err = o.exec("UPDATE identity.account SET staff=true WHERE id=$1", o.ID); err != nil {
		return 0, nil, err
	}
	// Keep former artist data private when a member accepts a staff invitation.
	if err = o.exec("UPDATE profiles.artist SET inactive_since=now() WHERE account_id=$1 AND inactive_since IS NULL", o.ID); err != nil {
		return 0, nil, err
	}
	if err = o.exec(`INSERT INTO staff.principal(account,environment) VALUES($1,$2) ON CONFLICT(account)
 DO UPDATE SET active=true,last_active=now()`, o.ID, o.env); err != nil {
		return 0, nil, err
	}
	var grantID string
	err = o.row(`INSERT INTO staff.entitlement(account,role,scope,expires_at)
 VALUES($1,$2,$3,now()+nullif($4::integer,0)*interval '1 minute') RETURNING id::text`, o.ID, g.Role, g.Scope, g.Minutes).Scan(&grantID)
	return 201, object{"id": grantID, "state": "granted"}, err
}

func (o operation) revoke(id string) (int, any, error) {
	if err := o.exec("SELECT pg_advisory_xact_lock(150028)"); err != nil {
		return 0, nil, err
	}
	var target, role string
	var safe bool
	err := o.row(`SELECT account::text,role,EXISTS(SELECT FROM staff.live l WHERE l.role='owner' AND l.account<>e.account)
 FROM staff.entitlement e WHERE id::text=$1 AND revoked_at IS NULL FOR UPDATE`, id).Scan(&target, &role, &safe)
	if err != nil {
		return 0, nil, err
	}
	if role == "owner" && !safe {
		return 409, nil, nil
	}
	if err = o.exec("UPDATE staff.entitlement SET revoked_at=now() WHERE id=$1", id); err != nil {
		return 0, nil, err
	}
	return 204, nil, o.exec(`UPDATE staff.principal SET active=false WHERE account=$1 AND NOT EXISTS(SELECT FROM staff.live WHERE account=$1)`, target)
}

func (o operation) incident(id string, in incident) (int, any, error) {
	if id == "" {
		if in.Severity < 1 || in.Severity > 4 || in.Version != 0 || in.State != "open" {
			return 422, nil, nil
		}
		if err := o.row("INSERT INTO staff.incident(owner,severity) VALUES($1,$2) RETURNING id::text", o.ID, in.Severity).Scan(&id); err != nil {
			return 0, nil, err
		}
	} else {
		tag, err := o.Exec(o.Context, `UPDATE staff.incident SET version=version+1,state=$4 WHERE id::text=$1 AND owner=$2 AND version=$3
 AND (state,$4) IN (('open','contained'),('contained','restored'),('restored','closed'))`, id, o.ID, in.Version, in.State)
		if err != nil || tag.RowsAffected() != 1 {
			return 409, nil, err
		}
	}
	err := o.exec("INSERT INTO staff.timeline(incident,version,actor,state,reference) VALUES($1,$2,$3,$4,$5)", id, in.Version+1, o.ID, in.State, in.ref)
	return 200, object{"id": id, "state": in.State, "version": in.Version + 1}, err
}

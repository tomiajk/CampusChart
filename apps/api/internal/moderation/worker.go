package moderation

import (
	"campuscharts/api/internal/modules"
	"context"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Maintain records overdue work once per case version. A clock cannot decide
// an appeal or certify unsafe content for reinstatement.
func Maintain(ctx context.Context, db *pgxpool.Pool, flags modules.Set) error {
	if flags[modules.Escalation] {
		_, err := db.Exec(ctx, `INSERT INTO moderation.escalation(ticket,version,reason)
 SELECT id,version,'overdue' FROM moderation.ticket WHERE finalized IS NULL AND due<=now()
 UNION ALL SELECT id,version,'reminder' FROM moderation.ticket WHERE state='awaiting' AND due<=now()+interval '1 day'
 UNION ALL SELECT t.id,t.version,'restriction_review' FROM moderation.ticket t JOIN moderation.decision d ON d.ticket=t.id
 JOIN moderation.sanction s ON s.decision=d.id WHERE s.released_at IS NULL AND s.review_at<=now()+interval '1 hour'
 ON CONFLICT DO NOTHING`)
		if err != nil {
			return err
		}
	}
	if !flags[modules.CaseCleanup] {
		return nil
	}
	_, err := db.Exec(ctx, `DELETE FROM moderation.throttle WHERE created_at<=now()-interval '1 hour';
 DELETE FROM moderation.sanction s USING moderation.decision d,moderation.ticket t
 WHERE d.id=s.decision AND t.id=d.ticket AND s.released_at IS NOT NULL
 AND t.finalized<now()-interval '24 months' AND coalesce(t.hold_until,now())<=now();
 DELETE FROM moderation.response WHERE ticket IN (SELECT id FROM moderation.ticket WHERE finalized<now()-interval '90 days' AND coalesce(hold_until,now())<=now());
 UPDATE moderation.ticket SET target='redacted' WHERE kind='location' AND finalized<now()-interval '90 days' AND coalesce(hold_until,now())<=now();
 UPDATE moderation.report SET reporter=NULL,contact=NULL,reference=NULL,rights=NULL,explanation=NULL
 WHERE ticket IN (SELECT id FROM moderation.ticket WHERE finalized<now()-interval '90 days' AND coalesce(hold_until,now())<=now());
 UPDATE moderation.appeal a SET explanation=NULL,reference=NULL,appellant=NULL FROM moderation.decision d JOIN moderation.ticket t ON t.id=d.ticket
 WHERE a.decision=d.id AND t.finalized<now()-interval '90 days' AND coalesce(t.hold_until,now())<=now();
 DELETE FROM moderation.ticket t WHERE finalized<now()-interval '24 months' AND coalesce(hold_until,now())<=now()
 AND NOT EXISTS(SELECT FROM moderation.decision d JOIN moderation.sanction s ON s.decision=d.id WHERE d.ticket=t.id)`)
	return err
}

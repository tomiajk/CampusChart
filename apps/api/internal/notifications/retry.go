package notifications

import (
	"context"
	"github.com/jackc/pgx/v5"
)

// RecoverLease returns an abandoned attempt to the normal worker. Never
// bypass a provider's Retry-After, reset the attempt count, or send from
// the request. M12 rechecks consent, current content and quiet hours when
// it leases the row again with the original delivery key.
func RecoverLease(ctx context.Context, tx pgx.Tx, notice int64, attempt int) (bool, error) {
	tag, err := tx.Exec(ctx, `UPDATE notifications.mail m SET state='queued'
 WHERE notice=$1 AND attempts=$2 AND attempts BETWEEN 1 AND 5
 AND state='leased' AND available_at<=now() AND EXISTS(
 SELECT FROM notifications.attempt a WHERE a.notice=m.notice AND a.number=m.attempts AND a.outcome='unknown')`, notice, attempt)
	return tag.RowsAffected() == 1, err
}

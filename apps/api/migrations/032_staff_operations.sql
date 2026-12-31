-- A lease recovery can be requested once per abandoned attempt. The
-- historical run ID survives deletion of the optional notification.
CREATE TABLE staff.operation_run (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 actor uuid NOT NULL REFERENCES staff.principal,
 notice bigint NOT NULL,
 attempt integer NOT NULL CHECK(attempt BETWEEN 1 AND 5),
 operation text NOT NULL DEFAULT 'recover_notice_lease' CHECK(operation='recover_notice_lease'),
 requested_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(notice,attempt)
);

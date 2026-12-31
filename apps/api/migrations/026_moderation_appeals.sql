-- An appeal is its own review track. A second incident reported after a
-- resolution cannot occupy the unique key needed to reopen the first one.
ALTER TABLE moderation.ticket ADD COLUMN appeal_track boolean NOT NULL DEFAULT false;
DROP INDEX moderation.one_open;
CREATE UNIQUE INDEX one_intake ON moderation.ticket(kind,target,revision,category)
 WHERE finalized IS NULL AND NOT appeal_track;

-- Bind each external appeal to one immutable revision and affected account.
-- This is a reference, never permission to update a published edition.
CREATE TABLE moderation.origin (
 decision uuid PRIMARY KEY REFERENCES moderation.decision ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('chart','award','music')),
 resource text NOT NULL,
 revision text NOT NULL,
 affected uuid REFERENCES identity.account ON DELETE SET NULL,
 UNIQUE(kind,resource,revision,affected)
);
CREATE INDEX open_reviews ON moderation.sanction(review_at) WHERE released_at IS NULL;
ALTER TABLE moderation.decision DROP CONSTRAINT decision_action_check;
ALTER TABLE moderation.decision ADD CHECK(action IN
 ('dismiss','warn','correct','refer','hold','suspend','remove','uphold','overturn','remand','amend','release','original'));
ALTER TABLE moderation.decision ALTER COLUMN reviewer DROP NOT NULL;
ALTER TABLE moderation.decision ADD CHECK(action='original' OR reviewer IS NOT NULL);
ALTER TABLE moderation.decision DROP CONSTRAINT decision_check;
ALTER TABLE moderation.decision ADD CHECK(approver IS NULL OR approver<>reviewer);

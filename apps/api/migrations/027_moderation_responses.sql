-- Parties submit separately. Nobody receives another participant's response.
CREATE TABLE moderation.response (
 ticket uuid REFERENCES moderation.ticket ON DELETE CASCADE,
 version bigint,
 account uuid REFERENCES identity.account ON DELETE CASCADE,
 explanation text NOT NULL CHECK(length(explanation) BETWEEN 1 AND 2000),
 reference text,
 received_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(ticket,version,account)
);
-- New reports do not displace an investigation or grant the reporter access
-- to the affected party's private request.
CREATE INDEX case_expiry ON moderation.ticket(finalized) WHERE finalized IS NOT NULL;

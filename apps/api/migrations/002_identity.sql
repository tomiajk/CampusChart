-- M01 owns credential state. M02 profiles will reference the stable account ID.
CREATE SCHEMA identity;
CREATE TABLE identity.account (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 email text UNIQUE NOT NULL CHECK(email=lower(email)),
 email_verified_at timestamptz NOT NULL DEFAULT now(),
 phone text UNIQUE,
 phone_verified_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 generation bigint NOT NULL DEFAULT 1,
 staff boolean NOT NULL DEFAULT false,
 factor bytea,
 last_step bigint NOT NULL DEFAULT -1,
 CHECK ((phone IS NULL) = (phone_verified_at IS NULL))
);
CREATE TABLE identity.google (
 account_id uuid PRIMARY KEY REFERENCES identity.account,
 issuer text NOT NULL CHECK(issuer='https://accounts.google.com'),
 subject text NOT NULL,
 UNIQUE(issuer,subject)
);
CREATE TABLE identity.session (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id uuid NOT NULL REFERENCES identity.account,
 access_hash bytea NOT NULL UNIQUE,
 refresh_hash bytea NOT NULL UNIQUE,
 device text NOT NULL CHECK(length(device) BETWEEN 1 AND 64),
 created_at timestamptz NOT NULL DEFAULT now(),
 last_used timestamptz NOT NULL DEFAULT now(),
 access_until timestamptz NOT NULL DEFAULT now()+interval '15 minutes',
 expires_at timestamptz NOT NULL DEFAULT now()+interval '2160 hours',
 fresh_until timestamptz,
 revoked_at timestamptz
);
CREATE INDEX active_session ON identity.session(account_id) WHERE revoked_at IS NULL;
-- A challenge targets a contact, and for sensitive actions also a session.
-- Generation invalidates proofs issued before recovery or credential changes.
CREATE TABLE identity.challenge (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id uuid REFERENCES identity.account,
 session_id uuid REFERENCES identity.session,
 generation bigint NOT NULL,
 target text NOT NULL,
 purpose text NOT NULL CHECK(purpose IN ('login','reauth','email','phone','recover_email','recover_phone','replacement')),
 digest bytea NOT NULL,
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '5 minutes',
 used_at timestamptz
);
CREATE INDEX sends ON identity.challenge(target,created_at DESC);
CREATE TABLE identity.backup (
 account_id uuid NOT NULL REFERENCES identity.account,
 digest bytea NOT NULL,
 PRIMARY KEY(account_id,digest)
);
-- Short-lived continuation after a first factor or during authenticator setup.
CREATE TABLE identity.proof (
 digest bytea PRIMARY KEY,
 account_id uuid NOT NULL REFERENCES identity.account,
 generation bigint NOT NULL,
 session_id uuid REFERENCES identity.session,
 purpose text NOT NULL CHECK(purpose IN ('factor','admit','setup')),
 secret bytea,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '5 minutes'
);
CREATE TABLE identity.activity (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 account_id uuid REFERENCES identity.account,
 event text NOT NULL,
 request_id text NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activity_history ON identity.activity(account_id,occurred_at DESC,id DESC);
CREATE TABLE identity.attempt (
 bucket bytea NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX attempt_window ON identity.attempt(bucket,occurred_at);
-- A single durable activation fact per account. Consumers deduplicate by event ID.
CREATE TABLE identity.activation (
 account_id uuid PRIMARY KEY REFERENCES identity.account,
 event_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 event_type text NOT NULL DEFAULT 'AccountActivated',
 version integer NOT NULL DEFAULT 1,
 source text NOT NULL DEFAULT 'identity',
 request_id text NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE identity.delivery (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 challenge_id uuid REFERENCES identity.challenge,
 capability text NOT NULL,
 payload bytea NOT NULL,
 attempts int NOT NULL DEFAULT 0,
 available_at timestamptz NOT NULL DEFAULT now(),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ready_delivery ON identity.delivery(available_at);
CREATE INDEX challenge_delivery ON identity.delivery(challenge_id);
CREATE TABLE identity.review (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 payload bytea NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 resolved_at timestamptz
);

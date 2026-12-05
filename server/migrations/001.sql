CREATE SCHEMA IF NOT EXISTS maras_service;
SET LOCAL search_path TO maras_service,pg_catalog;
CREATE TABLE organization (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL);
CREATE TABLE account (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES organization, email text UNIQUE NOT NULL,
 password_hash text NOT NULL, role text NOT NULL CHECK(role IN ('ORG_ADMIN','OPERATIONS_AGENT','REQUESTER')),
 active boolean NOT NULL DEFAULT true, UNIQUE(org_id,id)
);
CREATE TABLE login_session (
 token_hash text PRIMARY KEY, account_id uuid NOT NULL REFERENCES account ON DELETE CASCADE,
 expires_at timestamptz NOT NULL, created_at timestamptz DEFAULT now()
);
CREATE INDEX session_expiry ON login_session(expires_at);
CREATE TABLE property (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES organization, name text NOT NULL,
 UNIQUE(org_id,id)
);
CREATE TABLE property_grant (
 org_id uuid NOT NULL, account_id uuid NOT NULL, property_id uuid NOT NULL,
 PRIMARY KEY(org_id,account_id,property_id), FOREIGN KEY(org_id,account_id) REFERENCES account(org_id,id),
 FOREIGN KEY(org_id,property_id) REFERENCES property(org_id,id)
);
CREATE TABLE request (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), seq bigint GENERATED ALWAYS AS IDENTITY,
 org_id uuid NOT NULL, property_id uuid NOT NULL, author_id uuid NOT NULL, subject text NOT NULL CHECK(length(subject) BETWEEN 4 AND 75),
 description text NOT NULL CHECK(length(description) BETWEEN 8 AND 400),
 category text NOT NULL CHECK(category IN ('hvac','plumbing','electrical','general')),
 priority text NOT NULL CHECK(priority IN ('NORMAL','HIGH')),
 state text NOT NULL DEFAULT 'NEW' CHECK(state IN ('NEW','TRIAGE','IN_PROGRESS','AWAITING_ACCEPTANCE','COMPLETED')),
 report text, approval_ref text, idempotency_key text NOT NULL, body_hash text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(org_id,id), UNIQUE(org_id,author_id,idempotency_key),
 FOREIGN KEY(org_id,property_id) REFERENCES property(org_id,id), FOREIGN KEY(org_id,author_id) REFERENCES account(org_id,id)
);
CREATE INDEX request_org_sort ON request(org_id,seq DESC);
CREATE TABLE request_event (
 seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, org_id uuid NOT NULL, request_id uuid NOT NULL, actor_id uuid NOT NULL,
 old_state text, new_state text NOT NULL, report text, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(org_id,request_id) REFERENCES request(org_id,id), FOREIGN KEY(org_id,actor_id) REFERENCES account(org_id,id)
);
CREATE INDEX request_events_lookup ON request_event(org_id,request_id,seq);
ALTER TABLE property ENABLE ROW LEVEL SECURITY;
ALTER TABLE property FORCE ROW LEVEL SECURITY;
ALTER TABLE property_grant ENABLE ROW LEVEL SECURITY;
ALTER TABLE property_grant FORCE ROW LEVEL SECURITY;
ALTER TABLE request ENABLE ROW LEVEL SECURITY;
ALTER TABLE request FORCE ROW LEVEL SECURITY;
ALTER TABLE request_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE request_event FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_property ON property USING (org_id::text = current_setting('maras.org_id',true));
CREATE POLICY tenant_grant ON property_grant USING (org_id::text = current_setting('maras.org_id',true));
CREATE POLICY tenant_request ON request USING (org_id::text = current_setting('maras.org_id',true));
CREATE POLICY tenant_events ON request_event USING (org_id::text = current_setting('maras.org_id',true));

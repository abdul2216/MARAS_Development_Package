SET LOCAL search_path TO maras_service,pg_catalog;
CREATE TABLE quote (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 org_id uuid NOT NULL, request_id uuid NOT NULL, version integer NOT NULL CHECK(version>0),
 created_by uuid NOT NULL, scope text NOT NULL CHECK(length(scope) BETWEEN 8 AND 400),
 labor_minor integer NOT NULL CHECK(labor_minor BETWEEN 0 AND 100000000),
 materials_minor integer NOT NULL CHECK(materials_minor BETWEEN 0 AND 100000000),
 total_minor integer GENERATED ALWAYS AS (labor_minor+materials_minor) STORED,
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '14 days',
 CHECK(labor_minor+materials_minor>0),
 UNIQUE(org_id,request_id,version), UNIQUE(org_id,request_id,id),
 FOREIGN KEY(org_id,request_id) REFERENCES request(org_id,id),
 FOREIGN KEY(org_id,created_by) REFERENCES account(org_id,id)
);
CREATE TABLE quote_approval (
 org_id uuid NOT NULL, request_id uuid NOT NULL, quote_id uuid NOT NULL, approved_by uuid NOT NULL,
 approved_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(org_id,request_id,quote_id),
 FOREIGN KEY(org_id,request_id,quote_id) REFERENCES quote(org_id,request_id,id),
 FOREIGN KEY(org_id,approved_by) REFERENCES account(org_id,id)
);
ALTER TABLE request_event ADD COLUMN quote_id uuid;
ALTER TABLE request_event ADD FOREIGN KEY(org_id,request_id,quote_id) REFERENCES quote(org_id,request_id,id);
ALTER TABLE quote ENABLE ROW LEVEL SECURITY;
ALTER TABLE quote FORCE ROW LEVEL SECURITY;
ALTER TABLE quote_approval ENABLE ROW LEVEL SECURITY;
ALTER TABLE quote_approval FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_quote ON quote USING (org_id::text=current_setting('maras.org_id',true));
CREATE POLICY tenant_quote_approval ON quote_approval USING (org_id::text=current_setting('maras.org_id',true));

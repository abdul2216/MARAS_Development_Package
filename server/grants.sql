-- Run separately as the schema owner for an existing, dedicated LOGIN role named maras_runtime.
-- Supply the role password or identity in the database provider, never in this file.
ALTER ROLE maras_runtime NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
GRANT USAGE ON SCHEMA maras_service TO maras_runtime;
GRANT SELECT (id,org_id,email,password_hash,role,active) ON maras_service.account TO maras_runtime;
GRANT SELECT (id,name) ON maras_service.organization TO maras_runtime;
GRANT SELECT, INSERT, DELETE ON maras_service.login_session TO maras_runtime;
GRANT SELECT ON maras_service.property, maras_service.property_grant, maras_service.request, maras_service.request_event TO maras_runtime;
GRANT INSERT ON maras_service.request, maras_service.request_event TO maras_runtime;
GRANT UPDATE (state,report,approval_ref) ON maras_service.request TO maras_runtime;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA maras_service TO maras_runtime;
REVOKE UPDATE (approval_ref) ON maras_service.request FROM maras_runtime;
GRANT SELECT, INSERT ON maras_service.quote,maras_service.quote_approval TO maras_runtime;

-- Phase A security fixes (additive; no data is changed).
-- Review before applying to a real database with `prisma migrate deploy`.

-- D9: a payment transaction must never claim money was disbursed by default.
-- Existing rows keep their recorded status; only the column default changes.
ALTER TABLE "compensation_payment_transactions" ALTER COLUMN "paymentStatus" SET DEFAULT 'PENDING';

-- D11: audit history is append-only. UPDATE, DELETE and TRUNCATE are refused
-- for every database user, including the application itself.
CREATE OR REPLACE FUNCTION nlams_audit_logs_append_only() RETURNS trigger AS $fn$ BEGIN RAISE EXCEPTION 'audit_logs is append-only: % is not permitted', TG_OP USING ERRCODE = 'insufficient_privilege'; END $fn$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_logs_append_only_rows ON "audit_logs";

CREATE TRIGGER audit_logs_append_only_rows BEFORE UPDATE OR DELETE ON "audit_logs" FOR EACH ROW EXECUTE FUNCTION nlams_audit_logs_append_only();

DROP TRIGGER IF EXISTS audit_logs_append_only_truncate ON "audit_logs";

CREATE TRIGGER audit_logs_append_only_truncate BEFORE TRUNCATE ON "audit_logs" FOR EACH STATEMENT EXECUTE FUNCTION nlams_audit_logs_append_only();

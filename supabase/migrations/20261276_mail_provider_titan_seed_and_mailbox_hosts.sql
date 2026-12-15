-- Mail system repair (additive, idempotent).
-- 1) The dgt.llc mail provider row was never created, so "Add mailbox" in Mail Management
--    answered "Email provider not found". Seed the Titan (Hostinger) provider once.
-- 2) Add per-mailbox host/port columns so a mailbox can use another server (e.g. Gmail).
-- No triggers, no auto-created mailboxes, no data is changed or removed.

INSERT INTO erp_email_providers (
  provider_name, provider_type, domain,
  smtp_host, smtp_port, imap_host, imap_port,
  security_mode, is_active, settings
)
SELECT 'Titan Email (Hostinger)', 'managed', 'dgt.llc',
       'smtp.titan.email', 465, 'imap.titan.email', 993,
       'ssl', true, '{}'::jsonb
WHERE NOT EXISTS (SELECT 1 FROM erp_email_providers WHERE lower(domain) = 'dgt.llc');

ALTER TABLE erp_email_accounts ADD COLUMN IF NOT EXISTS imap_host TEXT;
ALTER TABLE erp_email_accounts ADD COLUMN IF NOT EXISTS imap_port INTEGER;
ALTER TABLE erp_email_accounts ADD COLUMN IF NOT EXISTS smtp_host TEXT;
ALTER TABLE erp_email_accounts ADD COLUMN IF NOT EXISTS smtp_port INTEGER;

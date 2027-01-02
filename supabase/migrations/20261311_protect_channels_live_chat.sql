-- 1. WhatsApp numbers and ERP mailboxes cannot be erased (owner, 2 Jan 2027: a number with its token was wiped and had to be
--    set up again). DELETE and TRUNCATE (also through CASCADE, also with session_replication_role = replica) are refused; removing
--    one in the ERP only hides it (deleted_at) and the Super Admin can bring it back. Every step is written to a log.
--    To erase on purpose, in the same transaction:  set local erp.erase_channel_accounts = 'I have a backup';
-- 2. Live chat (DGT Connect): the realtime read rule looked into dgt_conversation_participants, which nobody may read, so no
--    message ever arrived live. The membership check now runs in a definer function.
-- Additive, safe to run twice. No existing row is changed.
BEGIN;

CREATE TABLE IF NOT EXISTS public.erp_channel_account_log (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_table  text NOT NULL,
  account_id     uuid NOT NULL,
  label          text,
  action         text NOT NULL,
  db_user        text NOT NULL DEFAULT session_user,
  application    text,
  created_at     timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.erp_channel_account_log ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.erp_refuse_channel_erase() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF coalesce(current_setting('erp.erase_channel_accounts', true), '') = 'I have a backup' THEN
    IF TG_LEVEL = 'ROW' THEN RETURN OLD; END IF;
    RETURN NULL;
  END IF;
  RAISE EXCEPTION 'PROTECTED: %.% holds WhatsApp numbers / mailboxes with their access and cannot be erased. Remove it in the ERP instead (it can be brought back).', TG_TABLE_SCHEMA, TG_TABLE_NAME
    USING ERRCODE = 'raise_exception';
END $$;

CREATE OR REPLACE FUNCTION public.erp_log_channel_account() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  now_ jsonb := to_jsonb(NEW); was jsonb := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) END; what text;
BEGIN
  what := CASE
    WHEN TG_OP = 'INSERT' THEN 'connected'
    WHEN was->>'deleted_at' IS NULL AND now_->>'deleted_at' IS NOT NULL THEN 'removed'
    WHEN was->>'deleted_at' IS NOT NULL AND now_->>'deleted_at' IS NULL THEN 'brought back'
    WHEN was->>'is_active' = 'true' AND now_->>'is_active' = 'false' THEN 'switched off'
    WHEN was->>'is_active' = 'false' AND now_->>'is_active' = 'true' THEN 'switched on'
  END;
  IF what IS NOT NULL THEN
    INSERT INTO public.erp_channel_account_log (account_table, account_id, label, action, application)
    VALUES (TG_TABLE_NAME, NEW.id, coalesce(now_->>'phone_number', now_->>'email_address'), what, current_setting('application_name', true));
  END IF;
  RETURN NULL;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['whatsapp_accounts', 'erp_email_accounts'] LOOP
    IF to_regclass('public.' || t) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('DROP TRIGGER IF EXISTS trg_refuse_erase_row ON public.%I', t);
    EXECUTE format('DROP TRIGGER IF EXISTS trg_refuse_erase_all ON public.%I', t);
    EXECUTE format('DROP TRIGGER IF EXISTS trg_log_channel_account ON public.%I', t);
    EXECUTE format('CREATE TRIGGER trg_refuse_erase_row BEFORE DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.erp_refuse_channel_erase()', t);
    EXECUTE format('CREATE TRIGGER trg_refuse_erase_all BEFORE TRUNCATE ON public.%I FOR EACH STATEMENT EXECUTE FUNCTION public.erp_refuse_channel_erase()', t);
    EXECUTE format('CREATE TRIGGER trg_log_channel_account AFTER INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.erp_log_channel_account()', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ALWAYS TRIGGER trg_refuse_erase_row', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ALWAYS TRIGGER trg_refuse_erase_all', t);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.dgt_is_participant(p_conversation uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.dgt_conversation_participants p
    WHERE p.conversation_id = p_conversation AND p.user_id = (SELECT auth.uid()) AND p.left_at IS NULL)
$$;
REVOKE ALL ON FUNCTION public.dgt_is_participant(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dgt_is_participant(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS dgt_messages_participant_read ON public.dgt_messages;
CREATE POLICY dgt_messages_participant_read ON public.dgt_messages FOR SELECT TO authenticated
  USING (public.dgt_is_participant(conversation_id));
DROP POLICY IF EXISTS dgt_message_receipts_participant_read ON public.dgt_message_receipts;
CREATE POLICY dgt_message_receipts_participant_read ON public.dgt_message_receipts FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.dgt_messages m WHERE m.id = message_id AND public.dgt_is_participant(m.conversation_id)));

INSERT INTO public.erp_schema_migrations (name, status) VALUES ('20261311_protect_channels_live_chat', 'applied')
ON CONFLICT (name) DO UPDATE SET status = 'applied', applied_at = now();
COMMIT;

NOTIFY pgrst, 'reload schema';

-- Additive migration: Server-only AES-256-GCM encrypted password vault for Super Admin / scoped Country Admin reveal
-- Never stores plaintext passwords; RLS enabled and all public/anon/authenticated privileges revoked.

CREATE TABLE IF NOT EXISTS public.user_password_vault (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  ciphertext text NOT NULL,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_password_vault ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  REVOKE ALL ON public.user_password_vault FROM PUBLIC;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.user_password_vault FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.user_password_vault FROM authenticated;
  END IF;
END $$;

-- P1-T3: Create invites table and enforce invite-only sign-in server-side
--
-- Run this in the Supabase SQL Editor (dashboard > SQL Editor > New query).
-- Safe to replay against a fresh project. Each statement is idempotent.

-- ── 1. Invites table ─────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.invites (
  email TEXT PRIMARY KEY,
  role  TEXT NOT NULL CHECK (role IN ('admin', 'member'))
);

-- ── 2. Row Level Security ─────────────────────────────────────────────────────

ALTER TABLE public.invites ENABLE ROW LEVEL SECURITY;

-- A signed-in Group Member may read their own invite row (e.g. to confirm role).
-- The service_role key (used by server-side admin operations) bypasses RLS
-- automatically, so no explicit service_role policy is needed.
DROP POLICY IF EXISTS "Group Member reads own invite" ON public.invites;
CREATE POLICY "Group Member reads own invite"
  ON public.invites
  FOR SELECT
  TO authenticated
  USING (email = auth.email());

-- ── 3. Seed: Anthony as Admin ─────────────────────────────────────────────────

INSERT INTO public.invites (email, role)
VALUES ('anthonyhill737@gmail.com', 'admin')
ON CONFLICT (email) DO NOTHING;

-- ── 4. Server-side enforcement: reject sign-up for uninvited emails ───────────
--
-- Fires BEFORE a new row is inserted into auth.users (i.e. before any new
-- Supabase Auth user is created). If the email is absent from public.invites
-- the exception bubbles up through the Auth API and the magic-link request
-- fails with a database error — no client code is involved.

CREATE OR REPLACE FUNCTION public.enforce_invite_on_signup()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.invites WHERE email = NEW.email
  ) THEN
    RAISE EXCEPTION 'not_invited'
      USING MESSAGE = 'Email ' || NEW.email || ' is not on the invite list.',
            HINT    = 'Ask the Admin to add your email before signing in.';
  END IF;
  RETURN NEW;
END;
$$;

-- Drop the trigger first so this file is safe to re-run.
DROP TRIGGER IF EXISTS check_invite_before_user_created ON auth.users;

CREATE TRIGGER check_invite_before_user_created
  BEFORE INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_invite_on_signup();

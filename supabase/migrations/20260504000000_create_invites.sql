-- P1-T3: Create invites table (admin-role detection only; open sign-in)
--
-- Run in the Supabase SQL Editor (dashboard > SQL Editor > New query).
-- Safe to replay against a fresh project. Each statement is idempotent.
--
-- IMPORTANT: This migration does NOT restrict who can sign in.
-- Anyone who authenticates via Supabase magic link can use the app.
-- The invites table is only used to grant the "Admin" role (Manage Invites screen).

-- ── 1. Invites table ─────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.invites (
  email TEXT PRIMARY KEY,
  role  TEXT NOT NULL CHECK (role IN ('admin', 'member'))
);

-- ── 2. Row Level Security ─────────────────────────────────────────────────────

ALTER TABLE public.invites ENABLE ROW LEVEL SECURITY;

-- A signed-in user may read their own invite row (to check admin role).
DROP POLICY IF EXISTS "Group Member reads own invite" ON public.invites;
CREATE POLICY "Group Member reads own invite"
  ON public.invites
  FOR SELECT
  TO authenticated
  USING (email = auth.email());

-- ── 3. Seed: Anthony as Admin ─────────────────────────────────────────────────

INSERT INTO public.invites (email, role)
VALUES ('anthonyhill737@gmail.com', 'admin')
ON CONFLICT (email) DO UPDATE SET role = 'admin';

INSERT INTO public.invites (email, role)
VALUES ('anthony.hill@vwa-llc.com', 'admin')
ON CONFLICT (email) DO UPDATE SET role = 'admin';

-- Migration 5: Open access patch
--
-- Run this ONLY if you previously ran migrations 1-4 with the old invite-gating behavior.
-- If you are setting up a fresh project, this file is already incorporated into
-- migrations 1 and 3 — you do NOT need to run it separately.
--
-- What this does:
--   1. Removes the trigger that blocked non-invited users from signing in.
--   2. Updates is_group_member() so any authenticated user can use the app.
--   3. Drops the foreign-key constraints that tied routes/amenities/reports to invites.
--   4. Adds both of Anthony's emails as admin (idempotent).

-- ── 1. Remove signup-blocking trigger ────────────────────────────────────────

DROP TRIGGER IF EXISTS check_invite_before_user_created ON auth.users;
DROP FUNCTION IF EXISTS public.enforce_invite_on_signup();

-- ── 2. Open is_group_member() to all authenticated users ─────────────────────

CREATE OR REPLACE FUNCTION public.is_group_member()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL;
$$;

-- ── 3. Drop FK constraints from routes, group_amenities, reports ──────────────

ALTER TABLE IF EXISTS public.routes
  DROP CONSTRAINT IF EXISTS routes_creator_email_fkey;

ALTER TABLE IF EXISTS public.group_amenities
  DROP CONSTRAINT IF EXISTS group_amenities_creator_email_fkey;

ALTER TABLE IF EXISTS public.reports
  DROP CONSTRAINT IF EXISTS reports_reporter_email_fkey;

-- ── 4. Seed both admin emails ─────────────────────────────────────────────────

INSERT INTO public.invites (email, role)
VALUES ('anthonyhill737@gmail.com', 'admin')
ON CONFLICT (email) DO UPDATE SET role = 'admin';

INSERT INTO public.invites (email, role)
VALUES ('anthony.hill@vwa-llc.com', 'admin')
ON CONFLICT (email) DO UPDATE SET role = 'admin';

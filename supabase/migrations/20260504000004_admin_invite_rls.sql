-- P2-T8: Admin invite management — RLS policies for insert/delete/read-all
--
-- Depends on 20260504000000_create_invites.sql.
-- Safe to replay; all statements are idempotent.

-- ── Helper: returns the current user's role, bypassing RLS ───────────────────
-- SECURITY DEFINER lets the policy check skip the very RLS it is enforcing,
-- avoiding infinite recursion.
CREATE OR REPLACE FUNCTION public.get_my_invite_role()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
BEGIN
  SELECT role INTO v_role FROM public.invites WHERE email = auth.email();
  RETURN v_role;
END;
$$;

-- ── Admin SELECT (all rows) ───────────────────────────────────────────────────
-- Non-admins are still covered by the existing "Group Member reads own invite"
-- policy; Postgres ORs all matching policies for SELECT.
DROP POLICY IF EXISTS "Admin reads all invites" ON public.invites;
CREATE POLICY "Admin reads all invites"
  ON public.invites
  FOR SELECT
  TO authenticated
  USING (get_my_invite_role() = 'admin');

-- ── Admin INSERT ──────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Admin inserts invites" ON public.invites;
CREATE POLICY "Admin inserts invites"
  ON public.invites
  FOR INSERT
  TO authenticated
  WITH CHECK (get_my_invite_role() = 'admin');

-- ── Admin DELETE ──────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Admin deletes invites" ON public.invites;
CREATE POLICY "Admin deletes invites"
  ON public.invites
  FOR DELETE
  TO authenticated
  USING (get_my_invite_role() = 'admin');

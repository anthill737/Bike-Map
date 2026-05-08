-- Restrict Saved Routes visibility: each Group Member sees only their own routes.
-- Previously the SELECT policy allowed all authenticated users to see all routes.
-- Run this in the Supabase SQL Editor if your project was set up before this fix.

DROP POLICY IF EXISTS "Group Member reads routes" ON public.routes;
CREATE POLICY "Group Member reads routes"
  ON public.routes FOR SELECT TO authenticated
  USING (public.is_group_member() AND creator_email = auth.email());

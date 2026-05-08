-- ============================================================
-- BIKE MAP DATABASE SETUP
-- Paste this entire file into the Supabase SQL Editor, click Run.
-- Safe to run multiple times (all statements are idempotent).
-- ============================================================

CREATE EXTENSION IF NOT EXISTS postgis;

-- ── Invites table ─────────────────────────────────────────────────────────────
-- Controls Admin role only. Does NOT restrict sign-in — any authenticated
-- user can use the app without being in this table.

CREATE TABLE IF NOT EXISTS public.invites (
  email TEXT PRIMARY KEY,
  role  TEXT NOT NULL CHECK (role IN ('admin', 'member'))
);

ALTER TABLE public.invites ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Group Member reads own invite" ON public.invites;
CREATE POLICY "Group Member reads own invite"
  ON public.invites FOR SELECT TO authenticated
  USING (email = auth.email());

INSERT INTO public.invites (email, role)
  VALUES ('anthonyhill737@gmail.com', 'admin')
  ON CONFLICT (email) DO UPDATE SET role = 'admin';

INSERT INTO public.invites (email, role)
  VALUES ('anthony.hill@vwa-llc.com', 'admin')
  ON CONFLICT (email) DO UPDATE SET role = 'admin';

-- ── Helper functions ───────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.check_invite_status(p_email TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN EXISTS (SELECT 1 FROM public.invites WHERE email = p_email);
END;
$$;
GRANT EXECUTE ON FUNCTION public.check_invite_status(TEXT) TO anon;

-- Returns true for any signed-in user (no invite required to use the app)
CREATE OR REPLACE FUNCTION public.is_group_member()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL;
$$;

-- ── Routes table ───────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.routes (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT        NOT NULL,
  creator_email TEXT        NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  start_point   JSONB       NOT NULL,
  end_point     JSONB       NOT NULL,
  waypoints     JSONB       NOT NULL DEFAULT '[]',
  group_id      TEXT        NOT NULL DEFAULT 'default'
);

ALTER TABLE public.routes ENABLE ROW LEVEL SECURITY;

-- Each Group Member may only read their own Saved Routes.
DROP POLICY IF EXISTS "Group Member reads routes" ON public.routes;
CREATE POLICY "Group Member reads routes"
  ON public.routes FOR SELECT TO authenticated
  USING (public.is_group_member() AND creator_email = auth.email());

DROP POLICY IF EXISTS "Group Member inserts route" ON public.routes;
CREATE POLICY "Group Member inserts route"
  ON public.routes FOR INSERT TO authenticated
  WITH CHECK (public.is_group_member() AND creator_email = auth.email());

DROP POLICY IF EXISTS "Creator deletes own route" ON public.routes;
CREATE POLICY "Creator deletes own route"
  ON public.routes FOR DELETE TO authenticated
  USING (public.is_group_member() AND creator_email = auth.email());

CREATE INDEX IF NOT EXISTS routes_creator_email_idx ON public.routes (creator_email);

-- ── Group Amenities table ──────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.group_amenities (
  id            UUID                   PRIMARY KEY DEFAULT gen_random_uuid(),
  type          TEXT                   NOT NULL CHECK (type IN ('bathroom', 'water', 'both')),
  name          TEXT                   CHECK (name IS NULL OR char_length(name) <= 100),
  coordinates   GEOGRAPHY(POINT, 4326) NOT NULL,
  photo_url     TEXT,
  creator_email TEXT                   NOT NULL,
  created_at    TIMESTAMPTZ            NOT NULL DEFAULT now()
);

ALTER TABLE public.group_amenities ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Group Member reads group amenities" ON public.group_amenities;
CREATE POLICY "Group Member reads group amenities"
  ON public.group_amenities FOR SELECT TO authenticated
  USING (public.is_group_member());

DROP POLICY IF EXISTS "Group Member inserts group amenity" ON public.group_amenities;
CREATE POLICY "Group Member inserts group amenity"
  ON public.group_amenities FOR INSERT TO authenticated
  WITH CHECK (public.is_group_member() AND creator_email = auth.email());

DROP POLICY IF EXISTS "Creator deletes own group amenity" ON public.group_amenities;
CREATE POLICY "Creator deletes own group amenity"
  ON public.group_amenities FOR DELETE TO authenticated
  USING (public.is_group_member() AND creator_email = auth.email());

CREATE INDEX IF NOT EXISTS group_amenities_coordinates_idx
  ON public.group_amenities USING GIST (coordinates);

-- ── Reports table ──────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.reports (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  amenity_type     TEXT        NOT NULL CHECK (amenity_type IN ('osm', 'group')),
  osm_id           TEXT,
  group_amenity_id UUID        REFERENCES public.group_amenities(id) ON DELETE CASCADE,
  reporter_email   TEXT        NOT NULL,
  note             TEXT        CHECK (note IS NULL OR char_length(note) <= 200),
  active           BOOLEAN     NOT NULL DEFAULT true,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT report_amenity_ref CHECK (
    (amenity_type = 'osm'   AND osm_id IS NOT NULL AND group_amenity_id IS NULL) OR
    (amenity_type = 'group' AND group_amenity_id IS NOT NULL AND osm_id IS NULL)
  )
);

ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Group Member reads reports" ON public.reports;
CREATE POLICY "Group Member reads reports"
  ON public.reports FOR SELECT TO authenticated
  USING (public.is_group_member());

DROP POLICY IF EXISTS "Group Member inserts report" ON public.reports;
CREATE POLICY "Group Member inserts report"
  ON public.reports FOR INSERT TO authenticated
  WITH CHECK (public.is_group_member() AND reporter_email = auth.email());

DROP POLICY IF EXISTS "Group Member marks report fixed" ON public.reports;
CREATE POLICY "Group Member marks report fixed"
  ON public.reports FOR UPDATE TO authenticated
  USING (public.is_group_member())
  WITH CHECK (public.is_group_member());

CREATE INDEX IF NOT EXISTS reports_group_amenity_active_idx
  ON public.reports (group_amenity_id, active) WHERE amenity_type = 'group';

CREATE INDEX IF NOT EXISTS reports_osm_id_active_idx
  ON public.reports (osm_id, active) WHERE amenity_type = 'osm';

-- ── Group amenities helper RPC ─────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.get_group_amenities()
RETURNS TABLE (
  id            UUID,
  type          TEXT,
  name          TEXT,
  lat           DOUBLE PRECISION,
  lng           DOUBLE PRECISION,
  photo_url     TEXT,
  creator_email TEXT,
  created_at    TIMESTAMPTZ
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT
    id, type, name,
    ST_Y(coordinates::geometry) AS lat,
    ST_X(coordinates::geometry) AS lng,
    photo_url, creator_email, created_at
  FROM public.group_amenities
  WHERE public.is_group_member();
$$;
GRANT EXECUTE ON FUNCTION public.get_group_amenities() TO authenticated;

-- ── Admin invite management ────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.get_my_invite_role()
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_role TEXT;
BEGIN
  SELECT role INTO v_role FROM public.invites WHERE email = auth.email();
  RETURN v_role;
END;
$$;

DROP POLICY IF EXISTS "Admin reads all invites" ON public.invites;
CREATE POLICY "Admin reads all invites"
  ON public.invites FOR SELECT TO authenticated
  USING (get_my_invite_role() = 'admin');

DROP POLICY IF EXISTS "Admin inserts invites" ON public.invites;
CREATE POLICY "Admin inserts invites"
  ON public.invites FOR INSERT TO authenticated
  WITH CHECK (get_my_invite_role() = 'admin');

DROP POLICY IF EXISTS "Admin deletes invites" ON public.invites;
CREATE POLICY "Admin deletes invites"
  ON public.invites FOR DELETE TO authenticated
  USING (get_my_invite_role() = 'admin');

-- Signal PostgREST to reload its schema cache immediately
NOTIFY pgrst, 'reload schema';

-- ============================================================
-- VERIFICATION — the Results panel should show exactly 4 rows.
--
-- | table_name      | status   |
-- |-----------------|----------|
-- | group_amenities | EXISTS ✓ |
-- | invites         | EXISTS ✓ |
-- | reports         | EXISTS ✓ |
-- | routes          | EXISTS ✓ |
--
-- If you see fewer than 4 rows, the SQL stopped partway through.
-- Paste this entire file into a New query and click Run again.
-- ============================================================
SELECT
  table_name,
  'EXISTS ✓' AS status
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN ('invites', 'routes', 'group_amenities', 'reports')
ORDER BY table_name;

-- P2-T1: Create routes, group_amenities, and reports tables
--
-- Run in the Supabase SQL Editor (dashboard > SQL Editor > New query).
-- Safe to replay against a fresh project; every statement is idempotent.
-- Requires PostGIS, which is pre-installed on all Supabase projects.
--
-- Any authenticated Supabase user can read/write these tables.
-- The invites table is NOT required for access; it only grants Admin role.

-- ── 0. Extensions ─────────────────────────────────────────────────────────────

CREATE EXTENSION IF NOT EXISTS postgis;

-- ── 1. Helper: is the current JWT holder allowed? ─────────────────────────────
--
-- Returns true for ANY signed-in user (auth.uid() IS NOT NULL).
-- This allows all authenticated users to use routes, amenities, and reports
-- without needing to be on the invites list.

CREATE OR REPLACE FUNCTION public.is_group_member()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL;
$$;

-- ── 2. Routes table ───────────────────────────────────────────────────────────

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

-- Any authenticated user may read all Saved Routes.
DROP POLICY IF EXISTS "Group Member reads routes" ON public.routes;
CREATE POLICY "Group Member reads routes"
  ON public.routes
  FOR SELECT
  TO authenticated
  USING (public.is_group_member());

-- Any authenticated user may save a new Route; creator_email must equal their email.
DROP POLICY IF EXISTS "Group Member inserts route" ON public.routes;
CREATE POLICY "Group Member inserts route"
  ON public.routes
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_group_member() AND creator_email = auth.email());

-- Only the creator may delete their own Saved Route.
DROP POLICY IF EXISTS "Creator deletes own route" ON public.routes;
CREATE POLICY "Creator deletes own route"
  ON public.routes
  FOR DELETE
  TO authenticated
  USING (public.is_group_member() AND creator_email = auth.email());

CREATE INDEX IF NOT EXISTS routes_creator_email_idx ON public.routes (creator_email);

-- ── 3. Group Amenities table ──────────────────────────────────────────────────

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

-- Any authenticated user may view all Group Amenities.
DROP POLICY IF EXISTS "Group Member reads group amenities" ON public.group_amenities;
CREATE POLICY "Group Member reads group amenities"
  ON public.group_amenities
  FOR SELECT
  TO authenticated
  USING (public.is_group_member());

-- Any authenticated user may add a Group Amenity; creator_email must equal their email.
DROP POLICY IF EXISTS "Group Member inserts group amenity" ON public.group_amenities;
CREATE POLICY "Group Member inserts group amenity"
  ON public.group_amenities
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_group_member() AND creator_email = auth.email());

-- Only the creator may delete their own Group Amenity.
DROP POLICY IF EXISTS "Creator deletes own group amenity" ON public.group_amenities;
CREATE POLICY "Creator deletes own group amenity"
  ON public.group_amenities
  FOR DELETE
  TO authenticated
  USING (public.is_group_member() AND creator_email = auth.email());

-- GiST spatial index for efficient bounding-box queries.
CREATE INDEX IF NOT EXISTS group_amenities_coordinates_idx
  ON public.group_amenities USING GIST (coordinates);

-- ── 4. Reports table ──────────────────────────────────────────────────────────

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
    (amenity_type = 'osm'   AND osm_id           IS NOT NULL AND group_amenity_id IS NULL)
    OR
    (amenity_type = 'group' AND group_amenity_id IS NOT NULL AND osm_id           IS NULL)
  )
);

ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

-- Any authenticated user may read reports (to display Warning Badges).
DROP POLICY IF EXISTS "Group Member reads reports" ON public.reports;
CREATE POLICY "Group Member reads reports"
  ON public.reports
  FOR SELECT
  TO authenticated
  USING (public.is_group_member());

-- Any authenticated user may file an Out-of-Order Report; reporter_email must match.
DROP POLICY IF EXISTS "Group Member inserts report" ON public.reports;
CREATE POLICY "Group Member inserts report"
  ON public.reports
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_group_member() AND reporter_email = auth.email());

-- Any authenticated user may Mark Fixed (set active = false) on any report.
DROP POLICY IF EXISTS "Group Member marks report fixed" ON public.reports;
CREATE POLICY "Group Member marks report fixed"
  ON public.reports
  FOR UPDATE
  TO authenticated
  USING (public.is_group_member())
  WITH CHECK (public.is_group_member());

CREATE INDEX IF NOT EXISTS reports_group_amenity_active_idx
  ON public.reports (group_amenity_id, active)
  WHERE amenity_type = 'group';

CREATE INDEX IF NOT EXISTS reports_osm_id_active_idx
  ON public.reports (osm_id, active)
  WHERE amenity_type = 'osm';

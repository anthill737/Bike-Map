-- P2-T1: Create routes, group_amenities, and reports tables
--
-- Run in the Supabase SQL Editor (dashboard > SQL Editor > New query).
-- Safe to replay against a fresh project; every statement is idempotent.
-- Requires PostGIS, which is pre-installed on all Supabase projects.

-- ── 0. Extensions ─────────────────────────────────────────────────────────────

CREATE EXTENSION IF NOT EXISTS postgis;

-- ── 1. Helper: is the current JWT holder an invited Group Member? ──────────────
--
-- SECURITY DEFINER so the function owner bypasses the invites RLS policy
-- (which scopes SELECT to email = auth.email()) while still checking only
-- the calling user's own email via auth.email().

CREATE OR REPLACE FUNCTION public.is_group_member()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.invites WHERE email = auth.email()
  );
$$;

-- ── 2. Routes table ───────────────────────────────────────────────────────────
--
-- Stores Saved Routes.  start_point / end_point / waypoints are JSONB so the
-- client can evolve the shape without schema changes.  waypoints is a JSONB
-- array (e.g. [{"lat":…,"lng":…,"amenity_id":…}]).

CREATE TABLE IF NOT EXISTS public.routes (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT        NOT NULL,
  creator_email TEXT        NOT NULL REFERENCES public.invites(email),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  start_point   JSONB       NOT NULL,
  end_point     JSONB       NOT NULL,
  waypoints     JSONB       NOT NULL DEFAULT '[]',
  group_id      TEXT        NOT NULL DEFAULT 'default'
);

ALTER TABLE public.routes ENABLE ROW LEVEL SECURITY;

-- Any Group Member may read all Saved Routes.
DROP POLICY IF EXISTS "Group Member reads routes" ON public.routes;
CREATE POLICY "Group Member reads routes"
  ON public.routes
  FOR SELECT
  TO authenticated
  USING (public.is_group_member());

-- Any Group Member may save a new Route; creator_email must equal their email.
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
--
-- Stores bathrooms / water stations added by Group Members.
-- Visually distinguished from OSM Amenities on the map.
-- name is optional (≤100 chars); photo_url points to Supabase Storage.

CREATE TABLE IF NOT EXISTS public.group_amenities (
  id            UUID                   PRIMARY KEY DEFAULT gen_random_uuid(),
  type          TEXT                   NOT NULL CHECK (type IN ('bathroom', 'water', 'both')),
  name          TEXT                   CHECK (name IS NULL OR char_length(name) <= 100),
  coordinates   GEOGRAPHY(POINT, 4326) NOT NULL,
  photo_url     TEXT,
  creator_email TEXT                   NOT NULL REFERENCES public.invites(email),
  created_at    TIMESTAMPTZ            NOT NULL DEFAULT now()
);

ALTER TABLE public.group_amenities ENABLE ROW LEVEL SECURITY;

-- Any Group Member may view all Group Amenities.
DROP POLICY IF EXISTS "Group Member reads group amenities" ON public.group_amenities;
CREATE POLICY "Group Member reads group amenities"
  ON public.group_amenities
  FOR SELECT
  TO authenticated
  USING (public.is_group_member());

-- Any Group Member may add a Group Amenity; creator_email must equal their email.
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
--
-- Out-of-Order Reports.  amenity_type distinguishes OSM vs Group Amenities.
-- Exactly one of osm_id / group_amenity_id is populated (enforced by CHECK).
-- Rows are never deleted; Mark Fixed sets active = false.

CREATE TABLE IF NOT EXISTS public.reports (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  amenity_type     TEXT        NOT NULL CHECK (amenity_type IN ('osm', 'group')),
  osm_id           TEXT,
  group_amenity_id UUID        REFERENCES public.group_amenities(id) ON DELETE CASCADE,
  reporter_email   TEXT        NOT NULL REFERENCES public.invites(email),
  note             TEXT        CHECK (note IS NULL OR char_length(note) <= 200),
  active           BOOLEAN     NOT NULL DEFAULT true,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- Exactly one amenity reference must be set, matching amenity_type.
  CONSTRAINT report_amenity_ref CHECK (
    (amenity_type = 'osm'   AND osm_id           IS NOT NULL AND group_amenity_id IS NULL)
    OR
    (amenity_type = 'group' AND group_amenity_id IS NOT NULL AND osm_id           IS NULL)
  )
);

ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

-- Any Group Member may read reports (to display Warning Badges).
DROP POLICY IF EXISTS "Group Member reads reports" ON public.reports;
CREATE POLICY "Group Member reads reports"
  ON public.reports
  FOR SELECT
  TO authenticated
  USING (public.is_group_member());

-- Any Group Member may file an Out-of-Order Report; reporter_email must match.
DROP POLICY IF EXISTS "Group Member inserts report" ON public.reports;
CREATE POLICY "Group Member inserts report"
  ON public.reports
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_group_member() AND reporter_email = auth.email());

-- Any Group Member may Mark Fixed (set active = false) on any report.
DROP POLICY IF EXISTS "Group Member marks report fixed" ON public.reports;
CREATE POLICY "Group Member marks report fixed"
  ON public.reports
  FOR UPDATE
  TO authenticated
  USING (public.is_group_member())
  WITH CHECK (public.is_group_member());

-- Indexes for Warning Badge queries (look up active reports by amenity).
CREATE INDEX IF NOT EXISTS reports_group_amenity_active_idx
  ON public.reports (group_amenity_id, active)
  WHERE amenity_type = 'group';

CREATE INDEX IF NOT EXISTS reports_osm_id_active_idx
  ON public.reports (osm_id, active)
  WHERE amenity_type = 'osm';

-- P2-T6: RPC for fetching Group Amenities with extracted lat/lng
--
-- PostgREST returns GEOGRAPHY columns as WKB hex, so we use a SECURITY DEFINER
-- function to extract lat/lng with PostGIS helpers and enforce the same
-- is_group_member() check that the table's RLS policies use.

CREATE OR REPLACE FUNCTION public.get_group_amenities()
RETURNS TABLE (
  id           UUID,
  type         TEXT,
  name         TEXT,
  lat          DOUBLE PRECISION,
  lng          DOUBLE PRECISION,
  photo_url    TEXT,
  creator_email TEXT,
  created_at   TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    id,
    type,
    name,
    ST_Y(coordinates::geometry) AS lat,
    ST_X(coordinates::geometry) AS lng,
    photo_url,
    creator_email,
    created_at
  FROM public.group_amenities
  WHERE public.is_group_member();
$$;

GRANT EXECUTE ON FUNCTION public.get_group_amenities() TO authenticated;

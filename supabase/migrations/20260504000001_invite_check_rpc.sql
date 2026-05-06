-- P1-T4: Invite-check RPC callable by unauthenticated clients
--
-- Exposes a server-side boolean so the sign-in page can show a "not invited"
-- message before attempting the magic-link OTP flow.  SECURITY DEFINER runs
-- as the function owner and therefore bypasses RLS on public.invites.
-- The server-side trigger from P1-T3 remains the authoritative gate; this
-- function is purely for fast, user-friendly pre-validation.

CREATE OR REPLACE FUNCTION public.check_invite_status(p_email TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN EXISTS (SELECT 1 FROM public.invites WHERE email = p_email);
END;
$$;

-- Allow unauthenticated (anon) callers to invoke the function.
GRANT EXECUTE ON FUNCTION public.check_invite_status(TEXT) TO anon;

-- Retire unreachable row-level policies from the permanently retired CLUB_ADMIN role.
-- The role is no longer assignable; keep the policy surface aligned with supported roles.
DROP POLICY IF EXISTS "club admin updates own club profile" ON public.league_clubs;
DROP POLICY IF EXISTS "club admin manages own lineup" ON public.match_lineups;

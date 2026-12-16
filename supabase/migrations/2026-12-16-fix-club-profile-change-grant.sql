-- public.review_club_profile_change(bigint,text,text) (part of the repo's
-- own 2026-11-club-profile-approval.sql design) had no EXECUTE grant at
-- all, found while wiring its admin screen. Fixed.
begin;
revoke all on function public.review_club_profile_change(bigint, text, text) from public, anon;
grant execute on function public.review_club_profile_change(bigint, text, text) to authenticated;
commit;
notify pgrst, 'reload schema';

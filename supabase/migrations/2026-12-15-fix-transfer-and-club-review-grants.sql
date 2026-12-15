-- Two more functions from the 2026-12-12 batch were found, while wiring
-- their admin screens, to have no EXECUTE grant at all (not even
-- authenticated) — a second instance of the same mistake already fixed
-- for open_polls/cast_poll_vote. Fixed here.
begin;
revoke all on function public.decide_transfer(bigint, boolean) from public, anon;
grant execute on function public.decide_transfer(bigint, boolean) to authenticated;

revoke all on function public.review_club_registration_application(uuid, text, text) from public, anon;
grant execute on function public.review_club_registration_application(uuid, text, text) to authenticated;
commit;
notify pgrst, 'reload schema';

-- Full RPC-vs-database cross-check sweep (2026-12-17): found 8 more SECURITY DEFINER
-- functions that were reachable by `anon` even though each one checks for an admin role
-- (SUPER_ADMIN, or SUPER_ADMIN/DEVELOPER) internally and raises an exception for anyone
-- else. The internal checks meant no real exploit was possible, but the grant itself was
-- wrong: an unauthenticated request could call these and only fail on the role check,
-- rather than being refused at the privilege layer the way every other admin-only RPC in
-- this project is. This is the same class of bug fixed earlier this cycle in
-- 2026-12-15-harden-admin-rpc-grants.sql, just caught on a later, wider sweep.
--
-- None of these had a migration file of their own before now (they predate the migration
-- history actually captured in this repo); this file both tightens the grant and gives
-- them a record here for the first time.

revoke all on function public.admin_close_player_report(uuid, text, text) from public, anon;
revoke all on function public.admin_delete_cup_tie(bigint) from public, anon;
revoke all on function public.admin_file_player_report(text, uuid, text, text) from public, anon;
revoke all on function public.admin_match_disputes() from public, anon;
revoke all on function public.admin_share_player_report(uuid) from public, anon;
revoke all on function public.admin_transfer_requests() from public, anon;
revoke all on function public.list_match_ops_notifications_admin() from public, anon;
revoke all on function public.resend_match_ops_notification(uuid) from public, anon;

grant execute on function public.admin_close_player_report(uuid, text, text) to authenticated;
grant execute on function public.admin_delete_cup_tie(bigint) to authenticated;
grant execute on function public.admin_file_player_report(text, uuid, text, text) to authenticated;
grant execute on function public.admin_match_disputes() to authenticated;
grant execute on function public.admin_share_player_report(uuid) to authenticated;
grant execute on function public.admin_transfer_requests() to authenticated;
grant execute on function public.list_match_ops_notifications_admin() to authenticated;
grant execute on function public.resend_match_ops_notification(uuid) to authenticated;

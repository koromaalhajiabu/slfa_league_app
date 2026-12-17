-- Per product decision (2026-12-17): the SLFA League App has no place for players or
-- club managers to file reports, disputes, or transfer requests. CLUB_ADMIN was already
-- retired and blocked from being provisioned to anyone, so this whole layer was already
-- unreachable; this migration removes it outright instead of leaving it dormant.
-- player_reports, match_disputes and player_transfer_requests were all confirmed empty
-- (0 rows) before this ran, so nothing is lost.
--
-- Note: the League Admin portal's "Competition disputes" panel read directly from
-- match_disputes (a genuinely reachable, if permanently-empty, read-only view for the
-- LEAGUE_ADMIN role, unrelated to CLUB_ADMIN). That panel has been removed from
-- league-admin.html / league-admin.js in this same change, since there was never any way
-- for a dispute to be filed into that table in the first place (the only insert path was
-- the CLUB_ADMIN-gated raise_match_dispute, purged below). The League Admin's own
-- disciplinary-case-referral feature (league_admin_disciplinary_cases) is untouched.

-- 1. Strip the three retired tables out of export_data's full_backup list first, so a
--    backup taken after this migration never references a dropped table.
create or replace function public.export_data(p_name text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  result jsonb := '{}'::jsonb;
  piece jsonb;
  tbl text;
  backup_tables text[] := array[
    'account_cleanup_log','account_status_log','app_settings','application_control','clean_sheets','club_alerts',
    'club_announcements','club_profile_change_audit','club_profile_change_requests','club_registration_applications',
    'club_squad','competition_rules','disciplinary_actions','disciplinary_rules','email_outbox','fan_reports',
    'fm_activity','fm_admins','fm_events','fm_fixtures','fm_leagues','fm_players','fm_system','fm_teams',
    'league_alerts','league_board_members','league_clubs','league_role_responsibilities','league_standings',
    'league_verification_audit','league_verification_requests','leagues','man_of_the_match','match_audit_log',
    'match_comments','match_events','match_lineups','match_predictions','match_referee_assignments',
    'match_result_changes','match_results','match_team_sheets','matches','media_posts','motm_awards','my_favorite_clubs',
    'player_registration_history','player_suspension_flags',
    'poll_options','poll_votes','polls','public_squad_photos','referee_offline_submissions',
    'role_access_requests','role_change_log','role_invitations','seasons','squad_transfers','suspension_rules',
    'suspensions','system_pause','system_pause_log','top_assists','top_scorers','user_favorite_clubs','user_profiles'
  ];
begin
  if app_role() <> 'SUPER_ADMIN' then
    raise exception 'Only the Super Admin can download data';
  end if;

  insert into public.export_audit (user_id, export_name) values (auth.uid(), p_name);

  if p_name = 'matches' then
    select coalesce(jsonb_agg(to_jsonb(x) order by x.match_date), '[]'::jsonb) into result from (
      select id, match_date, venue, home_team, away_team, home_score, away_score, match_status from public.matches
    ) x;
  elsif p_name = 'standings' then
    select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into result from public.league_standings x;
  elsif p_name = 'suspensions' then
    select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into result from (
      select s.id, sq.player_name, lc.club_name, s.reason, s.matches_total, s.matches_served,
             (s.matches_total - s.matches_served) as matches_left, s.status, s.created_at
      from public.suspensions s
      left join public.club_squad sq on sq.id = s.player_id
      left join public.league_clubs lc on lc.id = sq.club_id
    ) x;
  elsif p_name = 'full_backup' then
    foreach tbl in array backup_tables loop
      execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from public.%I t', tbl) into piece;
      result := result || jsonb_build_object(tbl, piece);
    end loop;
    result := jsonb_build_object('exported_at', now(), 'tables', result);
  else
    raise exception 'Unknown export';
  end if;
  return result;
end $function$;

-- 2. Drop the RPC surface built for CLUB_ADMIN report/dispute/transfer filing, and the
--    Super Admin review counterparts built to go with it.
drop function if exists public.admin_close_player_report(uuid, text, text);
drop function if exists public.admin_file_player_report(text, uuid, text, text);
drop function if exists public.admin_match_disputes();
drop function if exists public.admin_player_reports();
drop function if exists public.admin_share_player_report(uuid);
drop function if exists public.admin_transfer_requests();
drop function if exists public.club_player_reports();
drop function if exists public.confirm_player_transfer_request(uuid, boolean, text);
drop function if exists public.decide_match_dispute(bigint, text, text);
drop function if exists public.list_my_transfer_requests();
drop function if exists public.my_match_disputes();
drop function if exists public.raise_match_dispute(bigint, text, text);
drop function if exists public.respond_to_player_report(uuid, text);
drop function if exists public.submit_player_transfer_request(text, text, text, text, text, date, date, text, jsonb);
drop function if exists public.complete_player_transfer_request(uuid);
drop function if exists public.auto_return_expired_loans();
drop function if exists public.return_expired_loans();
drop function if exists public.player_eligibility_problem(bigint);

-- 3. Drop the three tables themselves. CASCADE removes their RLS policies and the
--    triggers attached to them.
drop table if exists public.player_reports cascade;
drop table if exists public.match_disputes cascade;
drop table if exists public.player_transfer_requests cascade;

-- 4. Drop the now-orphaned trigger functions that existed only to serve those tables.
drop function if exists public.apply_approved_transfer();
drop function if exists public.trg_alert_report_filed();
drop function if exists public.trg_alert_report_shared();
drop function if exists public.stamp_player_report_times();
drop function if exists public.trg_alert_transfer_filed();

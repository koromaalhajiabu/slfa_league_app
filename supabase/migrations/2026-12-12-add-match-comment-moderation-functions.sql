-- Reconciliation file: records a migration applied directly to this
-- project on 2026-12-12 with no matching repo file at the time.
-- Adds admin moderation + public display RPCs for the existing
-- public.match_comments table. Submission (submit_match_comment) remains
-- deliberately revoked per 2026-11-24-retire-test-portal-and-fan-engagement.sql
-- — these RPCs only read/moderate existing rows, they do not reopen
-- submission. Admin RPC grants were tightened on 2026-12-15 — see
-- 2026-12-15-harden-admin-rpc-grants.sql.

begin;

create or replace function public.admin_list_match_comments(p_status text default 'PENDING')
returns table(id bigint, match_id bigint, home_team text, away_team text, fan_name text, body text, status text, created_at timestamptz)
language plpgsql security definer set search_path to 'public'
as $function$
begin
  if app_role() not in ('SUPER_ADMIN','DEVELOPER') then raise exception 'Only the Super Admin can review comments.'; end if;
  return query
    select c.id, c.match_id, m.home_team, m.away_team, c.fan_name, c.body, c.status, c.created_at
    from match_comments c join matches m on m.id = c.match_id
    where p_status is null or c.status = p_status
    order by c.created_at desc
    limit 300;
end;
$function$;

create or replace function public.moderate_match_comment(p_id bigint, p_decision text)
returns void
language plpgsql security definer set search_path to 'public'
as $function$
begin
  if app_role() not in ('SUPER_ADMIN','DEVELOPER') then raise exception 'Only the Super Admin can moderate comments.'; end if;
  if p_decision not in ('APPROVED','REJECTED') then raise exception 'Decision must be APPROVED or REJECTED.'; end if;
  update match_comments set status = p_decision, reviewed_at = now() where id = p_id and status = 'PENDING';
  if not found then raise exception 'This comment is not awaiting review.'; end if;
end;
$function$;

create or replace function public.public_match_comments(p_match_id bigint)
returns table(fan_name text, body text, created_at timestamptz)
language sql stable security definer set search_path to 'public'
as $function$
  select c.fan_name, c.body, c.created_at from match_comments c
  where c.match_id = p_match_id and c.status = 'APPROVED'
  order by c.created_at asc;
$function$;

revoke all on function public.admin_list_match_comments(text), public.moderate_match_comment(bigint, text) from public, anon;
grant execute on function public.admin_list_match_comments(text), public.moderate_match_comment(bigint, text) to authenticated;
grant execute on function public.public_match_comments(bigint) to anon, authenticated;

commit;
notify pgrst, 'reload schema';

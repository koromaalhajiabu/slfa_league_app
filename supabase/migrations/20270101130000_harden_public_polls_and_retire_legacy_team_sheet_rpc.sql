-- Security and matchday hardening — 1 January 2027.
-- Retires an old Club Admin team-sheet entry point. The current Team Official
-- portal uses submit_match_team_sheet_with_staff and named bench-staff fields.
-- New public poll sessions use 256-bit cryptographic per-browser tokens.

begin;

revoke all on function public.submit_team_sheet(bigint, bigint[], bigint[])
  from public, anon, authenticated;

grant execute on function public.submit_match_team_sheet_with_staff(
  bigint, bigint[], bigint[], text, text, text, text, text
) to authenticated;

create or replace function public.open_polls(p_voter_key text default null)
returns table(
  poll_id bigint,
  question text,
  option_id bigint,
  label text,
  votes bigint,
  already_voted boolean
)
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if p_voter_key is not null
     and p_voter_key !~ '^(pv_[0-9a-f]{48}|pv2_[0-9a-f]{64})$' then
    raise exception 'A valid secure poll session is required.';
  end if;

  return query
    select
      p.id,
      p.question,
      o.id,
      o.label,
      (select count(*) from public.poll_votes v where v.option_id = o.id)::bigint,
      coalesce(
        p_voter_key is not null
        and exists (
          select 1
          from public.poll_votes v2
          where v2.poll_id = p.id and v2.voter_key = p_voter_key
        ),
        false
      )
    from public.polls p
    join public.poll_options o on o.poll_id = p.id
    where p.is_open
    order by p.created_at desc, o.sort_order;
end;
$function$;

create or replace function public.cast_poll_vote(
  p_poll_id bigint,
  p_option_id bigint,
  p_voter_key text
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if coalesce(p_voter_key, '') !~ '^(pv_[0-9a-f]{48}|pv2_[0-9a-f]{64})$' then
    raise exception 'A valid secure poll session is required.';
  end if;

  if not exists (
    select 1 from public.polls
    where id = p_poll_id and is_open = true
  ) then
    raise exception 'This poll is closed.';
  end if;

  if not exists (
    select 1 from public.poll_options
    where id = p_option_id and poll_id = p_poll_id
  ) then
    raise exception 'That option is not part of this poll.';
  end if;

  insert into public.poll_votes (poll_id, voter_key, option_id)
  values (p_poll_id, p_voter_key, p_option_id);
exception
  when unique_violation then
    raise exception 'You have already voted in this poll.';
end;
$function$;

revoke all on function public.open_polls(text), public.cast_poll_vote(bigint, bigint, text)
  from public;
grant execute on function public.open_polls(text), public.cast_poll_vote(bigint, bigint, text)
  to anon, authenticated;

commit;
notify pgrst, 'reload schema';

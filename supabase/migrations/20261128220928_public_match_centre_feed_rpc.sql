-- Public Match Centre read path: consolidate three bounded table reads into one REST/RPC request.
-- SECURITY INVOKER is intentional: public.matches RLS remains the source of row access.
create or replace function public.get_public_match_centre_matches(
  p_current_limit integer default 100,
  p_history_limit integer default 48,
  p_undated_limit integer default 48
)
returns table (
  id bigint,
  match_date timestamptz,
  venue text,
  match_status text,
  match_minute integer,
  status_set_at timestamptz,
  current_half smallint,
  league_id bigint,
  season_id bigint,
  home_team character varying,
  away_team character varying,
  home_score integer,
  away_score integer,
  motm_name character varying,
  motm_jersey_number integer,
  feed_group text
)
language sql
stable
security invoker
set search_path = ''
as $function$
  with bounds as (
    select date_trunc('day', now() at time zone 'UTC') at time zone 'UTC' as day_start
  ),
  current_rows as (
    select
      m.id, m.match_date, m.venue, m.match_status, m.match_minute,
      m.status_set_at, m.current_half, m.league_id, m.season_id,
      m.home_team, m.away_team, m.home_score, m.away_score,
      m.motm_name, m.motm_jersey_number,
      'current'::text as feed_group,
      0 as feed_order
    from public.matches as m
    cross join bounds as b
    where m.match_date >= b.day_start
    order by m.match_date asc, m.id asc
    limit least(greatest(coalesce(p_current_limit, 100), 1), 100)
  ),
  recent_rows as (
    select
      m.id, m.match_date, m.venue, m.match_status, m.match_minute,
      m.status_set_at, m.current_half, m.league_id, m.season_id,
      m.home_team, m.away_team, m.home_score, m.away_score,
      m.motm_name, m.motm_jersey_number,
      'recent'::text as feed_group,
      1 as feed_order
    from public.matches as m
    cross join bounds as b
    where m.match_date < b.day_start
    order by m.match_date desc, m.id desc
    limit least(greatest(coalesce(p_history_limit, 48), 1), 100)
  ),
  undated_rows as (
    select
      m.id, m.match_date, m.venue, m.match_status, m.match_minute,
      m.status_set_at, m.current_half, m.league_id, m.season_id,
      m.home_team, m.away_team, m.home_score, m.away_score,
      m.motm_name, m.motm_jersey_number,
      'undated'::text as feed_group,
      2 as feed_order
    from public.matches as m
    where m.match_date is null
    order by m.id desc
    limit least(greatest(coalesce(p_undated_limit, 48), 1), 100)
  ),
  combined as (
    select * from current_rows
    union all
    select * from recent_rows
    union all
    select * from undated_rows
  )
  select
    id, match_date, venue, match_status, match_minute,
    status_set_at, current_half, league_id, season_id,
    home_team, away_team, home_score, away_score,
    motm_name, motm_jersey_number, feed_group
  from combined
  order by
    feed_order,
    case when feed_order = 0 then match_date end asc nulls last,
    case when feed_order = 1 then match_date end desc nulls last,
    case when feed_order = 2 then id end desc;
$function$;

revoke all on function public.get_public_match_centre_matches(integer, integer, integer) from public;
grant execute on function public.get_public_match_centre_matches(integer, integer, integer) to anon, authenticated;
comment on function public.get_public_match_centre_matches(integer, integer, integer)
  is 'Bounded public Match Centre feed. SECURITY INVOKER preserves matches table RLS; returns current, recent and undated rows in one request.';
notify pgrst, 'reload schema';

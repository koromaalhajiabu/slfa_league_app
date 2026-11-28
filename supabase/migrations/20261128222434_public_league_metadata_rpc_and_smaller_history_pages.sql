-- Consolidate public league metadata into one invoker-rights read and
-- reduce the initial dated/undated history page while keeping 100 current rows.
create or replace function public.get_public_league_metadata()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $function$
  select jsonb_build_object(
    'leagues',
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', l.id,
          'name', l.name,
          'logo_url', l.logo_url,
          'competition_type', l.competition_type,
          'gender_category', l.gender_category,
          'description', l.description,
          'sort_order', l.sort_order,
          'season_id', l.season_id,
          'start_date', l.start_date,
          'end_date', l.end_date,
          'venue', l.venue,
          'format_details', l.format_details
        )
        order by l.sort_order asc nulls last, l.id asc
      )
      from public.leagues as l
      where l.is_active is true
    ), '[]'::jsonb),
    'clubs',
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', c.id,
          'league_id', c.league_id,
          'club_name', c.club_name,
          'logo_url', c.logo_url,
          'stadium', c.stadium,
          'city', c.city,
          'founded_year', c.founded_year,
          'about', c.about
        )
        order by c.club_name asc, c.id asc
      )
      from public.league_clubs as c
      where c.is_active is true
    ), '[]'::jsonb),
    'seasons',
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', s.id,
          'name', s.name,
          'start_date', s.start_date,
          'end_date', s.end_date,
          'is_current', s.is_current
        )
        order by s.start_date desc nulls last, s.id desc
      )
      from public.seasons as s
    ), '[]'::jsonb)
  );
$function$;

revoke all on function public.get_public_league_metadata() from public;
grant execute on function public.get_public_league_metadata() to anon, authenticated;

create or replace function public.get_public_match_centre_matches(
  p_current_limit integer default 100,
  p_history_limit integer default 24,
  p_undated_limit integer default 24
)
returns table(
  id bigint,
  match_date timestamp with time zone,
  venue text,
  match_status text,
  match_minute integer,
  status_set_at timestamp with time zone,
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
    limit least(greatest(coalesce(p_history_limit, 24), 1), 100)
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
    limit least(greatest(coalesce(p_undated_limit, 24), 1), 100)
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

notify pgrst, 'reload schema';

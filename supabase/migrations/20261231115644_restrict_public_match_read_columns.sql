-- Keep anonymous access limited to fields consumed by the public competition interface.
-- RLS continues to control which rows are visible; column grants prevent public reads
-- of staff IDs, operational explanations, submission identities and internal timestamps.

REVOKE SELECT ON TABLE public.matches FROM anon;
GRANT SELECT (
  id, match_date, venue, match_status, match_minute, status_set_at, current_half,
  league_id, season_id, home_team, away_team, home_score, away_score,
  motm_name, motm_jersey_number
) ON TABLE public.matches TO anon;

REVOKE SELECT ON TABLE public.match_events FROM anon;
GRANT SELECT (
  id, match_id, event_type, team_name, player_name, player_off_name,
  assist_player_name, minute, half, published_at
) ON TABLE public.match_events TO anon;

REVOKE SELECT ON TABLE public.match_lineups FROM anon;
GRANT SELECT (
  id, match_id, club_id, player_id, is_starter
) ON TABLE public.match_lineups TO anon;

-- Public result rows only need the official score and confirmation state.
REVOKE SELECT ON TABLE public.match_results FROM anon;
GRANT SELECT (
  id, match_id, home_team, away_team, home_goals, away_goals, status, confirmed_at
) ON TABLE public.match_results TO anon;

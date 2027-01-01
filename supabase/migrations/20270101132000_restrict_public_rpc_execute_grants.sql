-- Keep intended public SLFA RPCs available to the Data API roles,
-- but remove generic EXECUTE inheritance from PostgreSQL PUBLIC.
REVOKE EXECUTE ON FUNCTION
  public.cup_bracket(bigint,bigint),
  public.get_push_public_key(),
  public.log_app_event(text),
  public.public_match_comments(bigint)
FROM PUBLIC;

GRANT EXECUTE ON FUNCTION
  public.cup_bracket(bigint,bigint),
  public.get_push_public_key(),
  public.log_app_event(text),
  public.public_match_comments(bigint)
TO anon, authenticated;

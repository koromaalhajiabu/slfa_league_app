-- These compatibility views are read-only for anonymous visitors.
-- Keep SELECT (used by public player/fan interfaces) but do not expose DML through views.
REVOKE INSERT, UPDATE, DELETE ON TABLE
  public.my_favorite_clubs,
  public.player_suspension_flags,
  public.public_squad_photos
FROM anon;

-- Client roles must not receive blanket privileges on future public tables.
-- New public tables must explicitly declare their grants and RLS policies.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated;

-- MAINTAIN permits VACUUM, ANALYZE, CLUSTER and REINDEX operations; it is not
-- required by the public app or authenticated browser clients.
REVOKE MAINTAIN ON ALL TABLES IN SCHEMA public FROM anon, authenticated;

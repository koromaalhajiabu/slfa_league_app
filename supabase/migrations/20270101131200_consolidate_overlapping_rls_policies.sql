-- Consolidate overlapping permissive RLS policies without widening access.
-- Existing permissive policies combine with OR. This migration replaces each
-- affected table/command set with one equivalent policy for anon and one for
-- authenticated. It preserves each API role's original effective predicate.
-- Restrictive policies are not altered. Custom database roles cause a hard stop
-- so an unexpected role boundary is never silently removed.

DO $merge$
DECLARE
  g record;
  r text;
  v_using text;
  v_check text;
  v_pol record;
  v_policy_name text;
BEGIN
  CREATE TEMP TABLE _slfa_merge_targets (
    tablename text NOT NULL,
    cmd text NOT NULL
  ) ON COMMIT DROP;

  INSERT INTO _slfa_merge_targets(tablename,cmd) VALUES
    ('application_control','SELECT'),
    ('club_squad','SELECT'),
    ('disciplinary_actions','SELECT'),
    ('league_clubs','INSERT'),
    ('league_clubs','UPDATE'),
    ('match_commissioner_reports','SELECT'),
    ('match_commissioner_reports','UPDATE'),
    ('match_events','INSERT'),
    ('match_events','SELECT'),
    ('match_team_sheets','SELECT'),
    ('matches','INSERT'),
    ('matches','UPDATE'),
    ('media_posts','SELECT'),
    ('media_posts','UPDATE'),
    ('privacy_requests','SELECT'),
    ('push_subscriptions','INSERT'),
    ('role_change_log','SELECT'),
    ('user_profiles','SELECT');

  CREATE TEMP TABLE _slfa_merge_plan (
    tablename text NOT NULL,
    cmd text NOT NULL,
    role_name text NOT NULL,
    using_expr text,
    check_expr text
  ) ON COMMIT DROP;

  FOR g IN SELECT * FROM _slfa_merge_targets ORDER BY tablename,cmd LOOP
    IF EXISTS (
      SELECT 1
      FROM pg_policies pol
      WHERE pol.schemaname='public'
        AND pol.tablename=g.tablename
        AND pol.cmd=g.cmd
        AND pol.permissive='PERMISSIVE'
        AND NOT (pol.roles <@ ARRAY['anon','authenticated','public']::name[])
    ) THEN
      RAISE EXCEPTION 'Unexpected custom role policy found on %.% ; review manually before consolidation.', g.tablename, g.cmd;
    END IF;

    FOR r IN SELECT unnest(ARRAY['anon','authenticated']::text[]) LOOP
      SELECT
        string_agg('(' || pol.qual || ')', ' OR ' ORDER BY pol.policyname)
          FILTER (WHERE pol.qual IS NOT NULL),
        string_agg(
          '(' ||
          CASE
            WHEN g.cmd='UPDATE' THEN coalesce(pol.with_check,pol.qual)
            WHEN g.cmd='INSERT' THEN coalesce(pol.with_check,'true')
            ELSE pol.with_check
          END || ')',
          ' OR ' ORDER BY pol.policyname
        ) FILTER (
          WHERE CASE
            WHEN g.cmd='UPDATE' THEN coalesce(pol.with_check,pol.qual)
            WHEN g.cmd='INSERT' THEN coalesce(pol.with_check,'true')
            ELSE pol.with_check
          END IS NOT NULL
        )
      INTO v_using,v_check
      FROM pg_policies pol
      WHERE pol.schemaname='public'
        AND pol.tablename=g.tablename
        AND pol.cmd=g.cmd
        AND pol.permissive='PERMISSIVE'
        AND (pol.roles @> ARRAY['public']::name[] OR pol.roles @> ARRAY[r::name]);

      IF v_using IS NOT NULL OR v_check IS NOT NULL THEN
        INSERT INTO _slfa_merge_plan(tablename,cmd,role_name,using_expr,check_expr)
        VALUES(g.tablename,g.cmd,r,v_using,v_check);
      END IF;
    END LOOP;
  END LOOP;

  -- Drop only the permissive source policies in the reviewed groups.
  -- Restrictive policies and all unrelated policies remain unchanged.
  FOR v_pol IN
    SELECT pp.tablename,pp.policyname
    FROM pg_policies pp
    JOIN _slfa_merge_targets t ON t.tablename=pp.tablename AND t.cmd=pp.cmd
    WHERE pp.schemaname='public'
      AND pp.permissive='PERMISSIVE'
      AND pp.roles <@ ARRAY['anon','authenticated','public']::name[]
  LOOP
    EXECUTE format('DROP POLICY %I ON public.%I',v_pol.policyname,v_pol.tablename);
  END LOOP;

  FOR v_pol IN SELECT * FROM _slfa_merge_plan ORDER BY tablename,cmd,role_name LOOP
    v_policy_name := 'slfa_rls_' || v_pol.tablename || '_' || lower(v_pol.cmd) || '_' || v_pol.role_name;
    IF v_pol.cmd='SELECT' THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I AS PERMISSIVE FOR SELECT TO %I USING (%s)',
        v_policy_name,v_pol.tablename,v_pol.role_name,v_pol.using_expr
      );
    ELSIF v_pol.cmd='INSERT' THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I AS PERMISSIVE FOR INSERT TO %I WITH CHECK (%s)',
        v_policy_name,v_pol.tablename,v_pol.role_name,v_pol.check_expr
      );
    ELSIF v_pol.cmd='UPDATE' THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I AS PERMISSIVE FOR UPDATE TO %I USING (%s) WITH CHECK (%s)',
        v_policy_name,v_pol.tablename,v_pol.role_name,v_pol.using_expr,v_pol.check_expr
      );
    END IF;
  END LOOP;

  -- Resolve the one Auth RLS init-plan warning by evaluating auth.uid() once.
  ALTER POLICY "developer update own profile only" ON public.user_profiles
    USING ((id = (SELECT auth.uid())) AND (app_role() = 'DEVELOPER'))
    WITH CHECK ((id = (SELECT auth.uid())) AND (app_role() = 'DEVELOPER'));

  -- These legacy compatibility RPCs only raise a fixed retirement message.
  -- They perform no privileged operation, so SECURITY INVOKER is sufficient
  -- and preserves the user-facing response from the old League Admin page.
  ALTER FUNCTION public.admin_assign_league_admin(text,bigint) SECURITY INVOKER;
  ALTER FUNCTION public.admin_revoke_league_admin(bigint) SECURITY INVOKER;
END
$merge$;

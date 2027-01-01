-- Expand overlapping FOR ALL and command-specific permissive policies.
-- This is semantics-preserving for the API roles: PostgreSQL combines
-- permissive policies with OR, so the exact source predicates are OR-combined
-- per role and per command. FOR ALL policies are expanded into SELECT/INSERT/
-- UPDATE/DELETE rules. Restrictive policies are never modified.
-- A custom database role on a target table causes a hard stop for manual review.

DO $merge$
DECLARE
  g record;
  a text;
  r text;
  v_using text;
  v_check text;
  v_pol record;
  v_policy_name text;
BEGIN
  CREATE TEMP TABLE _slfa_all_targets(tablename text PRIMARY KEY) ON COMMIT DROP;
  INSERT INTO _slfa_all_targets VALUES
   ('app_settings'),('clean_sheets'),('club_announcements'),('club_squad'),
   ('league_admin_assignments'),('league_division_settings'),('league_movement_records'),
   ('leagues'),('role_invitations'),('top_assists'),('top_scorers');

  CREATE TEMP TABLE _slfa_all_plan(
    tablename text,cmd text,role_name text,using_expr text,check_expr text
  ) ON COMMIT DROP;

  FOR g IN SELECT tablename FROM _slfa_all_targets ORDER BY tablename LOOP
    IF EXISTS (
      SELECT 1 FROM pg_policies pol
      WHERE pol.schemaname='public' AND pol.tablename=g.tablename
        AND pol.permissive='PERMISSIVE'
        AND pol.cmd IN ('ALL','SELECT','INSERT','UPDATE','DELETE')
        AND NOT (pol.roles <@ ARRAY['anon','authenticated','public']::name[])
    ) THEN
      RAISE EXCEPTION 'Unexpected custom role policy found on public.% ; review manually before consolidation.',g.tablename;
    END IF;

    FOR a IN SELECT unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE']::text[]) LOOP
      FOR r IN SELECT unnest(ARRAY['anon','authenticated']::text[]) LOOP
        SELECT
          string_agg('('||pol.qual||')',' OR ' ORDER BY pol.policyname)
            FILTER (WHERE pol.qual IS NOT NULL),
          string_agg(
            '('||
            CASE
              WHEN a='UPDATE' THEN coalesce(pol.with_check,pol.qual)
              WHEN a='INSERT' AND pol.cmd='ALL' THEN coalesce(pol.with_check,pol.qual,'true')
              WHEN a='INSERT' THEN coalesce(pol.with_check,'true')
              ELSE pol.with_check
            END||')',
            ' OR ' ORDER BY pol.policyname
          ) FILTER (
            WHERE CASE
              WHEN a='UPDATE' THEN coalesce(pol.with_check,pol.qual)
              WHEN a='INSERT' AND pol.cmd='ALL' THEN coalesce(pol.with_check,pol.qual,'true')
              WHEN a='INSERT' THEN coalesce(pol.with_check,'true')
              ELSE pol.with_check
            END IS NOT NULL
          )
        INTO v_using,v_check
        FROM pg_policies pol
        WHERE pol.schemaname='public'
          AND pol.tablename=g.tablename
          AND pol.permissive='PERMISSIVE'
          AND pol.cmd IN ('ALL',a)
          AND (pol.roles @> ARRAY['public']::name[] OR pol.roles @> ARRAY[r::name]);

        IF v_using IS NOT NULL OR v_check IS NOT NULL THEN
          INSERT INTO _slfa_all_plan VALUES(g.tablename,a,r,v_using,v_check);
        END IF;
      END LOOP;
    END LOOP;
  END LOOP;

  FOR v_pol IN
    SELECT pp.tablename,pp.policyname
    FROM pg_policies pp
    JOIN _slfa_all_targets t ON t.tablename=pp.tablename
    WHERE pp.schemaname='public'
      AND pp.permissive='PERMISSIVE'
      AND pp.cmd IN ('ALL','SELECT','INSERT','UPDATE','DELETE')
      AND pp.roles <@ ARRAY['anon','authenticated','public']::name[]
  LOOP
    EXECUTE format('DROP POLICY %I ON public.%I',v_pol.policyname,v_pol.tablename);
  END LOOP;

  FOR v_pol IN SELECT * FROM _slfa_all_plan ORDER BY tablename,cmd,role_name LOOP
    v_policy_name:='slfa_rls_'||v_pol.tablename||'_'||lower(v_pol.cmd)||'_'||v_pol.role_name;
    IF v_pol.cmd='SELECT' OR v_pol.cmd='DELETE' THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I AS PERMISSIVE FOR %s TO %I USING (%s)',
        v_policy_name,v_pol.tablename,v_pol.cmd,v_pol.role_name,v_pol.using_expr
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
END
$merge$;

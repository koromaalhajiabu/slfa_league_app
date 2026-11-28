create schema if not exists private;

create or replace function private.developer_ops_snapshot()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare v_result jsonb;
begin
  if public.app_role() is distinct from 'DEVELOPER' then
    raise exception 'Only the Technical Director can view operational diagnostics.'
      using errcode = '42501';
  end if;

  select jsonb_build_object(
    'checked_at', pg_catalog.now(),
    'database_name', pg_catalog.current_database(),
    'database_size_bytes', pg_catalog.pg_database_size(pg_catalog.current_database()),
    'total_sessions', (select count(*) from pg_catalog.pg_stat_activity),
    'active_sessions', (select count(*) from pg_catalog.pg_stat_activity where state = 'active'),
    'scheduled_jobs', (select count(*) from cron.job where active),
    'failed_jobs_24h', (select count(*) from cron.job_run_details where status='failed' and start_time>=pg_catalog.now()-interval '24 hours'),
    'successful_jobs_24h', (select count(*) from cron.job_run_details where status='succeeded' and start_time>=pg_catalog.now()-interval '24 hours'),
    'recent_failed_jobs', coalesce((
      select jsonb_agg(jsonb_build_object('job_id',d.jobid,'job_name',j.jobname,'started_at',d.start_time,'message',left(coalesce(d.return_message,''),240)) order by d.start_time desc)
      from (select jobid,start_time,return_message from cron.job_run_details where status='failed' and start_time>=pg_catalog.now()-interval '24 hours' order by start_time desc limit 8) d
      left join cron.job j on j.jobid=d.jobid
    ),'[]'::jsonb),
    'public_security_definer_functions', (select count(*) from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosecdef),
    'anon_executable_security_definer_functions', (select count(*) from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosecdef and pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE')),
    'authenticated_security_definer_functions', (select count(*) from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosecdef and pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE')),
    'public_tables_without_rls', (select count(*) from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity),
    'backup_state','MANUAL_BACKUP_REQUIRED',
    'storage_backup_state','NOT_VERIFIED',
    'restore_drill_state','NOT_COMPLETED'
  ) into v_result;
  return v_result;
end;
$function$;

revoke all on function private.developer_ops_snapshot() from public;
revoke all on function private.developer_ops_snapshot() from anon;
grant usage on schema private to authenticated;
grant execute on function private.developer_ops_snapshot() to authenticated;

create or replace function public.developer_ops_snapshot()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $function$
  select private.developer_ops_snapshot();
$function$;

revoke all on function public.developer_ops_snapshot() from public;
revoke all on function public.developer_ops_snapshot() from anon;
grant execute on function public.developer_ops_snapshot() to authenticated;

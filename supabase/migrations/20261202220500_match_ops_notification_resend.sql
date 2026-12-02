-- Adds a resend capability to the Match Operations in-app alerts.
--
-- Today, match_ops_notifications rows are created only by the private,
-- pg_cron-scheduled generator and can only be marked read by their own
-- recipient (match_ops_notifications_mark_own / _read_own). There is no way
-- for the recipient to bring a dismissed alert back, and no way for the
-- Super Admin to see outstanding alerts across every official or push one
-- out again immediately instead of waiting for the next scheduled pass.
--
-- This migration adds two SECURITY DEFINER functions rather than widening
-- the existing RLS policies, matching this app's established pattern of
-- exposing controlled RPCs instead of broad direct-table access:
--
--   public.resend_match_ops_notification(p_notification_id)
--     Re-delivers a copy of an existing alert as a brand new, unread row.
--     Callable by the alert's own recipient (to bring back an alert they
--     dismissed) or by the Super Admin (to manually nudge any recipient
--     without waiting for the next scheduled check).
--
--   public.list_match_ops_notifications_admin()
--     Super Admin only. Lists every outstanding (unread) alert across all
--     recipients, with the recipient's name/role and the match it concerns,
--     so the Super Admin has something to act on before resending one.

create or replace function public.resend_match_ops_notification(p_notification_id uuid)
returns public.match_ops_notifications
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_original public.match_ops_notifications;
  v_new public.match_ops_notifications;
begin
  select * into v_original from public.match_ops_notifications where id = p_notification_id;
  if v_original.id is null then
    raise exception 'Notification not found.';
  end if;
  if public.app_role() <> 'SUPER_ADMIN' and v_original.recipient_user_id <> auth.uid() then
    raise exception 'Only the alert''s recipient or the Super Admin can resend it.';
  end if;

  insert into public.match_ops_notifications
    (match_id, recipient_user_id, alert_type, title, body, action_url, dedupe_key, metadata, read_at, created_at)
  values
    (v_original.match_id, v_original.recipient_user_id, v_original.alert_type, v_original.title, v_original.body,
     v_original.action_url, v_original.dedupe_key || '::resend::' || gen_random_uuid()::text,
     coalesce(v_original.metadata, '{}'::jsonb) || jsonb_build_object(
       'resent_by', auth.uid(),
       'resent_from_notification_id', v_original.id,
       'resent_at', now()
     ),
     null, now())
  returning * into v_new;

  return v_new;
end;
$$;

revoke all on function public.resend_match_ops_notification(uuid) from public;
grant execute on function public.resend_match_ops_notification(uuid) to authenticated;

create or replace function public.list_match_ops_notifications_admin()
returns table (
  id uuid,
  match_id bigint,
  recipient_user_id uuid,
  recipient_name text,
  recipient_role text,
  alert_type text,
  title text,
  body text,
  action_url text,
  read_at timestamptz,
  created_at timestamptz,
  home_team text,
  away_team text,
  match_date timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.app_role() <> 'SUPER_ADMIN' then
    raise exception 'Only the Super Admin can view match operations alerts across all recipients.';
  end if;

  return query
  select n.id, n.match_id, n.recipient_user_id, up.full_name, up.system_role,
         n.alert_type, n.title, n.body, n.action_url, n.read_at, n.created_at,
         m.home_team, m.away_team, m.match_date
  from public.match_ops_notifications n
  join public.user_profiles up on up.id = n.recipient_user_id
  join public.matches m on m.id = n.match_id
  where n.read_at is null
  order by n.created_at desc
  limit 200;
end;
$$;

revoke all on function public.list_match_ops_notifications_admin() from public;
grant execute on function public.list_match_ops_notifications_admin() to authenticated;

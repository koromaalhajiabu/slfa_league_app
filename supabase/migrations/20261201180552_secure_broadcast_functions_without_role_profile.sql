-- Fail closed when an authenticated user has no active SLFA role profile.
begin;

create or replace function public.publish_platform_broadcast(
  p_title text,
  p_body text,
  p_audience_role text,
  p_action_url text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_role text := public.app_role();
  v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_audience text := upper(btrim(coalesce(p_audience_role, '')));
  v_url text := btrim(coalesce(p_action_url, ''));
  v_broadcast_id uuid;
  v_push_alert_id bigint;
  v_recipient_count integer := 0;
begin
  if v_uid is null or coalesce(v_role, '') not in ('DEVELOPER','SUPER_ADMIN') then
    raise exception 'Only the Developer or Super Admin can publish platform notifications.'
      using errcode = '42501';
  end if;

  if char_length(v_title) < 4 or char_length(v_title) > 120 then
    raise exception 'Notification title must be between 4 and 120 characters.';
  end if;
  if char_length(v_body) < 1 or char_length(v_body) > 2000 then
    raise exception 'Notification message must be between 1 and 2000 characters.';
  end if;

  if v_audience not in (
    'ALL','SUPER_ADMIN','REFEREE','MATCH_COMMISSIONER','TEAM_OFFICIAL',
    'MATCH_DATA_OPERATOR','MEDIA_OFFICER','DISCIPLINARY_OFFICER'
  ) then
    raise exception 'The selected notification audience is not supported.';
  end if;

  if v_url = '' then v_url := '/'; end if;
  if v_url like '//%' or v_url ~* '^[a-z][a-z0-9+.-]*:' or
     v_url !~ '^(\.\/|\/)?[A-Za-z0-9_./?&=%#-]*$' then
    raise exception 'Action link must be a safe relative path within the SLFA website.';
  end if;

  insert into public.platform_broadcasts
    (title, body, action_url, audience_role, created_by)
  values
    (v_title, v_body, v_url, v_audience, v_uid)
  returning id into v_broadcast_id;

  insert into public.platform_broadcast_recipients (broadcast_id, recipient_user_id)
  select v_broadcast_id, p.id
  from public.user_profiles p
  where p.status = 'Active'
    and p.system_role <> 'NONE'
    and case v_audience
      when 'ALL' then true
      when 'SUPER_ADMIN' then p.system_role in ('SUPER_ADMIN','LEAGUE_ADMIN')
      when 'REFEREE' then p.system_role = 'REFEREE'
      when 'MATCH_COMMISSIONER' then
        p.system_role = 'REFEREE'
        and lower(btrim(coalesce(p.official_title,''))) = 'match commissioner'
      when 'TEAM_OFFICIAL' then p.system_role = 'TEAM_OFFICIAL'
      when 'MATCH_DATA_OPERATOR' then p.system_role = 'MATCH_DATA_OPERATOR'
      when 'MEDIA_OFFICER' then p.system_role = 'MEDIA_OFFICER'
      when 'DISCIPLINARY_OFFICER' then p.system_role = 'DISCIPLINARY_OFFICER'
      else false
    end
  on conflict (broadcast_id, recipient_user_id) do nothing;

  get diagnostics v_recipient_count = row_count;

  insert into public.league_alerts
    (title, body, url, alert_type, delivery_status)
  values
    (v_title, v_body, v_url, 'ANNOUNCEMENTS', 'PENDING')
  returning id into v_push_alert_id;

  update public.platform_broadcasts
     set recipient_count = v_recipient_count,
         push_alert_id = v_push_alert_id
   where id = v_broadcast_id;

  return jsonb_build_object(
    'broadcast_id', v_broadcast_id,
    'in_app_recipients', v_recipient_count,
    'push_alert_id', v_push_alert_id,
    'push_status', 'PENDING'
  );
end;
$function$;

create or replace function public.get_platform_broadcast_history()
returns table (
  broadcast_id uuid,
  title text,
  body text,
  audience_role text,
  recipient_count integer,
  read_count integer,
  created_at timestamptz,
  push_status text,
  push_delivered_count integer,
  push_attempts integer,
  push_last_error text
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_role text := public.app_role();
begin
  if auth.uid() is null or coalesce(v_role, '') not in ('DEVELOPER','SUPER_ADMIN') then
    raise exception 'Only the Developer or Super Admin can view broadcast history.'
      using errcode = '42501';
  end if;

  return query
  select
    b.id,
    b.title,
    b.body,
    b.audience_role,
    b.recipient_count,
    count(r.recipient_user_id) filter (where r.read_at is not null)::integer,
    b.created_at,
    coalesce(a.delivery_status, 'NOT_QUEUED'),
    coalesce(a.delivered_count, 0),
    coalesce(a.attempts, 0),
    a.last_error
  from public.platform_broadcasts b
  left join public.platform_broadcast_recipients r on r.broadcast_id = b.id
  left join public.league_alerts a on a.id = b.push_alert_id
  group by b.id, a.delivery_status, a.delivered_count, a.attempts, a.last_error
  order by b.created_at desc
  limit 25;
end;
$function$;

revoke all on function public.publish_platform_broadcast(text,text,text,text) from public, anon;
grant execute on function public.publish_platform_broadcast(text,text,text,text) to authenticated;
revoke all on function public.get_platform_broadcast_history() from public, anon;
grant execute on function public.get_platform_broadcast_history() to authenticated;

commit;

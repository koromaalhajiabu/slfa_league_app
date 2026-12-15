-- Restores the 2026-11-14 retirement of CLUB_ADMIN (see
-- 2026-11-14-retire-club-manager-role.sql), which 2026-12-12-enable-club-admin-role.sql
-- had partially undone: it dropped public.user_profiles_no_club_admin_role
-- and added CLUB_ADMIN support to public.set_user_role. That earlier
-- migration was a mistake, applied while working under the impression
-- this project belonged to a different, unrelated app. Zero live
-- user_profiles rows ever held CLUB_ADMIN, so nothing else needs undoing.

begin;

do $$
begin
  if not exists (
    select 1 from public.user_profiles
    where upper(coalesce(system_role::text, '')) = 'CLUB_ADMIN'
  ) then
    alter table public.user_profiles
      drop constraint if exists user_profiles_no_club_admin_role;
    alter table public.user_profiles
      add constraint user_profiles_no_club_admin_role
      check (upper(coalesce(system_role::text, '')) <> 'CLUB_ADMIN') not valid;
    alter table public.user_profiles
      validate constraint user_profiles_no_club_admin_role;
  else
    raise exception 'Live CLUB_ADMIN profiles exist; aborting automatic restore.';
  end if;
end $$;

-- Restore set_user_role(uuid,text) and set_user_role(uuid,text,text) to
-- their last legitimately-applied definitions
-- (2026-11-28-enforce-single-super-admin.sql), removing the CLUB_ADMIN
-- branch that 2026-12-12-enable-club-admin-role.sql had added.
create or replace function public.set_user_role(p_user uuid, p_role text)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_caller text := public.app_role();
  v_previous text;
  v_email text;
  v_role text := p_role;
  v_title text := null;
begin
  if auth.uid() is null or v_caller not in ('DEVELOPER','SUPER_ADMIN') then raise exception 'Only the Developer or a Super Admin can assign operational roles.' using errcode='42501'; end if;
  if p_user=auth.uid() then raise exception 'You cannot change your own role.'; end if;
  if p_role not in ('SUPER_ADMIN','REFEREE','MEDIA_OFFICER','DISCIPLINARY_OFFICER','MATCH_COMMISSIONER','TEAM_OFFICIAL','MATCH_DATA_OPERATOR','LEAGUE_ADMIN') then raise exception 'Invalid role.'; end if;
  if v_caller='SUPER_ADMIN' and p_role='SUPER_ADMIN' then raise exception 'Only the Developer can appoint or change a Super Admin.' using errcode='42501'; end if;
  if p_role='SUPER_ADMIN' then
    perform pg_advisory_xact_lock(hashtext('slfa_single_super_admin'));
    if exists (select 1 from public.user_profiles where upper(coalesce(system_role,''))='SUPER_ADMIN' and id<>p_user)
       or exists (select 1 from public.role_invitations where upper(coalesce(system_role,''))='SUPER_ADMIN' and invitation_status in ('PENDING','ACCOUNT_CREATED') and lower(email)<>(select lower(email) from public.user_profiles where id=p_user)) then
      raise exception 'Only one Super Admin is permitted. Remove the existing Super Admin invitation or account first.' using errcode='23505';
    end if;
  end if;
  if p_role='MATCH_COMMISSIONER' then v_role:='REFEREE'; v_title:='Match Commissioner'; end if;
  if p_role='MATCH_DATA_OPERATOR' then v_title:='Match Data Operator'; end if;
  select system_role,email into v_previous,v_email from public.user_profiles where id=p_user for update;
  if not found then raise exception 'Account not found.'; end if;
  if upper(coalesce(v_previous,''))='DEVELOPER' then raise exception 'Developer accounts are protected.' using errcode='42501'; end if;
  if v_caller='SUPER_ADMIN' and upper(coalesce(v_previous,''))='SUPER_ADMIN' then raise exception 'Super Admin accounts can only be managed by the Developer.' using errcode='42501'; end if;
  update public.user_profiles set system_role=v_role,official_title=v_title,club_id=null where id=p_user;
  insert into public.role_change_log(user_id,user_email,previous_role,new_role,reason,changed_by)
  values(p_user,v_email,v_previous,coalesce(v_title,v_role),case when v_caller='DEVELOPER' then 'Developer role update' else 'Super Admin operational role update' end,auth.uid());
  return case when v_role='TEAM_OFFICIAL' then 'Team Official role assigned. Assign the club before the account can submit team sheets.'
    when v_role='MATCH_DATA_OPERATOR' then 'Match Data Operator role assigned. The Super Admin must appoint this user to each fixture.'
    else 'Role updated.' end;
end;
$function$;

create or replace function public.set_user_role(p_user uuid,p_role text,p_reason text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare t public.user_profiles%rowtype; v_role text:=p_role; v_title text:=null;
begin
  if public.app_role()<>'DEVELOPER' then raise exception 'Only the Developer can assign roles.' using errcode='42501'; end if;
  if p_reason is null or length(btrim(p_reason))<5 then raise exception 'Give a reason of at least 5 characters. It is kept in the log.'; end if;
  if p_role not in ('SUPER_ADMIN','REFEREE','MEDIA_OFFICER','DISCIPLINARY_OFFICER','MATCH_COMMISSIONER','TEAM_OFFICIAL','MATCH_DATA_OPERATOR','LEAGUE_ADMIN') then raise exception 'That role cannot be assigned here.'; end if;
  if p_user=auth.uid() then raise exception 'You cannot change your own role.'; end if;
  if p_role='SUPER_ADMIN' then
    perform pg_advisory_xact_lock(hashtext('slfa_single_super_admin'));
    if exists(select 1 from public.user_profiles where upper(coalesce(system_role,''))='SUPER_ADMIN' and id<>p_user)
       or exists(select 1 from public.role_invitations where upper(coalesce(system_role,''))='SUPER_ADMIN' and invitation_status in ('PENDING','ACCOUNT_CREATED') and lower(email)<>(select lower(email) from public.user_profiles where id=p_user)) then
      raise exception 'Only one Super Admin is permitted. Remove the existing Super Admin invitation or account first.' using errcode='23505';
    end if;
  end if;
  if p_role='MATCH_COMMISSIONER' then v_role:='REFEREE';v_title:='Match Commissioner';end if;
  if p_role='MATCH_DATA_OPERATOR' then v_title:='Match Data Operator';end if;
  select * into t from public.user_profiles where id=p_user for update;
  if not found then raise exception 'Account not found.';end if;
  if upper(t.system_role)='DEVELOPER' then raise exception 'Developer accounts are protected.' using errcode='42501';end if;
  update public.user_profiles set system_role=v_role,official_title=v_title,club_id=null,status='Active' where id=p_user;
  insert into public.role_change_log(user_id,user_email,previous_role,new_role,reason,changed_by)
  values(p_user,t.email,coalesce(t.official_title,t.system_role),coalesce(v_title,v_role),btrim(p_reason),auth.uid());
end;
$function$;

commit;
notify pgrst, 'reload schema';

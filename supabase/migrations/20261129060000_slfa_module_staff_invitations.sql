-- Dedicated, least-privilege invitations for National Teams and Finance module-only staff.
-- League roles are not reused for these application-specific staff accounts.

create table if not exists public.slfa_module_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(btrim(email))),
  full_name text not null check (length(btrim(full_name)) > 0),
  application_key text not null check (application_key in ('NATIONAL_TEAMS','FINANCE')),
  role_key text not null,
  user_id uuid references auth.users(id) on delete set null,
  invited_by uuid references auth.users(id) on delete set null,
  invitation_status text not null default 'PENDING'
    check (invitation_status in ('PENDING','ACCOUNT_CREATED','ACCEPTED','CANCELLED')),
  email_delivery_status text not null default 'NOT_SENT'
    check (email_delivery_status in ('NOT_SENT','SENDING','SENT','FAILED')),
  email_attempts integer not null default 0 check (email_attempts between 0 and 5),
  email_sent_at timestamptz,
  email_delivery_error text,
  account_created_at timestamptz,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (application_key,email),
  check (
    (application_key='NATIONAL_TEAMS' and role_key in
      ('NT_SYSTEM_ADMIN','NT_TEAM_MANAGER','NT_COACH','NT_MEDICAL_OFFICER','NT_LOGISTICS_OFFICER','NT_EQUIPMENT_OFFICER'))
    or
    (application_key='FINANCE' and role_key in
      ('FINANCE_ADMIN','ACCOUNTANT','PROCUREMENT_OFFICER','PROJECT_MANAGER','INTERNAL_AUDITOR','EXECUTIVE_APPROVER'))
  )
);

create index if not exists slfa_module_invitations_status_idx
  on public.slfa_module_invitations(application_key,invitation_status,created_at desc);

alter table public.slfa_module_invitations enable row level security;
revoke all on table public.slfa_module_invitations from anon, authenticated;
grant select on table public.slfa_module_invitations to authenticated;

drop policy if exists slfa_module_invitations_super_admin_read
  on public.slfa_module_invitations;
create policy slfa_module_invitations_super_admin_read
  on public.slfa_module_invitations
  for select to authenticated
  using (public.app_role() = 'SUPER_ADMIN');

create or replace function public.assign_slfa_module_invitation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_inv public.slfa_module_invitations%rowtype;
begin
  select *
    into v_inv
    from public.slfa_module_invitations i
   where i.email = lower(btrim(coalesce(new.email,'')))
     and i.invitation_status = 'PENDING'
   order by i.created_at desc
   limit 1
   for update;

  if not found then
    return new;
  end if;

  if exists (
    select 1
      from public.role_invitations ri
     where ri.email = lower(btrim(coalesce(new.email,'')))
       and ri.invitation_status in ('PENDING','ACCOUNT_CREATED')
  ) then
    raise exception 'This email already has a League staff invitation. Resolve that invitation before creating module-only access.';
  end if;

  update public.user_profiles
     set system_role = 'NONE',
         status = 'Pending',
         full_name = coalesce(nullif(v_inv.full_name,''), full_name)
   where id = new.id
     and upper(coalesce(system_role,'')) <> 'DEVELOPER';

  if not found then
    raise exception 'The module staff profile could not be prepared safely.';
  end if;

  insert into public.slfa_module_access
    (user_id,application_key,role_key,access_status,assigned_by)
  values
    (new.id,v_inv.application_key,v_inv.role_key,'ACTIVE',v_inv.invited_by)
  on conflict (user_id,application_key) do update
    set role_key = excluded.role_key,
        access_status = 'ACTIVE',
        assigned_by = excluded.assigned_by,
        updated_at = now();

  update public.slfa_module_invitations
     set user_id = new.id,
         invitation_status = 'ACCOUNT_CREATED',
         account_created_at = now(),
         updated_at = now(),
         email_delivery_error = null
   where id = v_inv.id;

  insert into public.slfa_module_audit_log
    (application_key,table_name,record_id,operation,actor_id)
  values
    (v_inv.application_key,'slfa_module_access',new.id::text,'MODULE_INVITATION_ASSIGNED',v_inv.invited_by);

  return new;
end;
$function$;

revoke all on function public.assign_slfa_module_invitation() from public, anon, authenticated;

drop trigger if exists zz_assign_slfa_module_invitation on auth.users;
create trigger zz_assign_slfa_module_invitation
after insert on auth.users
for each row execute function public.assign_slfa_module_invitation();

create or replace function public.activate_slfa_module_invitation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_inv public.slfa_module_invitations%rowtype;
begin
  if old.email_confirmed_at is not null or new.email_confirmed_at is null then
    return new;
  end if;

  select *
    into v_inv
    from public.slfa_module_invitations i
   where i.user_id = new.id
     and i.invitation_status = 'ACCOUNT_CREATED'
   limit 1
   for update;

  if not found then
    return new;
  end if;

  update public.user_profiles
     set status = 'Active',
         system_role = 'NONE'
   where id = new.id
     and status = 'Pending'
     and upper(coalesce(system_role,'')) <> 'DEVELOPER';

  update public.slfa_module_invitations
     set invitation_status = 'ACCEPTED',
         accepted_at = now(),
         updated_at = now()
   where id = v_inv.id;

  insert into public.slfa_module_audit_log
    (application_key,table_name,record_id,operation,actor_id)
  values
    (v_inv.application_key,'slfa_module_invitations',v_inv.id::text,'INVITATION_ACCEPTED',v_inv.invited_by);

  return new;
end;
$function$;

revoke all on function public.activate_slfa_module_invitation() from public, anon, authenticated;

drop trigger if exists zz_activate_slfa_module_invitation on auth.users;
create trigger zz_activate_slfa_module_invitation
after update of email_confirmed_at on auth.users
for each row execute function public.activate_slfa_module_invitation();

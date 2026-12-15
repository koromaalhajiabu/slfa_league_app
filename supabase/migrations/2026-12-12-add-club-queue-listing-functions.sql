-- Reconciliation file: records a migration applied directly to this
-- project on 2026-12-12 with no matching repo file at the time.
-- Adds public.club_registration_applications (new table, captured from
-- auth.users metadata at sign-up when registration_type = 'club_admin')
-- and admin listing RPCs for it and for the pre-existing
-- public.club_profile_change_requests table (see
-- 2026-11-club-profile-approval.sql). Admin RPC grants were tightened on
-- 2026-12-15 — see 2026-12-15-harden-admin-rpc-grants.sql.

begin;

create table if not exists public.club_registration_applications (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null unique references auth.users(id) on delete cascade,
  club_name text not null check (length(trim(club_name)) between 2 and 120),
  contact_name text not null check (length(trim(contact_name)) between 2 and 120),
  contact_email text not null,
  contact_phone text,
  application_notes text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','changes_requested')),
  reviewer_id uuid references auth.users(id),
  review_notes text,
  approved_club_id uuid references public.league_clubs(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reviewed_at timestamptz
);

alter table public.club_registration_applications enable row level security;
drop policy if exists "deny_api_roles_club_registration_applications" on public.club_registration_applications;
create policy "deny_api_roles_club_registration_applications" on public.club_registration_applications
  for all to anon, authenticated using (false) with check (false);
revoke all on public.club_registration_applications from anon, authenticated;

create or replace function public.capture_club_registration_application()
returns trigger
language plpgsql security definer set search_path to 'pg_catalog'
as $function$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  if lower(coalesce(m->>'registration_type','')) = 'club_admin' then
    insert into public.club_registration_applications
      (auth_user_id, club_name, contact_name, contact_email, contact_phone, application_notes)
    values (
      new.id,
      trim(coalesce(m->>'club_name','')),
      trim(coalesce(m->>'full_name','')),
      lower(trim(coalesce(new.email,''))),
      nullif(trim(coalesce(m->>'contact_phone','')), ''),
      nullif(trim(coalesce(m->>'application_notes','')), '')
    )
    on conflict (auth_user_id) do nothing;
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_capture_club_registration_application on auth.users;
create trigger trg_capture_club_registration_application
  after insert on auth.users
  for each row execute function public.capture_club_registration_application();

create or replace function public.admin_list_club_registration_applications(p_status text default null)
returns table(id uuid, club_name text, contact_name text, contact_email text, contact_phone text, application_notes text, status text, created_at timestamptz)
language plpgsql security definer set search_path to 'public'
as $function$
begin
  if app_role() not in ('SUPER_ADMIN','DEVELOPER') then raise exception 'Only the Super Admin can review club applications.'; end if;
  return query
    select a.id, a.club_name, a.contact_name, a.contact_email, a.contact_phone, a.application_notes, a.status, a.created_at
    from club_registration_applications a
    where p_status is null or a.status = p_status
    order by a.created_at desc;
end;
$function$;

create or replace function public.admin_list_club_profile_change_requests(p_status text default 'SUBMITTED')
returns table(id bigint, club_id uuid, club_name text, submitted_by_name text, proposed_profile jsonb, status text, submitted_at timestamptz, review_note text)
language plpgsql security definer set search_path to 'public'
as $function$
begin
  if app_role() not in ('SUPER_ADMIN','DEVELOPER') then raise exception 'Only the Super Admin can review club profile changes.'; end if;
  return query
    select r.id, r.club_id, lc.club_name, r.submitted_by_name, r.proposed_profile, r.status, r.submitted_at, r.review_note
    from club_profile_change_requests r left join league_clubs lc on lc.id = r.club_id
    where p_status is null or r.status = p_status
    order by r.submitted_at desc;
end;
$function$;

revoke all on function public.admin_list_club_registration_applications(text), public.admin_list_club_profile_change_requests(text) from public, anon;
grant execute on function public.admin_list_club_registration_applications(text), public.admin_list_club_profile_change_requests(text) to authenticated;

commit;
notify pgrst, 'reload schema';

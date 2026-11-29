-- The auth.users insert trigger creates a Pending profile before an invitation is accepted.
-- Allow that temporary state so new staff accounts can be provisioned safely.
alter table public.user_profiles
  drop constraint if exists user_profiles_status_check;

alter table public.user_profiles
  add constraint user_profiles_status_check
  check (status in ('Pending','Active','Suspended'));

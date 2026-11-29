-- SLFA National Teams Operations + Finance & Project Management
-- Additive migration. Existing League App tables and workflows are not altered.
-- New public tables are explicitly granted to authenticated users and protected by RLS.
-- Finance and medical details are restricted to application-specific roles.

create table if not exists public.nt_teams (
  id uuid primary key default gen_random_uuid(),
  team_code text not null unique,
  team_name text not null,
  team_category text not null check (team_category in ('SENIOR_MEN','SENIOR_WOMEN','U23','U20','U17','U15','FUTSAL','OTHER')),
  gender_category text check (gender_category in ('MEN','WOMEN','MIXED','OPEN')),
  age_group text,
  is_active boolean not null default true,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.slfa_module_access (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  application_key text not null check (application_key in ('NATIONAL_TEAMS','FINANCE')),
  role_key text not null,
  access_status text not null default 'ACTIVE' check (access_status in ('ACTIVE','SUSPENDED','REVOKED')),
  assigned_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, application_key),
  check (
    (application_key='NATIONAL_TEAMS' and role_key in
      ('NT_SYSTEM_ADMIN','NT_TEAM_MANAGER','NT_COACH','NT_MEDICAL_OFFICER','NT_LOGISTICS_OFFICER','NT_EQUIPMENT_OFFICER'))
    or
    (application_key='FINANCE' and role_key in
      ('FINANCE_ADMIN','ACCOUNTANT','PROCUREMENT_OFFICER','PROJECT_MANAGER','INTERNAL_AUDITOR','EXECUTIVE_APPROVER'))
  )
);

create or replace function public.has_slfa_module_access(p_application_key text, p_roles text[] default null)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $function$
  select
    coalesce(public.app_role() = 'SUPER_ADMIN', false)
    or exists (
      select 1
      from public.slfa_module_access a
      where a.user_id = (select auth.uid())
        and a.application_key = p_application_key
        and a.access_status = 'ACTIVE'
        and (p_roles is null or a.role_key = any(p_roles))
    );
$function$;

create table if not exists public.nt_players (
  id uuid primary key default gen_random_uuid(),
  player_name text not null,
  date_of_birth date,
  nationality text not null default 'Sierra Leone',
  position text,
  domestic_player_id bigint references public.club_squad(id) on delete set null,
  current_club_id uuid references public.league_clubs(id) on delete set null,
  current_club_name text,
  based_abroad boolean not null default false,
  country_of_residence text,
  public_profile_enabled boolean not null default false,
  profile_summary text,
  player_status text not null default 'SCOUTING' check (player_status in ('SCOUTING','AVAILABLE','SELECTED','INACTIVE','ARCHIVED')),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.nt_staff (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.nt_teams(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  full_name text not null,
  staff_title text not null,
  email text,
  phone text,
  staff_status text not null default 'ACTIVE' check (staff_status in ('ACTIVE','INACTIVE','SUSPENDED')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.nt_events (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.nt_teams(id) on delete restrict,
  event_type text not null check (event_type in ('TRAINING_CAMP','INTERNATIONAL_MATCH','TOURNAMENT','FRIENDLY','TRAVEL','OTHER')),
  event_title text not null,
  start_date date not null,
  end_date date,
  venue text,
  city text,
  country text,
  status text not null default 'PLANNED' check (status in ('PLANNED','CONFIRMED','IN_PROGRESS','COMPLETED','CANCELLED')),
  objectives text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or end_date >= start_date)
);

create table if not exists public.nt_callups (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.nt_events(id) on delete cascade,
  player_id uuid not null references public.nt_players(id) on delete restrict,
  selection_status text not null default 'INVITED' check (selection_status in ('INVITED','CONFIRMED','DECLINED','WITHDRAWN','REPLACED')),
  response_note text,
  selected_by uuid references auth.users(id) on delete set null,
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, player_id)
);

create table if not exists public.nt_travel_records (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.nt_events(id) on delete cascade,
  player_id uuid references public.nt_players(id) on delete cascade,
  staff_id uuid references public.nt_staff(id) on delete cascade,
  origin text,
  destination text,
  departure_at timestamptz,
  arrival_at timestamptz,
  booking_reference text,
  visa_status text not null default 'NOT_REQUIRED' check (visa_status in ('NOT_REQUIRED','PENDING','APPROVED','REJECTED','EXPIRED')),
  document_path text,
  logistics_notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((player_id is not null)::int + (staff_id is not null)::int = 1)
);

create table if not exists public.nt_medical_clearances (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.nt_events(id) on delete cascade,
  player_id uuid not null references public.nt_players(id) on delete cascade,
  assessment_date date not null default current_date,
  clearance_status text not null default 'PENDING' check (clearance_status in ('PENDING','CLEARED','CONDITIONALLY_CLEARED','NOT_CLEARED')),
  restriction_summary text,
  clinician_notes text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, player_id)
);

create table if not exists public.nt_equipment_items (
  id uuid primary key default gen_random_uuid(),
  team_id uuid references public.nt_teams(id) on delete set null,
  item_name text not null,
  item_category text,
  serial_number text,
  quantity integer not null default 1 check (quantity >= 0),
  item_condition text not null default 'GOOD' check (item_condition in ('NEW','GOOD','FAIR','NEEDS_REPAIR','UNSERVICEABLE')),
  storage_location text,
  assigned_player_id uuid references public.nt_players(id) on delete set null,
  inventory_status text not null default 'AVAILABLE' check (inventory_status in ('AVAILABLE','ASSIGNED','IN_REPAIR','RETIRED','MISSING')),
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Institutional finance, procurement, accounting and project records.
create table if not exists public.finance_accounts (
  id uuid primary key default gen_random_uuid(),
  account_code text not null unique,
  account_name text not null,
  account_type text not null check (account_type in ('ASSET','LIABILITY','EQUITY','REVENUE','EXPENSE')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.finance_budgets (
  id uuid primary key default gen_random_uuid(),
  fiscal_year text not null,
  department text not null,
  funding_source text,
  currency text not null default 'SLE',
  total_amount numeric(14,2) not null default 0 check (total_amount >= 0),
  budget_status text not null default 'DRAFT' check (budget_status in ('DRAFT','SUBMITTED','APPROVED','REJECTED','CLOSED')),
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.finance_budget_lines (
  id uuid primary key default gen_random_uuid(),
  budget_id uuid not null references public.finance_budgets(id) on delete cascade,
  account_id uuid references public.finance_accounts(id) on delete set null,
  line_description text not null,
  allocated_amount numeric(14,2) not null default 0 check (allocated_amount >= 0),
  revised_amount numeric(14,2) check (revised_amount is null or revised_amount >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.finance_suppliers (
  id uuid primary key default gen_random_uuid(),
  supplier_name text not null,
  contact_person text,
  email text,
  phone text,
  business_address text,
  registration_reference text,
  supplier_status text not null default 'ACTIVE' check (supplier_status in ('ACTIVE','INACTIVE','SUSPENDED','UNDER_REVIEW')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.finance_procurement_requests (
  id uuid primary key default gen_random_uuid(),
  request_reference text not null unique,
  department text not null,
  request_title text not null,
  justification text not null,
  estimated_amount numeric(14,2) not null check (estimated_amount > 0),
  currency text not null default 'SLE',
  priority text not null default 'NORMAL' check (priority in ('LOW','NORMAL','HIGH','URGENT')),
  request_status text not null default 'DRAFT' check (request_status in ('DRAFT','SUBMITTED','APPROVED','REJECTED','ORDERED','CLOSED')),
  requested_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  supplier_id uuid references public.finance_suppliers(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.finance_procurement_items (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.finance_procurement_requests(id) on delete cascade,
  item_description text not null,
  quantity numeric(12,2) not null default 1 check (quantity > 0),
  unit text not null default 'unit',
  estimated_unit_cost numeric(14,2) not null default 0 check (estimated_unit_cost >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.finance_procurement_approvals (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.finance_procurement_requests(id) on delete cascade,
  decision text not null check (decision in ('SUBMITTED','APPROVED','REJECTED','RETURNED','ORDERED','CLOSED')),
  comments text,
  actor_id uuid references auth.users(id) on delete set null,
  occurred_at timestamptz not null default now()
);

create table if not exists public.finance_projects (
  id uuid primary key default gen_random_uuid(),
  project_code text not null unique,
  project_title text not null,
  project_description text,
  funding_partner text,
  funding_source text,
  start_date date,
  end_date date,
  approved_budget numeric(14,2) not null default 0 check (approved_budget >= 0),
  currency text not null default 'SLE',
  project_status text not null default 'PLANNING' check (project_status in ('PLANNING','ACTIVE','ON_HOLD','COMPLETED','CANCELLED')),
  project_manager uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date)
);

create table if not exists public.finance_project_milestones (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.finance_projects(id) on delete cascade,
  milestone_title text not null,
  due_date date,
  completion_percent integer not null default 0 check (completion_percent between 0 and 100),
  milestone_status text not null default 'PENDING' check (milestone_status in ('PENDING','IN_PROGRESS','COMPLETED','DELAYED','CANCELLED')),
  progress_notes text,
  evidence_path text,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.finance_journal_entries (
  id uuid primary key default gen_random_uuid(),
  entry_reference text not null unique,
  entry_date date not null default current_date,
  description text not null,
  entry_status text not null default 'DRAFT' check (entry_status in ('DRAFT','SUBMITTED','POSTED','REJECTED','VOID')),
  created_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  posted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.finance_journal_lines (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.finance_journal_entries(id) on delete cascade,
  account_id uuid not null references public.finance_accounts(id) on delete restrict,
  line_description text,
  debit_amount numeric(14,2) not null default 0 check (debit_amount >= 0),
  credit_amount numeric(14,2) not null default 0 check (credit_amount >= 0),
  created_at timestamptz not null default now(),
  check ((debit_amount > 0 and credit_amount = 0) or (credit_amount > 0 and debit_amount = 0))
);

create table if not exists public.slfa_module_audit_log (
  id bigint generated always as identity primary key,
  application_key text not null check (application_key in ('NATIONAL_TEAMS','FINANCE')),
  table_name text not null,
  record_id text,
  operation text not null,
  actor_id uuid references auth.users(id) on delete set null,
  occurred_at timestamptz not null default now()
);

-- Access helper and module assignment boundary.
alter table public.slfa_module_access enable row level security;
alter table public.slfa_module_audit_log enable row level security;

drop policy if exists slfa_module_access_read_self_or_super_admin on public.slfa_module_access;
create policy slfa_module_access_read_self_or_super_admin
on public.slfa_module_access for select to authenticated
using (user_id = (select auth.uid()) or public.app_role() = 'SUPER_ADMIN');

drop policy if exists slfa_module_access_insert_super_admin on public.slfa_module_access;
create policy slfa_module_access_insert_super_admin
on public.slfa_module_access for insert to authenticated
with check (
  public.app_role() = 'SUPER_ADMIN'
  and exists (
    select 1 from public.user_profiles p
    where p.id = user_id and p.status = 'Active'
      and upper(coalesce(p.system_role,'')) <> 'DEVELOPER'
  )
);

drop policy if exists slfa_module_access_update_super_admin on public.slfa_module_access;
create policy slfa_module_access_update_super_admin
on public.slfa_module_access for update to authenticated
using (public.app_role() = 'SUPER_ADMIN')
with check (
  public.app_role() = 'SUPER_ADMIN'
  and exists (
    select 1 from public.user_profiles p
    where p.id = user_id and p.status = 'Active'
      and upper(coalesce(p.system_role,'')) <> 'DEVELOPER'
  )
);

drop policy if exists slfa_module_access_delete_super_admin on public.slfa_module_access;
create policy slfa_module_access_delete_super_admin
on public.slfa_module_access for delete to authenticated
using (public.app_role() = 'SUPER_ADMIN');

grant select, insert, update, delete on public.slfa_module_access to authenticated;
revoke all on public.slfa_module_access from anon;

-- National Teams RLS.
alter table public.nt_teams enable row level security;
alter table public.nt_players enable row level security;
alter table public.nt_staff enable row level security;
alter table public.nt_events enable row level security;
alter table public.nt_callups enable row level security;
alter table public.nt_travel_records enable row level security;
alter table public.nt_medical_clearances enable row level security;
alter table public.nt_equipment_items enable row level security;

create policy nt_teams_read on public.nt_teams for select to authenticated
using (public.has_slfa_module_access('NATIONAL_TEAMS', array['NT_SYSTEM_ADMIN','NT_TEAM_MANAGER','NT_COACH','NT_MEDICAL_OFFICER','NT_LOGISTICS_OFFICER','NT_EQUIPMENT_OFFICER']));
create policy nt_teams_manage on public.nt_teams for all to authenticated
using (public.has_slfa_module_access('NATIONAL_TEAMS', array['NT_SYSTEM_ADMIN','NT_TEAM_MANAGER']))
with check (public.has_slfa_module_access('NATIONAL_TEAMS', array['NT_SYSTEM_ADMIN','NT_TEAM_MANAGER']));

create policy nt_players_read on public.nt_players for select to authenticated
using (public.has_slfa_module_access('NATIONAL_TEAMS', array['NT_SYSTEM_ADMIN','NT_TEAM_MANAGER','NT_COACH','NT_MEDICAL_OFFICER','NT_LOGISTICS_OFFICER']));
create policy nt_players_manage on public.nt_players for all to authenticated
using (public.has_slfa_module_access('NATIONAL_TEAMS', array['NT_SYSTEM_ADMIN','NT_TEAM_MANAGER']))
with check (public.has_slfa_module_access('NATIONAL_TEAMS', array['NT_SYSTEM_ADMIN','NT_TEAM_MANAGER']));

create policy nt_staff_read on public.nt_staff for select to authenticated
using (public.has_slfa_module_access('NATIONAL_TEAMS', array['NT_SYSTEM_ADMIN','NT_TEAM_MANAGER','NT_COACH','NT_LOGISTICS_OFFICER']));
create policy nt_staff_manage on public.nt_staff for all to authenticated
using (public.has_slfa_module_access('NATIONAL_TEAMS', array['NT_SYSTEM_ADMIN','NT_TEAM_MANAGER']))
with check (public.has_slfa_module_access('NATIONAL_TEAMS', array['NT_SYSTEM_ADMIN','NT_TEAM_MANAGER']));

create policy nt_events_read on public.nt_events for select to authenticated
using (public.has_slfa_module_access('NATIONAL_TEAMS', array['NT_SYSTEM_ADMIN','NT_TEAM_MANAGER','NT_COACH','NT_MEDICAL_OFFICER','NT_LOGISTICS_OFFICER']));
create policy nt_events_manage on public.nt_events for all to authenticated
using (public.has_slfa_module_access('NATIONAL_TEAMS', array['NT_SYSTEM_ADMIN','NT_TEAM_MANAGER','NT_LOGISTICS_OFFICER']))
with check (public.has_slfa_module_access('NATIONAL_TEAMS', array['NT_SYSTEM_ADMIN','NT_TEAM_MANAGER','NT_LOGISTICS_OFFICER']));

create policy nt_callups_read on public.nt_callups for select to authenticated
using (public.has_slfa_module_access('NATIONAL_TEAMS', array['NT_SYSTEM_ADMIN','NT_TEAM_MANAGER','NT_COACH']));
create policy nt_callups_manage on public.nt_callups for all to authenticated
using (public.has_slfa_module_access('NATIONAL_TEAMS', array['NT_SYSTEM_ADMIN','NT_TEAM_MANAGER','NT_COACH']))
with check (public.has_slfa_module_access('NATIONAL_TEAMS', array['NT_SYSTEM_ADMIN','NT_TEAM_MANAGER','NT_COACH']));

create policy nt_travel_read on public.nt_travel_records for select to authenticated
using (public.has_slfa_module_access('NATIONAL_TEAMS', array['NT_SYSTEM_ADMIN','NT_LOGISTICS_OFFICER']));
create policy nt_travel_manage on public.nt_travel_records for all to authenticated
using (public.has_slfa_module_access('NATIONAL_TEAMS', array['NT_SYSTEM_ADMIN','NT_LOGISTICS_OFFICER']))
with check (public.has_slfa_module_access('NATIONAL_TEAMS', array['NT_SYSTEM_ADMIN','NT_LOGISTICS_OFFICER']));

create policy nt_medical_read on public.nt_medical_clearances for select to authenticated
using (public.has_slfa_module_access('NATIONAL_TEAMS', array['NT_SYSTEM_ADMIN','NT_MEDICAL_OFFICER']));
create policy nt_medical_manage on public.nt_medical_clearances for all to authenticated
using (public.has_slfa_module_access('NATIONAL_TEAMS', array['NT_SYSTEM_ADMIN','NT_MEDICAL_OFFICER']))
with check (public.has_slfa_module_access('NATIONAL_TEAMS', array['NT_SYSTEM_ADMIN','NT_MEDICAL_OFFICER']));

create policy nt_equipment_read on public.nt_equipment_items for select to authenticated
using (public.has_slfa_module_access('NATIONAL_TEAMS', array['NT_SYSTEM_ADMIN','NT_TEAM_MANAGER','NT_LOGISTICS_OFFICER','NT_EQUIPMENT_OFFICER']));
create policy nt_equipment_manage on public.nt_equipment_items for all to authenticated
using (public.has_slfa_module_access('NATIONAL_TEAMS', array['NT_SYSTEM_ADMIN','NT_LOGISTICS_OFFICER','NT_EQUIPMENT_OFFICER']))
with check (public.has_slfa_module_access('NATIONAL_TEAMS', array['NT_SYSTEM_ADMIN','NT_LOGISTICS_OFFICER','NT_EQUIPMENT_OFFICER']));

-- Finance RLS: only finance application roles, with approval and audit access separated.
alter table public.finance_accounts enable row level security;
alter table public.finance_budgets enable row level security;
alter table public.finance_budget_lines enable row level security;
alter table public.finance_suppliers enable row level security;
alter table public.finance_procurement_requests enable row level security;
alter table public.finance_procurement_items enable row level security;
alter table public.finance_procurement_approvals enable row level security;
alter table public.finance_projects enable row level security;
alter table public.finance_project_milestones enable row level security;
alter table public.finance_journal_entries enable row level security;
alter table public.finance_journal_lines enable row level security;

create policy finance_accounts_read on public.finance_accounts for select to authenticated
using (public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','ACCOUNTANT','INTERNAL_AUDITOR','EXECUTIVE_APPROVER']));
create policy finance_accounts_manage on public.finance_accounts for all to authenticated
using (public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','ACCOUNTANT']))
with check (public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','ACCOUNTANT']));

create policy finance_budgets_read on public.finance_budgets for select to authenticated
using (public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','ACCOUNTANT','INTERNAL_AUDITOR','EXECUTIVE_APPROVER','PROJECT_MANAGER']));
create policy finance_budgets_insert on public.finance_budgets for insert to authenticated
with check (created_by = (select auth.uid()) and public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','ACCOUNTANT']));
create policy finance_budgets_update on public.finance_budgets for update to authenticated
using (public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','ACCOUNTANT','EXECUTIVE_APPROVER']))
with check (public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','ACCOUNTANT','EXECUTIVE_APPROVER']));

create policy finance_budget_lines_read on public.finance_budget_lines for select to authenticated
using (public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','ACCOUNTANT','INTERNAL_AUDITOR','EXECUTIVE_APPROVER','PROJECT_MANAGER']));
create policy finance_budget_lines_manage on public.finance_budget_lines for all to authenticated
using (public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','ACCOUNTANT']))
with check (public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','ACCOUNTANT']));

create policy finance_suppliers_read on public.finance_suppliers for select to authenticated
using (public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','ACCOUNTANT','PROCUREMENT_OFFICER','INTERNAL_AUDITOR','EXECUTIVE_APPROVER']));
create policy finance_suppliers_manage on public.finance_suppliers for all to authenticated
using (public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','PROCUREMENT_OFFICER']))
with check (public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','PROCUREMENT_OFFICER']));

create policy finance_procurement_read on public.finance_procurement_requests for select to authenticated
using (public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','ACCOUNTANT','PROCUREMENT_OFFICER','INTERNAL_AUDITOR','EXECUTIVE_APPROVER']));
create policy finance_procurement_insert on public.finance_procurement_requests for insert to authenticated
with check (requested_by = (select auth.uid()) and public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','PROCUREMENT_OFFICER']));
create policy finance_procurement_update on public.finance_procurement_requests for update to authenticated
using (
  (requested_by = (select auth.uid()) and request_status = 'DRAFT'
   and public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','PROCUREMENT_OFFICER']))
  or public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','EXECUTIVE_APPROVER'])
)
with check (
  public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','PROCUREMENT_OFFICER','EXECUTIVE_APPROVER'])
);

create policy finance_procurement_items_read on public.finance_procurement_items for select to authenticated
using (public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','ACCOUNTANT','PROCUREMENT_OFFICER','INTERNAL_AUDITOR','EXECUTIVE_APPROVER']));
create policy finance_procurement_items_manage on public.finance_procurement_items for all to authenticated
using (public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','PROCUREMENT_OFFICER']))
with check (public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','PROCUREMENT_OFFICER']));

create policy finance_procurement_approvals_read on public.finance_procurement_approvals for select to authenticated
using (public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','PROCUREMENT_OFFICER','INTERNAL_AUDITOR','EXECUTIVE_APPROVER']));
create policy finance_procurement_approvals_insert on public.finance_procurement_approvals for insert to authenticated
with check (
  actor_id = (select auth.uid())
  and public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','EXECUTIVE_APPROVER'])
);

create policy finance_projects_read on public.finance_projects for select to authenticated
using (public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','PROJECT_MANAGER','INTERNAL_AUDITOR','EXECUTIVE_APPROVER']));
create policy finance_projects_insert on public.finance_projects for insert to authenticated
with check (created_by = (select auth.uid()) and public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','PROJECT_MANAGER']));
create policy finance_projects_update on public.finance_projects for update to authenticated
using (public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','PROJECT_MANAGER']))
with check (public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','PROJECT_MANAGER']));

create policy finance_milestones_read on public.finance_project_milestones for select to authenticated
using (public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','PROJECT_MANAGER','INTERNAL_AUDITOR','EXECUTIVE_APPROVER']));
create policy finance_milestones_manage on public.finance_project_milestones for all to authenticated
using (public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','PROJECT_MANAGER']))
with check (updated_by = (select auth.uid()) and public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','PROJECT_MANAGER']));

create policy finance_journals_read on public.finance_journal_entries for select to authenticated
using (public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','ACCOUNTANT','INTERNAL_AUDITOR','EXECUTIVE_APPROVER']));
create policy finance_journals_insert on public.finance_journal_entries for insert to authenticated
with check (created_by = (select auth.uid()) and public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','ACCOUNTANT']));
create policy finance_journals_update_draft on public.finance_journal_entries for update to authenticated
using (created_by = (select auth.uid()) and entry_status in ('DRAFT','REJECTED')
       and public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','ACCOUNTANT']))
with check (created_by = (select auth.uid()) and entry_status in ('DRAFT','SUBMITTED','REJECTED')
       and public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','ACCOUNTANT']));

create policy finance_journal_lines_read on public.finance_journal_lines for select to authenticated
using (public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','ACCOUNTANT','INTERNAL_AUDITOR','EXECUTIVE_APPROVER']));
create policy finance_journal_lines_manage on public.finance_journal_lines for all to authenticated
using (public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','ACCOUNTANT']))
with check (public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','ACCOUNTANT']));

create policy slfa_module_audit_read on public.slfa_module_audit_log for select to authenticated
using (
  (application_key='NATIONAL_TEAMS' and public.has_slfa_module_access('NATIONAL_TEAMS', array['NT_SYSTEM_ADMIN']))
  or
  (application_key='FINANCE' and public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','INTERNAL_AUDITOR','EXECUTIVE_APPROVER']))
);

-- Immutable audit records are written by a narrowly scoped trigger function.
create or replace function public.slfa_module_audit_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_record_id text;
  v_app text := tg_argv[0];
begin
  if tg_op = 'DELETE' then
    v_record_id := old.id::text;
    insert into public.slfa_module_audit_log(application_key,table_name,record_id,operation,actor_id)
    values(v_app,tg_table_name,v_record_id,tg_op,auth.uid());
    return old;
  else
    v_record_id := new.id::text;
    insert into public.slfa_module_audit_log(application_key,table_name,record_id,operation,actor_id)
    values(v_app,tg_table_name,v_record_id,tg_op,auth.uid());
    return new;
  end if;
end;
$function$;

revoke all on function public.slfa_module_audit_trigger() from public, anon, authenticated;

do $triggers$
declare
  t text;
begin
  foreach t in array array[
    'nt_teams','nt_players','nt_staff','nt_events','nt_callups','nt_travel_records','nt_medical_clearances','nt_equipment_items'
  ] loop
    execute format('drop trigger if exists %I on public.%I', 'audit_'||t, t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.slfa_module_audit_trigger(%L)', 'audit_'||t, t, 'NATIONAL_TEAMS');
  end loop;
  foreach t in array array[
    'finance_accounts','finance_budgets','finance_budget_lines','finance_suppliers','finance_procurement_requests',
    'finance_procurement_items','finance_procurement_approvals','finance_projects','finance_project_milestones',
    'finance_journal_entries','finance_journal_lines'
  ] loop
    execute format('drop trigger if exists %I on public.%I', 'audit_'||t, t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.slfa_module_audit_trigger(%L)', 'audit_'||t, t, 'FINANCE');
  end loop;
end;
$triggers$;

-- Double-entry journal posting requires a separate approver and balanced lines.
create or replace function public.finance_post_journal_entry(p_entry_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_entry public.finance_journal_entries%rowtype;
  v_debits numeric(16,2);
  v_credits numeric(16,2);
  v_lines integer;
begin
  if not public.has_slfa_module_access('FINANCE', array['FINANCE_ADMIN','EXECUTIVE_APPROVER']) then
    raise exception 'You are not authorised to post financial journals.';
  end if;

  select * into v_entry
  from public.finance_journal_entries
  where id = p_entry_id
  for update;

  if not found then raise exception 'Journal entry not found.'; end if;
  if v_entry.entry_status <> 'SUBMITTED' then raise exception 'Only submitted journals can be posted.'; end if;
  if v_entry.created_by = auth.uid() then
    raise exception 'The person who prepared a journal cannot approve or post it.';
  end if;

  select coalesce(sum(debit_amount),0), coalesce(sum(credit_amount),0), count(*)
    into v_debits,v_credits,v_lines
  from public.finance_journal_lines where entry_id = p_entry_id;

  if v_lines < 2 or v_debits <= 0 or v_credits <= 0 or v_debits <> v_credits then
    raise exception 'Journal is not balanced. Debits and credits must be equal and contain at least two lines.';
  end if;

  update public.finance_journal_entries
  set entry_status='POSTED', approved_by=auth.uid(), approved_at=now(), posted_at=now(), updated_at=now()
  where id=p_entry_id;
end;
$function$;

revoke all on function public.finance_post_journal_entry(uuid) from public, anon;
grant execute on function public.finance_post_journal_entry(uuid) to authenticated;

-- Explicit grants are required for new tables under the current Supabase Data API defaults.
grant select,insert,update,delete on
  public.nt_teams, public.nt_players, public.nt_staff, public.nt_events, public.nt_callups,
  public.nt_travel_records, public.nt_medical_clearances, public.nt_equipment_items,
  public.finance_accounts, public.finance_budgets, public.finance_budget_lines, public.finance_suppliers,
  public.finance_procurement_requests, public.finance_procurement_items, public.finance_procurement_approvals,
  public.finance_projects, public.finance_project_milestones, public.finance_journal_entries, public.finance_journal_lines
to authenticated;

grant select on public.slfa_module_audit_log to authenticated;
grant execute on function public.has_slfa_module_access(text,text[]) to authenticated;

revoke all on
  public.nt_teams, public.nt_players, public.nt_staff, public.nt_events, public.nt_callups,
  public.nt_travel_records, public.nt_medical_clearances, public.nt_equipment_items,
  public.finance_accounts, public.finance_budgets, public.finance_budget_lines, public.finance_suppliers,
  public.finance_procurement_requests, public.finance_procurement_items, public.finance_procurement_approvals,
  public.finance_projects, public.finance_project_milestones, public.finance_journal_entries,
  public.finance_journal_lines, public.slfa_module_audit_log
from anon;

-- Keep direct writes to the audit log closed; only its trigger function writes.
revoke insert,update,delete on public.slfa_module_audit_log from authenticated, anon;

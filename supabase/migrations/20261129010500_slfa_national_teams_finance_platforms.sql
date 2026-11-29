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


-- Hardening pass: private audit triggers, approval separation, and confidential file storage.
revoke all on function public.has_slfa_module_access(text,text[]) from public, anon;

-- Move privileged audit trigger code out of the exposed public API schema.
do $drop_audit$
declare
  t text;
begin
  foreach t in array array[
    'nt_teams','nt_players','nt_staff','nt_events','nt_callups','nt_travel_records','nt_medical_clearances','nt_equipment_items',
    'finance_accounts','finance_budgets','finance_budget_lines','finance_suppliers','finance_procurement_requests',
    'finance_procurement_items','finance_procurement_approvals','finance_projects','finance_project_milestones',
    'finance_journal_entries','finance_journal_lines','slfa_module_access'
  ] loop
    execute format('drop trigger if exists %I on public.%I', 'audit_'||t, t);
  end loop;
end;
$drop_audit$;

drop function if exists public.slfa_module_audit_trigger();

create or replace function private.slfa_module_audit_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_record_id text;
  v_app text;
begin
  if tg_table_name = 'slfa_module_access' then
    if tg_op='DELETE' then v_app := old.application_key; else v_app := new.application_key; end if;
  else
    v_app := tg_argv[0];
  end if;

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

revoke all on function private.slfa_module_audit_trigger() from public, anon, authenticated;

do $triggers$
declare
  t text;
begin
  foreach t in array array[
    'nt_teams','nt_players','nt_staff','nt_events','nt_callups','nt_travel_records','nt_medical_clearances','nt_equipment_items'
  ] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function private.slfa_module_audit_trigger(%L)', 'audit_'||t, t, 'NATIONAL_TEAMS');
  end loop;
  foreach t in array array[
    'finance_accounts','finance_budgets','finance_budget_lines','finance_suppliers','finance_procurement_requests',
    'finance_procurement_items','finance_procurement_approvals','finance_projects','finance_project_milestones',
    'finance_journal_entries','finance_journal_lines'
  ] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function private.slfa_module_audit_trigger(%L)', 'audit_'||t, t, 'FINANCE');
  end loop;
end;
$triggers$;

create trigger audit_slfa_module_access
after insert or update or delete on public.slfa_module_access
for each row execute function private.slfa_module_audit_trigger();

-- Draft budget lines can only be edited by the budget preparer while the budget remains in draft/rejected state.
drop policy if exists finance_budgets_update on public.finance_budgets;
create policy finance_budgets_update_draft on public.finance_budgets for update to authenticated
using (
  created_by=(select auth.uid())
  and budget_status in ('DRAFT','REJECTED')
  and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','ACCOUNTANT'])
)
with check (
  created_by=(select auth.uid())
  and budget_status in ('DRAFT','SUBMITTED','REJECTED')
  and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','ACCOUNTANT'])
);

create policy finance_budgets_approve on public.finance_budgets for update to authenticated
using (
  budget_status='SUBMITTED'
  and created_by is distinct from (select auth.uid())
  and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','EXECUTIVE_APPROVER'])
)
with check (
  budget_status in ('APPROVED','REJECTED')
  and created_by is distinct from (select auth.uid())
  and approved_by=(select auth.uid())
  and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','EXECUTIVE_APPROVER'])
);

drop policy if exists finance_budget_lines_manage on public.finance_budget_lines;
create policy finance_budget_lines_insert_draft on public.finance_budget_lines for insert to authenticated
with check (
  public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','ACCOUNTANT'])
  and exists (select 1 from public.finance_budgets b
    where b.id=budget_id and b.created_by=(select auth.uid()) and b.budget_status in ('DRAFT','REJECTED'))
);
create policy finance_budget_lines_update_draft on public.finance_budget_lines for update to authenticated
using (
  public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','ACCOUNTANT'])
  and exists (select 1 from public.finance_budgets b
    where b.id=budget_id and b.created_by=(select auth.uid()) and b.budget_status in ('DRAFT','REJECTED'))
)
with check (
  public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','ACCOUNTANT'])
  and exists (select 1 from public.finance_budgets b
    where b.id=budget_id and b.created_by=(select auth.uid()) and b.budget_status in ('DRAFT','REJECTED'))
);
create policy finance_budget_lines_delete_draft on public.finance_budget_lines for delete to authenticated
using (
  public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','ACCOUNTANT'])
  and exists (select 1 from public.finance_budgets b
    where b.id=budget_id and b.created_by=(select auth.uid()) and b.budget_status in ('DRAFT','REJECTED'))
);

-- Procurement request preparers can submit their own draft; independent approvers decide submitted requests.
drop policy if exists finance_procurement_update on public.finance_procurement_requests;
create policy finance_procurement_update_draft on public.finance_procurement_requests for update to authenticated
using (
  requested_by=(select auth.uid()) and request_status='DRAFT'
  and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','PROCUREMENT_OFFICER'])
)
with check (
  requested_by=(select auth.uid()) and request_status in ('DRAFT','SUBMITTED')
  and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','PROCUREMENT_OFFICER'])
);
create policy finance_procurement_approve on public.finance_procurement_requests for update to authenticated
using (
  request_status='SUBMITTED'
  and requested_by is distinct from (select auth.uid())
  and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','EXECUTIVE_APPROVER'])
)
with check (
  request_status in ('APPROVED','REJECTED')
  and requested_by is distinct from (select auth.uid())
  and approved_by=(select auth.uid())
  and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','EXECUTIVE_APPROVER'])
);

drop policy if exists finance_procurement_items_manage on public.finance_procurement_items;
create policy finance_procurement_items_insert_draft on public.finance_procurement_items for insert to authenticated
with check (
  public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','PROCUREMENT_OFFICER'])
  and exists (select 1 from public.finance_procurement_requests r
    where r.id=request_id and r.requested_by=(select auth.uid()) and r.request_status='DRAFT')
);
create policy finance_procurement_items_update_draft on public.finance_procurement_items for update to authenticated
using (
  public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','PROCUREMENT_OFFICER'])
  and exists (select 1 from public.finance_procurement_requests r
    where r.id=request_id and r.requested_by=(select auth.uid()) and r.request_status='DRAFT')
)
with check (
  public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','PROCUREMENT_OFFICER'])
  and exists (select 1 from public.finance_procurement_requests r
    where r.id=request_id and r.requested_by=(select auth.uid()) and r.request_status='DRAFT')
);
create policy finance_procurement_items_delete_draft on public.finance_procurement_items for delete to authenticated
using (
  public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','PROCUREMENT_OFFICER'])
  and exists (select 1 from public.finance_procurement_requests r
    where r.id=request_id and r.requested_by=(select auth.uid()) and r.request_status='DRAFT')
);

-- Do not let clients manufacture procurement approval-history rows.
revoke insert,update,delete on public.finance_procurement_approvals from authenticated, anon;

create or replace function private.finance_procurement_approval_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.request_status is distinct from old.request_status
     and new.request_status in ('APPROVED','REJECTED') then
    insert into public.finance_procurement_approvals(request_id,decision,comments,actor_id)
    values(new.id,new.request_status,'Decision captured automatically from the approved request status.',auth.uid());
  end if;
  return new;
end;
$function$;
revoke all on function private.finance_procurement_approval_audit() from public, anon, authenticated;

create trigger finance_procurement_approval_audit
after update of request_status on public.finance_procurement_requests
for each row execute function private.finance_procurement_approval_audit();

-- Journal lines are editable only while the parent journal is the creator's draft/rejected record.
drop policy if exists finance_journal_lines_manage on public.finance_journal_lines;
create policy finance_journal_lines_insert_draft on public.finance_journal_lines for insert to authenticated
with check (
  public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','ACCOUNTANT'])
  and exists (select 1 from public.finance_journal_entries e
    where e.id=entry_id and e.created_by=(select auth.uid()) and e.entry_status in ('DRAFT','REJECTED'))
);
create policy finance_journal_lines_update_draft on public.finance_journal_lines for update to authenticated
using (
  public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','ACCOUNTANT'])
  and exists (select 1 from public.finance_journal_entries e
    where e.id=entry_id and e.created_by=(select auth.uid()) and e.entry_status in ('DRAFT','REJECTED'))
)
with check (
  public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','ACCOUNTANT'])
  and exists (select 1 from public.finance_journal_entries e
    where e.id=entry_id and e.created_by=(select auth.uid()) and e.entry_status in ('DRAFT','REJECTED'))
);
create policy finance_journal_lines_delete_draft on public.finance_journal_lines for delete to authenticated
using (
  public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','ACCOUNTANT'])
  and exists (select 1 from public.finance_journal_entries e
    where e.id=entry_id and e.created_by=(select auth.uid()) and e.entry_status in ('DRAFT','REJECTED'))
);

drop policy if exists finance_journals_update_draft on public.finance_journal_entries;
create policy finance_journals_update_draft on public.finance_journal_entries for update to authenticated
using (
  created_by=(select auth.uid()) and entry_status in ('DRAFT','REJECTED')
  and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','ACCOUNTANT'])
)
with check (
  created_by=(select auth.uid()) and entry_status in ('DRAFT','SUBMITTED','REJECTED')
  and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','ACCOUNTANT'])
);
create policy finance_journals_post_submitted on public.finance_journal_entries for update to authenticated
using (
  entry_status='SUBMITTED' and created_by is distinct from (select auth.uid())
  and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','EXECUTIVE_APPROVER'])
)
with check (
  entry_status='POSTED' and created_by is distinct from (select auth.uid())
  and approved_by=(select auth.uid())
  and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','EXECUTIVE_APPROVER'])
);

-- Invoker-rights RPC: the RLS approval policy above enforces the separate approver.
create or replace function public.finance_post_journal_entry(p_entry_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_entry public.finance_journal_entries%rowtype;
  v_debits numeric(16,2);
  v_credits numeric(16,2);
  v_lines integer;
begin
  if not public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','EXECUTIVE_APPROVER']) then
    raise exception 'You are not authorised to post financial journals.';
  end if;

  select * into v_entry
  from public.finance_journal_entries
  where id=p_entry_id
  for update;

  if not found then raise exception 'Journal entry not found.'; end if;
  if v_entry.entry_status<>'SUBMITTED' then raise exception 'Only submitted journals can be posted.'; end if;
  if v_entry.created_by=auth.uid() then raise exception 'The journal preparer cannot approve or post their own entry.'; end if;

  select coalesce(sum(debit_amount),0),coalesce(sum(credit_amount),0),count(*)
    into v_debits,v_credits,v_lines
  from public.finance_journal_lines
  where entry_id=p_entry_id;

  if v_lines<2 or v_debits<=0 or v_credits<=0 or v_debits<>v_credits then
    raise exception 'Journal is not balanced. Debits and credits must be equal and contain at least two lines.';
  end if;

  update public.finance_journal_entries
  set entry_status='POSTED',approved_by=auth.uid(),approved_at=now(),posted_at=now(),updated_at=now()
  where id=p_entry_id;
end;
$function$;

revoke all on function public.finance_post_journal_entry(uuid) from public, anon;
grant execute on function public.finance_post_journal_entry(uuid) to authenticated;

-- Private document buckets. There is no public read policy for either bucket.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values
 ('nt-confidential-documents','nt-confidential-documents',false,10485760,array['application/pdf','image/jpeg','image/png']),
 ('finance-private-documents','finance-private-documents',false,15728640,array['application/pdf','image/jpeg','image/png','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do update
set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists nt_confidential_files_read on storage.objects;
create policy nt_confidential_files_read on storage.objects for select to authenticated
using (
  bucket_id='nt-confidential-documents'
  and (
    ((storage.foldername(name))[1]='medical' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_MEDICAL_OFFICER']))
    or ((storage.foldername(name))[1]='travel' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_LOGISTICS_OFFICER']))
    or ((storage.foldername(name))[1]='identity' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_TEAM_MANAGER']))
    or ((storage.foldername(name))[1]='equipment' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_LOGISTICS_OFFICER','NT_EQUIPMENT_OFFICER']))
  )
);
drop policy if exists nt_confidential_files_insert on storage.objects;
create policy nt_confidential_files_insert on storage.objects for insert to authenticated
with check (
  bucket_id='nt-confidential-documents'
  and (
    ((storage.foldername(name))[1]='medical' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_MEDICAL_OFFICER']))
    or ((storage.foldername(name))[1]='travel' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_LOGISTICS_OFFICER']))
    or ((storage.foldername(name))[1]='identity' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_TEAM_MANAGER']))
    or ((storage.foldername(name))[1]='equipment' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_LOGISTICS_OFFICER','NT_EQUIPMENT_OFFICER']))
  )
);
drop policy if exists nt_confidential_files_update on storage.objects;
create policy nt_confidential_files_update on storage.objects for update to authenticated
using (
  bucket_id='nt-confidential-documents'
  and (
    ((storage.foldername(name))[1]='medical' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_MEDICAL_OFFICER']))
    or ((storage.foldername(name))[1]='travel' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_LOGISTICS_OFFICER']))
    or ((storage.foldername(name))[1]='identity' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_TEAM_MANAGER']))
    or ((storage.foldername(name))[1]='equipment' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_LOGISTICS_OFFICER','NT_EQUIPMENT_OFFICER']))
  )
)
with check (
  bucket_id='nt-confidential-documents'
  and (
    ((storage.foldername(name))[1]='medical' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_MEDICAL_OFFICER']))
    or ((storage.foldername(name))[1]='travel' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_LOGISTICS_OFFICER']))
    or ((storage.foldername(name))[1]='identity' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_TEAM_MANAGER']))
    or ((storage.foldername(name))[1]='equipment' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_LOGISTICS_OFFICER','NT_EQUIPMENT_OFFICER']))
  )
);
drop policy if exists nt_confidential_files_delete on storage.objects;
create policy nt_confidential_files_delete on storage.objects for delete to authenticated
using (
  bucket_id='nt-confidential-documents'
  and (
    ((storage.foldername(name))[1]='medical' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_MEDICAL_OFFICER']))
    or ((storage.foldername(name))[1]='travel' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_LOGISTICS_OFFICER']))
    or ((storage.foldername(name))[1]='identity' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_TEAM_MANAGER']))
    or ((storage.foldername(name))[1]='equipment' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_LOGISTICS_OFFICER','NT_EQUIPMENT_OFFICER']))
  )
);

drop policy if exists finance_private_files_read on storage.objects;
create policy finance_private_files_read on storage.objects for select to authenticated
using (
  bucket_id='finance-private-documents'
  and (
    ((storage.foldername(name))[1]='finance' and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','ACCOUNTANT','INTERNAL_AUDITOR','EXECUTIVE_APPROVER']))
    or ((storage.foldername(name))[1]='procurement' and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','PROCUREMENT_OFFICER','INTERNAL_AUDITOR','EXECUTIVE_APPROVER']))
    or ((storage.foldername(name))[1]='projects' and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','PROJECT_MANAGER','INTERNAL_AUDITOR','EXECUTIVE_APPROVER']))
  )
);
drop policy if exists finance_private_files_insert on storage.objects;
create policy finance_private_files_insert on storage.objects for insert to authenticated
with check (
  bucket_id='finance-private-documents'
  and (
    ((storage.foldername(name))[1]='finance' and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','ACCOUNTANT']))
    or ((storage.foldername(name))[1]='procurement' and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','PROCUREMENT_OFFICER']))
    or ((storage.foldername(name))[1]='projects' and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','PROJECT_MANAGER']))
  )
);
drop policy if exists finance_private_files_update on storage.objects;
create policy finance_private_files_update on storage.objects for update to authenticated
using (
  bucket_id='finance-private-documents'
  and (
    ((storage.foldername(name))[1]='finance' and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','ACCOUNTANT']))
    or ((storage.foldername(name))[1]='procurement' and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','PROCUREMENT_OFFICER']))
    or ((storage.foldername(name))[1]='projects' and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','PROJECT_MANAGER']))
  )
)
with check (
  bucket_id='finance-private-documents'
  and (
    ((storage.foldername(name))[1]='finance' and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','ACCOUNTANT']))
    or ((storage.foldername(name))[1]='procurement' and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','PROCUREMENT_OFFICER']))
    or ((storage.foldername(name))[1]='projects' and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','PROJECT_MANAGER']))
  )
);
drop policy if exists finance_private_files_delete on storage.objects;
create policy finance_private_files_delete on storage.objects for delete to authenticated
using (
  bucket_id='finance-private-documents'
  and (
    ((storage.foldername(name))[1]='finance' and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','ACCOUNTANT']))
    or ((storage.foldername(name))[1]='procurement' and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','PROCUREMENT_OFFICER']))
    or ((storage.foldername(name))[1]='projects' and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','PROJECT_MANAGER']))
  )
);

create index if not exists nt_players_name_idx on public.nt_players(player_name);
create index if not exists nt_events_team_date_idx on public.nt_events(team_id,start_date desc);
create index if not exists nt_callups_event_status_idx on public.nt_callups(event_id,selection_status);
create index if not exists nt_travel_event_idx on public.nt_travel_records(event_id);
create index if not exists nt_medical_event_player_idx on public.nt_medical_clearances(event_id,player_id);
create index if not exists finance_budgets_status_year_idx on public.finance_budgets(budget_status,fiscal_year);
create index if not exists finance_procurement_status_created_idx on public.finance_procurement_requests(request_status,created_at desc);
create index if not exists finance_projects_status_dates_idx on public.finance_projects(project_status,start_date,end_date);
create index if not exists finance_journal_status_date_idx on public.finance_journal_entries(entry_status,entry_date desc);
create index if not exists finance_journal_lines_entry_idx on public.finance_journal_lines(entry_id);
create index if not exists slfa_module_audit_app_time_idx on public.slfa_module_audit_log(application_key,occurred_at desc);
create index if not exists slfa_module_access_user_app_idx on public.slfa_module_access(user_id,application_key,access_status);


-- Document references and private file attachment support.
alter table public.finance_budgets
  add column if not exists supporting_document_path text;

alter table public.finance_suppliers
  add column if not exists contract_document_path text;

alter table public.finance_procurement_requests
  add column if not exists supporting_document_path text;

alter table public.finance_projects
  add column if not exists supporting_document_path text;

alter table public.finance_journal_entries
  add column if not exists attachment_path text;

create index if not exists finance_procurement_request_supplier_idx
  on public.finance_procurement_requests(supplier_id);
create index if not exists finance_budget_lines_budget_idx
  on public.finance_budget_lines(budget_id);
create index if not exists finance_procurement_items_request_idx
  on public.finance_procurement_items(request_id);
create index if not exists finance_project_milestones_project_idx
  on public.finance_project_milestones(project_id);


-- Re-check the master SLFA account status on every access decision.
-- An active module assignment must not survive account suspension.
create or replace function public.has_slfa_module_access(p_application_key text, p_roles text[] default null)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $function$
  select
    coalesce(public.app_role() = 'SUPER_ADMIN', false)
    or (
      public.app_role() is not null
      and public.app_role() <> 'DEVELOPER'
      and exists (
        select 1
        from public.slfa_module_access a
        where a.user_id = (select auth.uid())
          and a.application_key = p_application_key
          and a.access_status = 'ACTIVE'
          and (p_roles is null or a.role_key = any(p_roles))
      )
    );
$function$;

revoke all on function public.has_slfa_module_access(text,text[]) from public, anon;
grant execute on function public.has_slfa_module_access(text,text[]) to authenticated;

alter table public.finance_journal_entries
  add column if not exists currency text not null default 'SLE'
  check (currency in ('SLE','USD','EUR','GBP'));


-- Restrict project managers to projects specifically assigned to their account.
drop policy if exists finance_projects_read on public.finance_projects;
create policy finance_projects_read on public.finance_projects for select to authenticated
using (
  public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','INTERNAL_AUDITOR','EXECUTIVE_APPROVER'])
  or (
    public.has_slfa_module_access('FINANCE',array['PROJECT_MANAGER'])
    and project_manager=(select auth.uid())
  )
);

drop policy if exists finance_projects_insert on public.finance_projects;
create policy finance_projects_insert on public.finance_projects for insert to authenticated
with check (
  created_by=(select auth.uid())
  and (
    public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN'])
    or (
      public.has_slfa_module_access('FINANCE',array['PROJECT_MANAGER'])
      and project_manager=(select auth.uid())
    )
  )
);

drop policy if exists finance_projects_update on public.finance_projects;
create policy finance_projects_update on public.finance_projects for update to authenticated
using (
  public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN'])
  or (
    public.has_slfa_module_access('FINANCE',array['PROJECT_MANAGER'])
    and project_manager=(select auth.uid())
  )
)
with check (
  public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN'])
  or (
    public.has_slfa_module_access('FINANCE',array['PROJECT_MANAGER'])
    and project_manager=(select auth.uid())
  )
);

-- Milestone visibility and editing follow the project assignment.
drop policy if exists finance_milestones_read on public.finance_project_milestones;
create policy finance_milestones_read on public.finance_project_milestones for select to authenticated
using (
  public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','INTERNAL_AUDITOR','EXECUTIVE_APPROVER'])
  or (
    public.has_slfa_module_access('FINANCE',array['PROJECT_MANAGER'])
    and exists (
      select 1 from public.finance_projects p
      where p.id=project_id and p.project_manager=(select auth.uid())
    )
  )
);

drop policy if exists finance_milestones_manage on public.finance_project_milestones;
drop policy if exists finance_milestones_insert on public.finance_project_milestones;
drop policy if exists finance_milestones_update on public.finance_project_milestones;
drop policy if exists finance_milestones_delete on public.finance_project_milestones;

create policy finance_milestones_insert on public.finance_project_milestones for insert to authenticated
with check (
  updated_by=(select auth.uid())
  and (
    public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN'])
    or (
      public.has_slfa_module_access('FINANCE',array['PROJECT_MANAGER'])
      and exists (
        select 1 from public.finance_projects p
        where p.id=project_id and p.project_manager=(select auth.uid())
      )
    )
  )
);

create policy finance_milestones_update on public.finance_project_milestones for update to authenticated
using (
  public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN'])
  or (
    public.has_slfa_module_access('FINANCE',array['PROJECT_MANAGER'])
    and exists (
      select 1 from public.finance_projects p
      where p.id=project_id and p.project_manager=(select auth.uid())
    )
  )
)
with check (
  updated_by=(select auth.uid())
  and (
    public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN'])
    or (
      public.has_slfa_module_access('FINANCE',array['PROJECT_MANAGER'])
      and exists (
        select 1 from public.finance_projects p
        where p.id=project_id and p.project_manager=(select auth.uid())
      )
    )
  )
);

create policy finance_milestones_delete on public.finance_project_milestones for delete to authenticated
using (
  public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN'])
  or (
    public.has_slfa_module_access('FINANCE',array['PROJECT_MANAGER'])
    and exists (
      select 1 from public.finance_projects p
      where p.id=project_id and p.project_manager=(select auth.uid())
    )
  )
);


-- Validate project manager assignments against the active Finance role directory.
create or replace function private.validate_finance_project_manager()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.project_manager is not null and not exists (
    select 1
    from public.user_profiles p
    join public.slfa_module_access a on a.user_id=p.id
    where p.id=new.project_manager
      and p.status='Active'
      and a.application_key='FINANCE'
      and a.role_key='PROJECT_MANAGER'
      and a.access_status='ACTIVE'
  ) then
    raise exception 'The assigned project manager must have an active SLFA account and active Finance Project Manager access.';
  end if;
  return new;
end;
$function$;

revoke all on function private.validate_finance_project_manager() from public, anon, authenticated;
drop trigger if exists validate_finance_project_manager on public.finance_projects;
create trigger validate_finance_project_manager
before insert or update of project_manager on public.finance_projects
for each row execute function private.validate_finance_project_manager();


-- Final security hardening: keep project and financial data scoped to the assigned role.
-- These statements are part of the still-unapplied development migration.

-- Project Managers work through assigned projects and milestones; they do not receive
-- organisation-wide budget or budget-line visibility.
drop policy if exists finance_budgets_read on public.finance_budgets;
create policy finance_budgets_read on public.finance_budgets for select to authenticated
using (
  public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','ACCOUNTANT','INTERNAL_AUDITOR','EXECUTIVE_APPROVER'])
);

drop policy if exists finance_budget_lines_read on public.finance_budget_lines;
create policy finance_budget_lines_read on public.finance_budget_lines for select to authenticated
using (
  public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','ACCOUNTANT','INTERNAL_AUDITOR','EXECUTIVE_APPROVER'])
);

-- Only Finance Admin creates and maintains the project register and assigns managers.
-- Project Managers record delivery progress in their assigned milestone records.
drop policy if exists finance_projects_insert on public.finance_projects;
create policy finance_projects_insert on public.finance_projects for insert to authenticated
with check (
  created_by=(select auth.uid())
  and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN'])
);

drop policy if exists finance_projects_update on public.finance_projects;
create policy finance_projects_update on public.finance_projects for update to authenticated
using (public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN']))
with check (public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN']));

drop policy if exists finance_milestones_delete on public.finance_project_milestones;
create policy finance_milestones_delete on public.finance_project_milestones for delete to authenticated
using (public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN']));

-- Allow a rejected budget / procurement request to be corrected and resubmitted
-- by its original preparer. Approval metadata is cleared on resubmission below.
drop policy if exists finance_procurement_update_draft on public.finance_procurement_requests;
create policy finance_procurement_update_draft on public.finance_procurement_requests for update to authenticated
using (
  requested_by=(select auth.uid())
  and request_status in ('DRAFT','REJECTED')
  and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','PROCUREMENT_OFFICER'])
)
with check (
  requested_by=(select auth.uid())
  and request_status in ('DRAFT','SUBMITTED','REJECTED')
  and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','PROCUREMENT_OFFICER'])
);

drop policy if exists finance_procurement_items_insert_draft on public.finance_procurement_items;
create policy finance_procurement_items_insert_draft on public.finance_procurement_items for insert to authenticated
with check (
  public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','PROCUREMENT_OFFICER'])
  and exists (
    select 1 from public.finance_procurement_requests r
    where r.id=request_id and r.requested_by=(select auth.uid())
      and r.request_status in ('DRAFT','REJECTED')
  )
);

drop policy if exists finance_procurement_items_update_draft on public.finance_procurement_items;
create policy finance_procurement_items_update_draft on public.finance_procurement_items for update to authenticated
using (
  public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','PROCUREMENT_OFFICER'])
  and exists (
    select 1 from public.finance_procurement_requests r
    where r.id=request_id and r.requested_by=(select auth.uid())
      and r.request_status in ('DRAFT','REJECTED')
  )
)
with check (
  public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','PROCUREMENT_OFFICER'])
  and exists (
    select 1 from public.finance_procurement_requests r
    where r.id=request_id and r.requested_by=(select auth.uid())
      and r.request_status in ('DRAFT','REJECTED')
  )
);

drop policy if exists finance_procurement_items_delete_draft on public.finance_procurement_items;
create policy finance_procurement_items_delete_draft on public.finance_procurement_items for delete to authenticated
using (
  public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','PROCUREMENT_OFFICER'])
  and exists (
    select 1 from public.finance_procurement_requests r
    where r.id=request_id and r.requested_by=(select auth.uid())
      and r.request_status in ('DRAFT','REJECTED')
  )
);

-- Approval policies require a recorded decision timestamp as well as the acting approver.
drop policy if exists finance_budgets_approve on public.finance_budgets;
create policy finance_budgets_approve on public.finance_budgets for update to authenticated
using (
  budget_status='SUBMITTED'
  and created_by is distinct from (select auth.uid())
  and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','EXECUTIVE_APPROVER'])
)
with check (
  budget_status in ('APPROVED','REJECTED')
  and created_by is distinct from (select auth.uid())
  and approved_by=(select auth.uid())
  and approved_at is not null
  and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','EXECUTIVE_APPROVER'])
);

drop policy if exists finance_procurement_approve on public.finance_procurement_requests;
create policy finance_procurement_approve on public.finance_procurement_requests for update to authenticated
using (
  request_status='SUBMITTED'
  and requested_by is distinct from (select auth.uid())
  and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','EXECUTIVE_APPROVER'])
)
with check (
  request_status in ('APPROVED','REJECTED')
  and requested_by is distinct from (select auth.uid())
  and approved_by=(select auth.uid())
  and approved_at is not null
  and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','EXECUTIVE_APPROVER'])
);

drop policy if exists finance_journals_post_submitted on public.finance_journal_entries;
create policy finance_journals_post_submitted on public.finance_journal_entries for update to authenticated
using (
  entry_status='SUBMITTED'
  and created_by is distinct from (select auth.uid())
  and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','EXECUTIVE_APPROVER'])
)
with check (
  entry_status='POSTED'
  and created_by is distinct from (select auth.uid())
  and approved_by=(select auth.uid())
  and approved_at is not null
  and posted_at is not null
  and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','EXECUTIVE_APPROVER'])
);

-- RLS controls rows, not individual columns. This trigger prevents approvers from
-- changing submitted amounts, references or other business fields in the same
-- request that records an approval. It also protects journal posting from direct
-- table updates that attempt to bypass the balanced-journal RPC check.
create or replace function private.enforce_finance_record_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user uuid := auth.uid();
  v_finance_admin boolean := public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN']);
  v_accountant boolean := public.has_slfa_module_access('FINANCE',array['ACCOUNTANT']);
  v_procurement boolean := public.has_slfa_module_access('FINANCE',array['PROCUREMENT_OFFICER']);
  v_approver boolean := public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','EXECUTIVE_APPROVER']);
  v_debits numeric(16,2);
  v_credits numeric(16,2);
  v_lines integer;
begin
  if tg_table_name='finance_budgets' then
    if old.budget_status='SUBMITTED' and new.budget_status in ('APPROVED','REJECTED') then
      if old.created_by is not distinct from v_user or not v_approver then
        raise exception 'A budget must be decided by an authorised person other than its preparer.';
      end if;
      if new.approved_by is distinct from v_user or new.approved_at is null then
        raise exception 'The budget decision must record the current approver and decision time.';
      end if;
      if row(new.fiscal_year,new.department,new.funding_source,new.currency,new.total_amount,new.notes,new.created_by,new.created_at)
         is distinct from
         row(old.fiscal_year,old.department,old.funding_source,old.currency,old.total_amount,old.notes,old.created_by,old.created_at) then
        raise exception 'Budget details cannot be changed during approval. Return or reject it for correction.';
      end if;
    elsif old.budget_status in ('DRAFT','REJECTED')
      and old.created_by=v_user and (v_finance_admin or v_accountant) then
      if new.budget_status not in ('DRAFT','SUBMITTED','REJECTED') then
        raise exception 'A preparer can only edit, submit or resubmit a draft budget.';
      end if;
      new.approved_by := null;
      new.approved_at := null;
    else
      raise exception 'This budget state cannot be changed by this account.';
    end if;

  elsif tg_table_name='finance_procurement_requests' then
    if old.request_status='SUBMITTED' and new.request_status in ('APPROVED','REJECTED') then
      if old.requested_by is not distinct from v_user or not v_approver then
        raise exception 'A procurement request must be decided by an authorised person other than its requester.';
      end if;
      if new.approved_by is distinct from v_user or new.approved_at is null then
        raise exception 'The procurement decision must record the current approver and decision time.';
      end if;
      if row(new.request_reference,new.department,new.request_title,new.justification,new.estimated_amount,new.currency,new.priority,new.requested_by,new.supplier_id,new.created_at)
         is distinct from
         row(old.request_reference,old.department,old.request_title,old.justification,old.estimated_amount,old.currency,old.priority,old.requested_by,old.supplier_id,old.created_at) then
        raise exception 'Procurement details cannot be changed during approval. Return the request for correction.';
      end if;
    elsif old.request_status in ('DRAFT','REJECTED')
      and old.requested_by=v_user and (v_finance_admin or v_procurement) then
      if new.request_status not in ('DRAFT','SUBMITTED','REJECTED') then
        raise exception 'A requester can only edit, submit or resubmit a draft procurement request.';
      end if;
      new.approved_by := null;
      new.approved_at := null;
    else
      raise exception 'This procurement request state cannot be changed by this account.';
    end if;

  elsif tg_table_name='finance_journal_entries' then
    if old.entry_status='SUBMITTED' and new.entry_status='POSTED' then
      if old.created_by is not distinct from v_user or not v_approver then
        raise exception 'A journal must be posted by an authorised person other than its preparer.';
      end if;
      if new.approved_by is distinct from v_user or new.approved_at is null or new.posted_at is null then
        raise exception 'Journal posting must record the current approver and posting timestamps.';
      end if;
      if row(new.entry_reference,new.entry_date,new.description,new.currency,new.created_by,new.created_at)
         is distinct from
         row(old.entry_reference,old.entry_date,old.description,old.currency,old.created_by,old.created_at) then
        raise exception 'Journal details cannot be changed during posting.';
      end if;
      select coalesce(sum(l.debit_amount),0),coalesce(sum(l.credit_amount),0),count(*)
        into v_debits,v_credits,v_lines
      from public.finance_journal_lines l
      where l.entry_id=old.id;
      if v_lines<2 or v_debits<=0 or v_credits<=0 or v_debits<>v_credits then
        raise exception 'Journal is not balanced. At least two lines and equal non-zero debit and credit totals are required.';
      end if;
    elsif old.entry_status in ('DRAFT','REJECTED')
      and old.created_by=v_user and (v_finance_admin or v_accountant) then
      if new.entry_status not in ('DRAFT','SUBMITTED','REJECTED') then
        raise exception 'A preparer can only edit or submit a draft journal.';
      end if;
      new.approved_by := null;
      new.approved_at := null;
      new.posted_at := null;
    else
      raise exception 'This journal state cannot be changed by this account.';
    end if;

  elsif tg_table_name='finance_projects' then
    if new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at then
      raise exception 'Project creator and creation time are immutable.';
    end if;
    -- Project Manager accounts do not edit project ownership, approved budgets,
    -- funding details or project identity. They update milestones instead.
    if not v_finance_admin then
      raise exception 'Only the Finance Administrator can change the project register.';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$function$;

revoke all on function private.enforce_finance_record_integrity() from public, anon, authenticated;

drop trigger if exists finance_budget_record_integrity on public.finance_budgets;
create trigger finance_budget_record_integrity
before update on public.finance_budgets
for each row execute function private.enforce_finance_record_integrity();

drop trigger if exists finance_procurement_record_integrity on public.finance_procurement_requests;
create trigger finance_procurement_record_integrity
before update on public.finance_procurement_requests
for each row execute function private.enforce_finance_record_integrity();

drop trigger if exists finance_journal_record_integrity on public.finance_journal_entries;
create trigger finance_journal_record_integrity
before update on public.finance_journal_entries
for each row execute function private.enforce_finance_record_integrity();

drop trigger if exists finance_project_record_integrity on public.finance_projects;
create trigger finance_project_record_integrity
before update on public.finance_projects
for each row execute function private.enforce_finance_record_integrity();

-- Project document paths use projects/{project_id}/{uploader_id}/{filename}.
-- Project Managers can only list or retrieve documents for projects assigned to them.
drop policy if exists finance_private_files_read on storage.objects;
create policy finance_private_files_read on storage.objects for select to authenticated
using (
  bucket_id='finance-private-documents'
  and (
    ((storage.foldername(name))[1]='finance' and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','ACCOUNTANT','INTERNAL_AUDITOR','EXECUTIVE_APPROVER']))
    or ((storage.foldername(name))[1]='procurement' and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','PROCUREMENT_OFFICER','INTERNAL_AUDITOR','EXECUTIVE_APPROVER']))
    or (
      (storage.foldername(name))[1]='projects'
      and (
        public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','INTERNAL_AUDITOR','EXECUTIVE_APPROVER'])
        or (
          public.has_slfa_module_access('FINANCE',array['PROJECT_MANAGER'])
          and exists (
            select 1 from public.finance_projects p
            where p.id::text=(storage.foldername(name))[2]
              and p.project_manager=(select auth.uid())
          )
        )
      )
    )
  )
);

drop policy if exists finance_private_files_insert on storage.objects;
create policy finance_private_files_insert on storage.objects for insert to authenticated
with check (
  bucket_id='finance-private-documents'
  and (
    ((storage.foldername(name))[1]='finance' and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','ACCOUNTANT']))
    or ((storage.foldername(name))[1]='procurement' and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','PROCUREMENT_OFFICER']))
    or (
      (storage.foldername(name))[1]='projects'
      and (
        public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN'])
        or (
          public.has_slfa_module_access('FINANCE',array['PROJECT_MANAGER'])
          and exists (
            select 1 from public.finance_projects p
            where p.id::text=(storage.foldername(name))[2]
              and p.project_manager=(select auth.uid())
          )
        )
      )
    )
  )
);

drop policy if exists finance_private_files_update on storage.objects;
create policy finance_private_files_update on storage.objects for update to authenticated
using (
  bucket_id='finance-private-documents'
  and (
    ((storage.foldername(name))[1]='finance' and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','ACCOUNTANT']))
    or ((storage.foldername(name))[1]='procurement' and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','PROCUREMENT_OFFICER']))
    or (
      (storage.foldername(name))[1]='projects'
      and (
        public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN'])
        or (
          public.has_slfa_module_access('FINANCE',array['PROJECT_MANAGER'])
          and exists (
            select 1 from public.finance_projects p
            where p.id::text=(storage.foldername(name))[2]
              and p.project_manager=(select auth.uid())
          )
        )
      )
    )
  )
)
with check (
  bucket_id='finance-private-documents'
  and (
    ((storage.foldername(name))[1]='finance' and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','ACCOUNTANT']))
    or ((storage.foldername(name))[1]='procurement' and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','PROCUREMENT_OFFICER']))
    or (
      (storage.foldername(name))[1]='projects'
      and (
        public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN'])
        or (
          public.has_slfa_module_access('FINANCE',array['PROJECT_MANAGER'])
          and exists (
            select 1 from public.finance_projects p
            where p.id::text=(storage.foldername(name))[2]
              and p.project_manager=(select auth.uid())
          )
        )
      )
    )
  )
);

drop policy if exists finance_private_files_delete on storage.objects;
create policy finance_private_files_delete on storage.objects for delete to authenticated
using (
  bucket_id='finance-private-documents'
  and (
    ((storage.foldername(name))[1]='finance' and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','ACCOUNTANT']))
    or ((storage.foldername(name))[1]='procurement' and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','PROCUREMENT_OFFICER']))
    or (
      (storage.foldername(name))[1]='projects'
      and (
        public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN'])
        or (
          public.has_slfa_module_access('FINANCE',array['PROJECT_MANAGER'])
          and exists (
            select 1 from public.finance_projects p
            where p.id::text=(storage.foldername(name))[2]
              and p.project_manager=(select auth.uid())
          )
        )
      )
    )
  )
);


-- Clinical information is kept separate from operational fitness-to-train clearance.
-- Only a user with an explicit NT_MEDICAL_OFFICER module assignment can access it.
create table if not exists public.nt_medical_clinical_notes (
  id uuid primary key default gen_random_uuid(),
  clearance_id uuid not null unique references public.nt_medical_clearances(id) on delete cascade,
  restriction_summary text,
  clinician_notes text,
  document_path text,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.nt_medical_clinical_notes enable row level security;

create or replace function public.is_slfa_medical_officer()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $function$
  select coalesce(
    public.app_role() is not null
    and public.app_role() <> 'DEVELOPER'
    and exists (
      select 1
      from public.slfa_module_access a
      where a.user_id=(select auth.uid())
        and a.application_key='NATIONAL_TEAMS'
        and a.role_key='NT_MEDICAL_OFFICER'
        and a.access_status='ACTIVE'
    ),
    false
  );
$function$;

revoke all on function public.is_slfa_medical_officer() from public, anon;
grant execute on function public.is_slfa_medical_officer() to authenticated;

-- Keep the basic clearance decision visible to the National Teams Administrator.
-- Only the explicitly assigned Medical Officer may change clearance status.
drop policy if exists nt_medical_manage on public.nt_medical_clearances;
create policy nt_medical_manage on public.nt_medical_clearances for all to authenticated
using (public.is_slfa_medical_officer())
with check (public.is_slfa_medical_officer());

drop policy if exists nt_medical_clinical_notes_read on public.nt_medical_clinical_notes;
create policy nt_medical_clinical_notes_read on public.nt_medical_clinical_notes
for select to authenticated
using (public.is_slfa_medical_officer());

drop policy if exists nt_medical_clinical_notes_insert on public.nt_medical_clinical_notes;
create policy nt_medical_clinical_notes_insert on public.nt_medical_clinical_notes
for insert to authenticated
with check (
  public.is_slfa_medical_officer()
  and created_by=(select auth.uid())
);

drop policy if exists nt_medical_clinical_notes_update on public.nt_medical_clinical_notes;
create policy nt_medical_clinical_notes_update on public.nt_medical_clinical_notes
for update to authenticated
using (public.is_slfa_medical_officer())
with check (
  public.is_slfa_medical_officer()
  and updated_by=(select auth.uid())
);

revoke all on public.nt_medical_clinical_notes from public, anon, authenticated;
grant select,insert,update on public.nt_medical_clinical_notes to authenticated;

-- Medical document storage is more restricted than the general National Teams workspace.
-- The System Admin can see clearance outcomes but cannot read clinical notes or documents.
drop policy if exists nt_confidential_files_read on storage.objects;
create policy nt_confidential_files_read on storage.objects for select to authenticated
using (
  bucket_id='nt-confidential-documents'
  and (
    ((storage.foldername(name))[1]='medical' and public.is_slfa_medical_officer())
    or ((storage.foldername(name))[1]='travel' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_LOGISTICS_OFFICER']))
    or ((storage.foldername(name))[1]='identity' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_TEAM_MANAGER']))
    or ((storage.foldername(name))[1]='equipment' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_LOGISTICS_OFFICER','NT_EQUIPMENT_OFFICER']))
  )
);

drop policy if exists nt_confidential_files_insert on storage.objects;
create policy nt_confidential_files_insert on storage.objects for insert to authenticated
with check (
  bucket_id='nt-confidential-documents'
  and (
    ((storage.foldername(name))[1]='medical' and public.is_slfa_medical_officer())
    or ((storage.foldername(name))[1]='travel' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_LOGISTICS_OFFICER']))
    or ((storage.foldername(name))[1]='identity' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_TEAM_MANAGER']))
    or ((storage.foldername(name))[1]='equipment' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_LOGISTICS_OFFICER','NT_EQUIPMENT_OFFICER']))
  )
);

drop policy if exists nt_confidential_files_update on storage.objects;
create policy nt_confidential_files_update on storage.objects for update to authenticated
using (
  bucket_id='nt-confidential-documents'
  and (
    ((storage.foldername(name))[1]='medical' and public.is_slfa_medical_officer())
    or ((storage.foldername(name))[1]='travel' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_LOGISTICS_OFFICER']))
    or ((storage.foldername(name))[1]='identity' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_TEAM_MANAGER']))
    or ((storage.foldername(name))[1]='equipment' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_LOGISTICS_OFFICER','NT_EQUIPMENT_OFFICER']))
  )
)
with check (
  bucket_id='nt-confidential-documents'
  and (
    ((storage.foldername(name))[1]='medical' and public.is_slfa_medical_officer())
    or ((storage.foldername(name))[1]='travel' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_LOGISTICS_OFFICER']))
    or ((storage.foldername(name))[1]='identity' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_TEAM_MANAGER']))
    or ((storage.foldername(name))[1]='equipment' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_LOGISTICS_OFFICER','NT_EQUIPMENT_OFFICER']))
  )
);

drop policy if exists nt_confidential_files_delete on storage.objects;
create policy nt_confidential_files_delete on storage.objects for delete to authenticated
using (
  bucket_id='nt-confidential-documents'
  and (
    ((storage.foldername(name))[1]='medical' and public.is_slfa_medical_officer())
    or ((storage.foldername(name))[1]='travel' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_LOGISTICS_OFFICER']))
    or ((storage.foldername(name))[1]='identity' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_TEAM_MANAGER']))
    or ((storage.foldername(name))[1]='equipment' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN','NT_LOGISTICS_OFFICER','NT_EQUIPMENT_OFFICER']))
  )
);

-- Ensure medical-note changes are covered by the application audit trail.
drop trigger if exists audit_nt_medical_clinical_notes on public.nt_medical_clinical_notes;
create trigger audit_nt_medical_clinical_notes
after insert or update on public.nt_medical_clinical_notes
for each row execute function private.slfa_module_audit_trigger('NATIONAL_TEAMS');

-- Medical Officers can review the audit entries for the clinical-note table only.
drop policy if exists slfa_module_audit_read on public.slfa_module_audit_log;
create policy slfa_module_audit_read on public.slfa_module_audit_log for select to authenticated
using (
  (application_key='NATIONAL_TEAMS' and public.has_slfa_module_access('NATIONAL_TEAMS',array['NT_SYSTEM_ADMIN']))
  or (application_key='NATIONAL_TEAMS' and table_name='nt_medical_clinical_notes' and public.is_slfa_medical_officer())
  or (application_key='FINANCE' and public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','INTERNAL_AUDITOR','EXECUTIVE_APPROVER']))
);

-- A system-admin account with a stale Project Manager assignment must not be
-- accepted as an assigned project manager if that account is a Developer.
create or replace function private.validate_finance_project_manager()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.project_manager is not null and not exists (
    select 1
    from public.user_profiles p
    join public.slfa_module_access a on a.user_id=p.id
    where p.id=new.project_manager
      and p.status='Active'
      and upper(coalesce(p.system_role,'')) <> 'DEVELOPER'
      and a.application_key='FINANCE'
      and a.role_key='PROJECT_MANAGER'
      and a.access_status='ACTIVE'
  ) then
    raise exception 'The assigned project manager must have an active non-Developer SLFA account and active Finance Project Manager access.';
  end if;
  return new;
end;
$function$;

revoke all on function private.validate_finance_project_manager() from public, anon, authenticated;


-- Further restrict medical clearance mutations: assessments are not hard-deletable
-- through the application API, because clinical notes are linked by ON DELETE CASCADE.
drop policy if exists nt_medical_manage on public.nt_medical_clearances;
create policy nt_medical_insert on public.nt_medical_clearances for insert to authenticated
with check (public.is_slfa_medical_officer() and reviewed_by=(select auth.uid()));
create policy nt_medical_update on public.nt_medical_clearances for update to authenticated
using (public.is_slfa_medical_officer())
with check (public.is_slfa_medical_officer() and reviewed_by=(select auth.uid()));
revoke delete on public.nt_medical_clearances from public, anon, authenticated;

-- Protect the actual supporting-document references during approval/posting as well
-- as the financial values and identifiers.
create or replace function private.enforce_finance_record_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user uuid := auth.uid();
  v_finance_admin boolean := public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN']);
  v_accountant boolean := public.has_slfa_module_access('FINANCE',array['ACCOUNTANT']);
  v_procurement boolean := public.has_slfa_module_access('FINANCE',array['PROCUREMENT_OFFICER']);
  v_approver boolean := public.has_slfa_module_access('FINANCE',array['FINANCE_ADMIN','EXECUTIVE_APPROVER']);
  v_debits numeric(16,2);
  v_credits numeric(16,2);
  v_lines integer;
begin
  if tg_table_name='finance_budgets' then
    if old.budget_status='SUBMITTED' and new.budget_status in ('APPROVED','REJECTED') then
      if old.created_by is not distinct from v_user or not v_approver then
        raise exception 'A budget must be decided by an authorised person other than its preparer.';
      end if;
      if new.approved_by is distinct from v_user or new.approved_at is null then
        raise exception 'The budget decision must record the current approver and decision time.';
      end if;
      if row(new.fiscal_year,new.department,new.funding_source,new.currency,new.total_amount,new.notes,new.supporting_document_path,new.created_by,new.created_at)
         is distinct from
         row(old.fiscal_year,old.department,old.funding_source,old.currency,old.total_amount,old.notes,old.supporting_document_path,old.created_by,old.created_at) then
        raise exception 'Budget details and supporting documents cannot be changed during approval. Return or reject it for correction.';
      end if;
    elsif old.budget_status in ('DRAFT','REJECTED')
      and old.created_by=v_user and (v_finance_admin or v_accountant) then
      if new.budget_status not in ('DRAFT','SUBMITTED','REJECTED') then
        raise exception 'A preparer can only edit, submit or resubmit a draft budget.';
      end if;
      new.approved_by := null;
      new.approved_at := null;
    else
      raise exception 'This budget state cannot be changed by this account.';
    end if;

  elsif tg_table_name='finance_procurement_requests' then
    if old.request_status='SUBMITTED' and new.request_status in ('APPROVED','REJECTED') then
      if old.requested_by is not distinct from v_user or not v_approver then
        raise exception 'A procurement request must be decided by an authorised person other than its requester.';
      end if;
      if new.approved_by is distinct from v_user or new.approved_at is null then
        raise exception 'The procurement decision must record the current approver and decision time.';
      end if;
      if row(new.request_reference,new.department,new.request_title,new.justification,new.estimated_amount,new.currency,new.priority,new.supporting_document_path,new.requested_by,new.supplier_id,new.created_at)
         is distinct from
         row(old.request_reference,old.department,old.request_title,old.justification,old.estimated_amount,old.currency,old.priority,old.supporting_document_path,old.requested_by,old.supplier_id,old.created_at) then
        raise exception 'Procurement details and supporting documents cannot be changed during approval. Return the request for correction.';
      end if;
    elsif old.request_status in ('DRAFT','REJECTED')
      and old.requested_by=v_user and (v_finance_admin or v_procurement) then
      if new.request_status not in ('DRAFT','SUBMITTED','REJECTED') then
        raise exception 'A requester can only edit, submit or resubmit a draft procurement request.';
      end if;
      new.approved_by := null;
      new.approved_at := null;
    else
      raise exception 'This procurement request state cannot be changed by this account.';
    end if;

  elsif tg_table_name='finance_journal_entries' then
    if old.entry_status='SUBMITTED' and new.entry_status='POSTED' then
      if old.created_by is not distinct from v_user or not v_approver then
        raise exception 'A journal must be posted by an authorised person other than its preparer.';
      end if;
      if new.approved_by is distinct from v_user or new.approved_at is null or new.posted_at is null then
        raise exception 'Journal posting must record the current approver and posting timestamps.';
      end if;
      if row(new.entry_reference,new.entry_date,new.description,new.currency,new.attachment_path,new.created_by,new.created_at)
         is distinct from
         row(old.entry_reference,old.entry_date,old.description,old.currency,old.attachment_path,old.created_by,old.created_at) then
        raise exception 'Journal details and supporting documents cannot be changed during posting.';
      end if;
      select coalesce(sum(l.debit_amount),0),coalesce(sum(l.credit_amount),0),count(*)
        into v_debits,v_credits,v_lines
      from public.finance_journal_lines l
      where l.entry_id=old.id;
      if v_lines<2 or v_debits<=0 or v_credits<=0 or v_debits<>v_credits then
        raise exception 'Journal is not balanced. At least two lines and equal non-zero debit and credit totals are required.';
      end if;
    elsif old.entry_status in ('DRAFT','REJECTED')
      and old.created_by=v_user and (v_finance_admin or v_accountant) then
      if new.entry_status not in ('DRAFT','SUBMITTED','REJECTED') then
        raise exception 'A preparer can only edit or submit a draft journal.';
      end if;
      new.approved_by := null;
      new.approved_at := null;
      new.posted_at := null;
    else
      raise exception 'This journal state cannot be changed by this account.';
    end if;

  elsif tg_table_name='finance_projects' then
    if new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at then
      raise exception 'Project creator and creation time are immutable.';
    end if;
    if not v_finance_admin then
      raise exception 'Only the Finance Administrator can change the project register.';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$function$;

revoke all on function private.enforce_finance_record_integrity() from public, anon, authenticated;

-- Super Admin access to operational clearance outcomes does not grant clinical-note access.
-- Clinical access requires a dedicated non-administrator Medical Officer account.
create or replace function public.is_slfa_medical_officer()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $function$
  select coalesce(
    public.app_role() is not null
    and public.app_role() not in ('DEVELOPER','SUPER_ADMIN')
    and exists (
      select 1
      from public.slfa_module_access a
      where a.user_id=(select auth.uid())
        and a.application_key='NATIONAL_TEAMS'
        and a.role_key='NT_MEDICAL_OFFICER'
        and a.access_status='ACTIVE'
    ),
    false
  );
$function$;
revoke all on function public.is_slfa_medical_officer() from public, anon;
grant execute on function public.is_slfa_medical_officer() to authenticated;

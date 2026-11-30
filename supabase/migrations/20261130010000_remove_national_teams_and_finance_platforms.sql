-- National Teams Operations and Finance & Development Project Management are
-- separate, independently procured SLFA systems (see README). They were
-- previously bundled into this database by 20261129010500 and 20261129060000.
-- This migration un-bundles them: it drops every NT/Finance-specific table,
-- function, trigger, storage policy and storage bucket those migrations
-- created, leaving the League App's own schema untouched.
--
-- Historical migration files are never rewritten or deleted in this repo, so
-- this is a new forward migration rather than an edit of the originals.
--
-- Explicitly NOT touched: the user_profiles_status_check constraint from
-- 20261129020000_allow_pending_user_profiles.sql. That change supports the
-- League App's own general staff-invitation flow and is unrelated to the
-- National Teams / Finance modules.

-- Triggers on auth.users (module-only staff invitation lifecycle).
drop trigger if exists zz_assign_slfa_module_invitation on auth.users;
drop trigger if exists zz_activate_slfa_module_invitation on auth.users;

-- Storage policies on the confidential-document buckets.
drop policy if exists nt_confidential_files_read on storage.objects;
drop policy if exists nt_confidential_files_insert on storage.objects;
drop policy if exists nt_confidential_files_update on storage.objects;
drop policy if exists nt_confidential_files_delete on storage.objects;
drop policy if exists finance_private_files_read on storage.objects;
drop policy if exists finance_private_files_insert on storage.objects;
drop policy if exists finance_private_files_update on storage.objects;
drop policy if exists finance_private_files_delete on storage.objects;

-- The two buckets themselves (nt-confidential-documents, finance-private-documents)
-- are intentionally left in place: Postgres blocks direct deletes against
-- storage.objects/storage.buckets ("Use the Storage API instead"), and with
-- their access policies dropped above they are private and unreachable by
-- any client-side role. Remove them via the Supabase dashboard's Storage UI
-- (or the Storage API) if they should be deleted outright.

-- Tables (CASCADE drops their own policies/indexes/constraints).
drop table if exists public.nt_medical_clinical_notes cascade;
drop table if exists public.slfa_module_invitations cascade;
drop table if exists public.slfa_module_audit_log cascade;
drop table if exists public.finance_journal_lines cascade;
drop table if exists public.finance_journal_entries cascade;
drop table if exists public.finance_project_milestones cascade;
drop table if exists public.finance_projects cascade;
drop table if exists public.finance_procurement_approvals cascade;
drop table if exists public.finance_procurement_items cascade;
drop table if exists public.finance_procurement_requests cascade;
drop table if exists public.finance_suppliers cascade;
drop table if exists public.finance_budget_lines cascade;
drop table if exists public.finance_budgets cascade;
drop table if exists public.finance_accounts cascade;
drop table if exists public.nt_equipment_items cascade;
drop table if exists public.nt_medical_clearances cascade;
drop table if exists public.nt_travel_records cascade;
drop table if exists public.nt_callups cascade;
drop table if exists public.nt_events cascade;
drop table if exists public.nt_staff cascade;
drop table if exists public.nt_players cascade;
drop table if exists public.slfa_module_access cascade;
drop table if exists public.nt_teams cascade;

-- Functions (module-invitation lifecycle, module-access checks, audit
-- triggers, finance posting/validation). CASCADE removes any remaining
-- dependent triggers/policies.
drop function if exists public.activate_slfa_module_invitation() cascade;
drop function if exists public.assign_slfa_module_invitation() cascade;
drop function if exists public.is_slfa_medical_officer() cascade;
drop function if exists private.enforce_finance_record_integrity() cascade;
drop function if exists private.validate_finance_project_manager() cascade;
drop function if exists private.finance_procurement_approval_audit() cascade;
drop function if exists private.slfa_module_audit_trigger() cascade;
drop function if exists public.slfa_module_audit_trigger() cascade;
drop function if exists public.finance_post_journal_entry(uuid) cascade;
drop function if exists public.has_slfa_module_access(text, text[]) cascade;

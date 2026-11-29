# SLFA Institutional Systems — Implementation and Release Notes

## Current implementation status

The two institutional portals are now merged into `main`, published through GitHub Pages, and connected to the live Supabase project.

- National Teams Operations portal: [open portal](https://koromaalhajiabu.github.io/slfa_league_app/national-teams.html)
- Finance & Project Management portal: [open portal](https://koromaalhajiabu.github.io/slfa_league_app/finance-management.html)
- Super Admin workspace: [open workspace](https://koromaalhajiabu.github.io/slfa_league_app/super-admin.html)
- Portfolio: [view the three independent products](https://koromaalhajiabu.github.io/slfa_league_app/sales/)
- Source branch: `main`; production merge commit: `4351a5c0a62f42abcf841bba420de1753ca724a9`
- GitHub Pages deployment: successful, run `46230809917`.
- Applied Supabase migration versions: `20261129054953` (Pending profile repair), `20261129054959` (National Teams / Finance schema), and `20261129060102` (module-only staff invitations).

Post-deployment inspection confirms 9 National Teams tables, 11 Finance tables and 2 shared module/audit tables. RLS is enabled on all 22 tables. Both new Storage buckets are private. Database role simulations and financial approval checks passed inside transactions that were rolled back. Super Admin-only module invitations are now supported by a separate Auth Edge Function with JWT verification; the invited profile remains Pending and has `system_role = NONE` until email confirmation.

**Deployment is complete; operational production sign-off is not.** The project has one active Developer account and no appointed SLFA Super Admin or departmental users yet. Actual staff sign-in/browser testing, Storage API file transfers, off-site backup and restore testing, password-security plan requirements and SLFA acceptance remain outstanding. Do not enter real clinical or financial records until these controls are completed.
## Architecture

The two applications reuse the existing SLFA Supabase project and its authentication identities, but have separate frontends, application roles, database tables, navigation and access checks.

The existing public League App schema remains the source for competition, club and domestic player records. New National Teams player records can link to an existing domestic player through \`domestic_player_id\` and to a club through \`current_club_id\`. Foreign-based or otherwise unregistered players can still be recorded in the National Teams registry.

The new tables use distinct prefixes and restrictive Row Level Security (RLS). New tables receive explicit authenticated grants and no anonymous table access. The private document buckets are:

- \`nt-confidential-documents\`
- \`finance-private-documents\`

This is **application-level separation and database RLS inside one Supabase project**, not physical infrastructure isolation. If the SLFA requires a separately controlled database, billing account, or stronger operational isolation for finance, that should be implemented as a separate Supabase project after a cost and data-governance decision.

## National Teams Operations

The application modules are:

1. National team register (senior men, senior women, age groups and other selections).
2. Player registry, with links to existing domestic registration records.
3. Technical and support staff.
4. Camps, tournaments, friendlies and international events.
5. Player call-ups and response status.
6. Travel, itinerary and visa tracking.
7. Medical clearance status and restricted supporting documents.
8. Equipment inventory.
9. Super Admin-controlled application access.

Application roles:

- \`NT_SYSTEM_ADMIN\`
- \`NT_TEAM_MANAGER\`
- \`NT_COACH\`
- \`NT_MEDICAL_OFFICER\`
- \`NT_LOGISTICS_OFFICER\`
- \`NT_EQUIPMENT_OFFICER\`

Operational medical-clearance outcomes are visible to the National Teams Administrator and the Medical Officer. Clinical notes, restrictions and medical documents are held in a separate `nt_medical_clinical_notes` table and the `medical` folder of private Storage. Access to those clinical records and documents requires an explicit, active `NT_MEDICAL_OFFICER` assignment on a non-Developer, non-Super-Admin staff account. A Super Admin can oversee operational clearance status but does not automatically receive clinical-note access. Clearance records cannot be hard-deleted through the application API. Medical-note changes are audited.

Travel details and private travel documents are limited to the National Teams Administrator and Logistics Officer. The Logistics Officer receives only the travel-related access granted by the current National Teams policies; a future least-privilege review should further evaluate whether any player-directory fields beyond the minimum travel identity are needed. Existing domestic player identifiers are not copied into public-facing views by this application.

This is an operations and clearance register, not a clinical electronic medical record or a substitute for a licensed medical-record system. Do not enter detailed clinical histories beyond the minimum operational notes authorised by SLFA medical policy.

## Finance & Project Management

The application modules are:

1. Chart of accounts.
2. Departmental budgets and budget lines.
3. Supplier register and contract document references.
4. Procurement requests and item specifications.
5. Development projects and milestones.
6. Double-entry journal preparation, supporting vouchers and posting.
7. Finance audit trail.
8. Super Admin-controlled finance access.

Application roles:

- \`FINANCE_ADMIN\`
- \`ACCOUNTANT\`
- \`PROCUREMENT_OFFICER\`
- \`PROJECT_MANAGER\`
- \`INTERNAL_AUDITOR\`
- \`EXECUTIVE_APPROVER\`

The database design separates preparer and approver permissions for submitted budgets, procurement requests and accounting journals. Approvers cannot change the business values or supporting-document references as part of an approval decision. A journal must contain at least two lines, have non-zero and equal debit and credit totals, and be posted by an authorised user other than its preparer. Direct journal-post updates are protected by a database trigger that repeats the balance and separation-of-duties checks.

Finance Project Managers can read only projects assigned to their own account and their associated milestone records. They cannot read organisation-wide budgets or budget lines, create or modify the project register, or access general finance/procurement documents. Project evidence uses project-specific storage paths and Storage policies verify the project assignment.

This first implementation is a finance and project-control foundation. It is not yet a complete statutory accounting package: bank reconciliation, tax/VAT reporting, payroll, fixed-asset depreciation, multi-currency revaluation, chart-of-account approval rules, payment gateway/bank integrations, and formal audit export requirements need SLFA finance review before being represented as supported capabilities.

## Audit and access control

- Existing Supabase Auth identities are reused.
- The existing \`user_profiles\` table remains the master identity/SLFA staff directory.
- Module-specific roles are held in \`slfa_module_access\`, one role per user per application.
- The SLFA Super Admin assigns application roles. Developer accounts are explicitly excluded from module role assignment.
- The Developer frontend mode displays only labelled fictional preview rows. It must not read or write operational, medical or financial application records.
- All new application tables use RLS.
- Application audit events are written to \`slfa_module_audit_log\`; trigger functions are placed in the existing private schema and are not callable as public client RPCs.
- The two new Storage buckets are private and use folder-based role policies; project evidence paths include a project UUID and are checked against the assigned Project Manager.
- The finance journal posting function uses invoker rights and relies on table RLS plus a record-integrity trigger for the separate-approver and balanced-journal boundary.
- Clinical note storage is separated from operational clearance status and restricted to a dedicated Medical Officer role; application administrators do not receive clinical-note access by default.

RLS and Storage policies are defence in depth. They still require role-by-role tests using separate authenticated test accounts before production use.

Finance Admins can assign a project manager by using the account UUID shown in the Finance access register. The database rejects a project assignment unless that UUID belongs to an active SLFA account with an active `PROJECT_MANAGER` Finance role.

## Current verification and release blockers

The initial read-only database inspection found:

- Supabase project status: active and healthy.
- PostgreSQL: version 17.
- Database size at audit: approximately 44 MB.
- 95 existing public tables; all had RLS enabled at the time of inspection.
- The existing project was on the Free plan.
- The only registered profile at that point was a Developer account. There were no active SLFA Super Admin, finance, or national-team users available for end-to-end role testing.
- Existing competition tables already cover electronic team sheets, referee submissions, Match Commissioner reports, officials, clubs and domestic players. These systems are not duplicated by the two new applications.

## Security review — 29 November 2026

A read-only review of the live Supabase project confirmed that the National Teams / Finance migration has not been applied: the new application tables, policies and private buckets were absent from the live database when inspected. The changes described here are migration-source controls only and have not been proven by database execution or authenticated role tests.

The live project's current Security Advisor reported 11 anonymous-executable and 66 authenticated-executable `SECURITY DEFINER` function warnings across the existing project. The current database contained 165 `SECURITY DEFINER` functions in the public schema at the time of inspection. These are project-wide legacy findings; they have not been attributed to the new apps and were not bulk-modified because the existing League App depends on many public RPCs. Each function requires its own caller, purpose and authorization review. The Performance Advisor also reported 88 unindexed foreign-key findings, and the Health Advisor returned no findings in that review.

The migration-source hardening adds explicit non-public execution boundaries and pinned empty search paths for its privileged trigger functions. The new clinical-notes design restricts clinical access to an explicitly assigned Medical Officer, including Storage access. Finance approval triggers protect immutable business fields and journal balance checks. These are static code-review findings, not proof of live security.

Before production deployment:

1. Validate the complete migration against an isolated development database. Do not use production as the first migration test.
2. Run Supabase Security and Performance Advisors after migration and inspect each new policy, trigger and function.
3. Add separate test users for Super Admin, every National Teams role and every Finance role. Verify allowed and denied reads, inserts, updates, deletes and Storage downloads. Confirm a Super Admin and National Teams Administrator can read clearance status but cannot read clinical notes or access medical documents; only a dedicated Medical Officer account can access clinical notes and medical Storage.
4. Verify that a Finance Project Manager can read only assigned projects/milestones, cannot read budgets or budget lines, cannot change project headers, and cannot open documents for another project.
5. Test each budget, procurement and journal workflow with a preparer and a different approver. Attempt to alter amounts, references, attachments and journal lines during approval/posting and confirm the database rejects those attempts.
6. Test that the Developer account sees fictional preview data only and cannot obtain a module role or read real records.
7. Configure the required backup plan, separately back up Storage objects, and complete a documented isolated restore drill.
8. Confirm Data API schema exposure and explicit grants for the new tables.
9. Confirm SLFA approval workflows, financial approval thresholds, currency rules, document retention, privacy notices, medical-data handling, and records ownership.
10. Obtain SLFA acceptance of the user manuals, training, support and incident-response arrangements.
11. Merge the reviewed branch to `main` and verify GitHub Pages publication only after the database migration and production checks are complete.

The Supabase organisation was on the Free plan at the time of the audit. Automatic daily database backups are not provided on that plan, and database backups do not include Storage objects. An isolated restore drill had not been documented. Therefore, real confidential financial, travel or medical records should not be entered into production until backup and recovery controls are established.

## Published application and source links

- [National Teams portal](https://koromaalhajiabu.github.io/slfa_league_app/national-teams.html)
- [Finance portal](https://koromaalhajiabu.github.io/slfa_league_app/finance-management.html)
- [Super Admin workspace](https://koromaalhajiabu.github.io/slfa_league_app/super-admin.html)
- [Product portfolio](https://koromaalhajiabu.github.io/slfa_league_app/sales/)
- [National Teams source on main](https://github.com/koromaalhajiabu/slfa_league_app/blob/main/national-teams.html)
- [Finance source on main](https://github.com/koromaalhajiabu/slfa_league_app/blob/main/finance-management.html)
- [Applied module migration source](https://github.com/koromaalhajiabu/slfa_league_app/blob/main/supabase/migrations/20261129010500_slfa_national_teams_finance_platforms.sql)
- [Pending-profile repair source](https://github.com/koromaalhajiabu/slfa_league_app/blob/main/supabase/migrations/20261129020000_allow_pending_user_profiles.sql)
- [Module-only invitation Edge Function source](https://github.com/koromaalhajiabu/slfa_league_app/blob/main/supabase/functions/send-module-staff-invitation/index.ts)
- [Module-only invitation migration source](https://github.com/koromaalhajiabu/slfa_league_app/blob/main/supabase/migrations/20261129060000_slfa_module_staff_invitations.sql)

The two login portals are online. The Developer must first appoint the SLFA Super Admin; that Super Admin can then invite National Teams and Finance staff directly into module-only roles without granting an unrelated League role. Real browser login, file transfer, backup/restore and SLFA acceptance gates remain. Do not enter real confidential records until they pass.
## Additional validation completed — 29 November 2026

- The complete National Teams / Finance SQL migration completed inside a transaction on the live Supabase project and was rolled back. The test observed all expected RLS-protected tables and private Storage buckets during the transaction and confirmed they were absent after rollback.
- A second rollback-only test created synthetic user profiles and application-role assignments, then exercised RLS visibility for Developer, Super Admin, National Teams Team Manager, Medical Officer, National Teams System Admin, Finance Project Manager, Finance Admin and Accountant.
- The role checks confirmed that clinical notes and medical files are restricted to the dedicated Medical Officer; Finance Project Managers see only their assigned projects and project evidence; and the Developer role receives no access to the new modules.
- Approval checks confirmed separate-preparer approval, blocked changes to submitted budget values, valid balanced-journal posting and rejection of an unbalanced journal.
- A separate additive migration fixes a live auth onboarding inconsistency: the signup trigger creates Pending profiles while the existing status constraint rejected Pending. The profile constraint fix was tested in rollback-only account-provisioning simulation.

These earlier SQL checks used synthetic user identities and SET LOCAL ROLE/JWT claim simulation; they are not real browser sign-in tests. Both the institutional schema and the module-only invitation migration have since been applied to production. The post-install role and file-folder checks also passed in rollback-only transactions. Actual SLFA Super Admin and departmental accounts, authenticated browser workflows, private Storage uploads/downloads, an off-site backup and restore drill, and the required password-security setting remain release gates.

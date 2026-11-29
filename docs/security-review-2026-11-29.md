# SLFA Institutional Applications — Security Review

**Review date:** 29 November 2026  
**Repository:** `koromaalhajiabu/slfa_league_app`  
**Review branch:** `feature/slfa-national-teams-finance`  
**Scope:** National Teams Operations and Finance & Development application code, migration-source policies, approval workflows and private document handling.

## Executive result

The development-branch review identified and hardened several design gaps in the draft institutional migration:

- Finance Project Managers are restricted to specifically assigned projects and their milestones. They no longer receive organisation-wide budget/budget-line access or project-register write access.
- Project documents use a project UUID in the Storage path and Storage policies verify that project assignment before allowing Project Manager access.
- Budget, procurement and journal approval paths require a different approver from the preparer.
- Database triggers prevent approval actions from changing submitted business values or attachment references.
- Journal posting checks for at least two lines and equal, non-zero debit and credit totals, including attempts made through a direct row update.
- Medical clearance outcome is separated from clinical notes and supporting medical files. Clinical notes and the `medical` Storage folder require an explicit active Medical Officer assignment on a non-Developer, non-Super-Admin account.
- Medical clearance records cannot be deleted through the application API. Clinical-note changes are written to the application audit trail.
- New privileged trigger functions pin an empty `search_path` and revoke direct client execution.

These changes are committed to the development branch only. The migration has not been applied to the live Supabase project.

## Live Supabase inspection

A read-only SQL inspection was used to verify whether the new application migration had already been deployed. At the time of review:

- Project status was `ACTIVE_HEALTHY`, PostgreSQL 17, region `eu-west-1`.
- The new National Teams / Finance tables were absent.
- The two new private Storage buckets were absent.
- The new module-specific RLS policies were absent.
- The project was on the Free plan.
- Only one user profile was registered, the Developer account. There were no SLFA role accounts available for end-to-end permission tests.

Accordingly, the live database was not modified. No production migration, test data insertion, account creation or paid staging branch was performed.

## Legacy project-wide advisor findings

The current live Supabase Security Advisor reported:

| Finding | Count | Interpretation |
|---|---:|---|
| Anonymous-executable `SECURITY DEFINER` functions | 11 | Review each function intended public caller and authorization checks |
| Authenticated-executable `SECURITY DEFINER` functions | 66 | Review each function intended role boundary and authorization checks |
| `SECURITY DEFINER` functions in the public schema | 165 | Inventory count from a read-only catalog query; not all are necessarily client-callable |

These findings are project-wide and pre-date deployment of the new institutional migration. They are not evidence that every flagged function is exploitable. They were not bulk-revoked or rewritten because the existing League App uses many public RPCs and a blanket change could break live functionality. Each function needs an individual caller, purpose, privilege and authorization review.

The Performance Advisor reported 88 unindexed foreign-key findings. These are performance findings, not direct proof of a security vulnerability. The Health Advisor returned no findings in the reviewed snapshot.

## National Teams controls

| Area | Draft control |
|---|---|
| Application access | Active role-specific module assignment, with Developer excluded |
| Teams, events, staff and call-ups | Role-based read/write policies |
| Travel and visa documents | Restricted to National Teams Administrator and Logistics Officer |
| Clearance outcome | Available to National Teams Administrator and Medical Officer |
| Clinical notes | Separate table, only active Medical Officer account |
| Medical documents | Private bucket, medical folder only accessible to active Medical Officer account |
| Clinical audit | Trigger-written audit entry; Medical Officer may inspect clinical-note audit rows |
| Hard deletion | Clearance delete privilege revoked; clinical notes have no client delete grant |

A Super Admin may inspect operational clearance status through the normal administrative access rule but is deliberately excluded from clinical-note and medical-document access unless the Association changes the model through a reviewed, explicit clinical governance design. For this draft, a separate non-Super-Admin Medical Officer account is required.

## Finance controls

| Area | Draft control |
|---|---|
| Budgets and budget lines | Finance roles only; Project Managers are excluded |
| Procurement | Requester can maintain draft/rejected records; a different approver decides submitted requests |
| Project register | Finance Admin manages project headers and assignments |
| Project Manager | Can read only assigned project and milestones; can update assigned milestones |
| Project evidence | Path includes project UUID; RLS verifies project assignment |
| Finance documents | Private bucket and role-specific folders |
| Journal preparation | Finance Admin / Accountant prepares draft and submits |
| Journal posting | Different Finance Admin / Executive Approver; balanced double-entry lines required |
| Approval integrity | Trigger blocks edits to business fields or supporting-file references as part of approval/posting |
| Audit | Trigger-written records; direct client writes to audit records are closed |

The application remains a financial-control foundation. It is not yet certified as a statutory accounting, tax, payroll, bank-reconciliation or payment-execution system. The SLFA finance team and advisers must approve its accounting basis, chart of accounts, approval thresholds and reporting requirements before production use.

## Remaining verification blockers

The following tests are still outstanding because the current project has no isolated staging database and no separate SLFA role accounts:

1. Apply the migration to an isolated PostgreSQL/Supabase test database and validate all DDL and trigger creation.
2. Create distinct test users for every National Teams and Finance role, plus a Super Admin and Developer.
3. Execute positive and negative RLS tests for every table and Storage folder.
4. Attempt cross-project document access as a Project Manager.
5. Attempt clinical-note and medical-document access as Developer, Team Manager, National Teams Administrator and Super Admin; all must be denied.
6. Attempt approval spoofing, field mutation during approval, journal imbalance and self-approval; all must be rejected by the database.
7. Verify account suspension and module-access revocation immediately remove access.
8. Configure database and Storage backups and complete an isolated restore drill.
9. Obtain SLFA privacy, clinical-data, finance-control, procurement and records-retention approval.

## Source links

- [Institutional database migration](../supabase/migrations/20261129010500_slfa_national_teams_finance_platforms.sql)
- [National Teams application](../national-teams.html)
- [Finance & Project Management application](../finance-management.html)
- [Institutional implementation and release notes](slfa-institutional-systems.md)

## Release decision

**Not production approved.** The development branch contains stronger migration-source controls, but authenticated role tests, isolated database execution, private Storage tests, backup restoration and SLFA acceptance are mandatory before live use.

Prepared by **Koroma Leone Tech**.

**Scope caveat:** The current `NT_MEDICAL_OFFICER` role is application-wide. Every active account with that role can access the clinical notes for all national-team events. If the SLFA requires a medical officer to be limited to particular squads or events, team/event-scoped assignments and corresponding RLS/Storage checks must be added before production deployment.

## Transaction-based validation addendum — 29 November 2026

The proposed institutional migration was executed inside an explicit transaction against the live project and rolled back. During that dry run, PostgreSQL created the expected 9 National Teams tables, 11 Finance tables and 2 shared module/audit tables, all with RLS enabled, plus both private Storage buckets. Post-rollback checks confirmed that the new tables and buckets were absent. This validates SQL execution and dependency compatibility; it does not apply the migration to production.

Synthetic authenticated roles were provisioned only inside a second rolled-back transaction. With role claims set per test session, the checks confirmed: Developer has no new-module access; National Teams Team Manager cannot read clearance/clinical information; Medical Officer can access restricted clinical notes and medical files; National Teams System Admin sees clearance status but not clinical notes or medical files; and a Finance Project Manager sees only their assigned project, milestones and evidence, not budgets or budget lines. Finance Admin and Accountant can read the budget-line records when such records exist.

Approval tests confirmed that a different authorised Finance Admin can approve a submitted budget and post a balanced journal, a submitted budget's values cannot be altered during approval, and an unbalanced journal is rejected and remains unposted. Self-approval/self-posting attempts were denied by RLS and the posting function. The portal feedback was also updated to treat a zero-row RLS update as a denied change rather than a success.

### Additional production defect found

The existing auth-user creation trigger creates a Pending profile, but the live user_profiles_status_check constraint permitted only Active and Suspended. This prevented ordinary new staff account provisioning. An additive migration, supabase/migrations/20261129020000_allow_pending_user_profiles.sql, now allows the intended transitional Pending state. It was tested in the same rollback-only account-provisioning simulation. It has **not yet been applied** to the production database.

### Evidence boundary

All synthetic users, assignments, sample records and Storage objects used above were inserted inside transactions and rolled back. The live project still has its existing single Developer account; no SLFA operational accounts were created. These database-level role simulations do not replace real Supabase Auth sign-in, browser workflow, actual private-file download, backup/restore or SLFA acceptance tests. The migration remains unapplied until those release controls are arranged.

## Current production deployment update — 29 November 2026

This section supersedes earlier review statements that described the migration and portals as development-only. The release was merged into `main` and GitHub Pages deployment run `46230809917` completed successfully.

The two Supabase migrations are now applied to the live project:

- `20261129054953_allow_pending_user_profiles`
- `20261129054959_slfa_national_teams_finance_platforms`

Post-deployment catalog checks confirmed 22 new tables (9 National Teams, 11 Finance, 2 shared), RLS enabled on all 22, and two private Storage buckets: `nt-confidential-documents` and `finance-private-documents`. Both new buckets currently contain zero objects. The live Auth user count remains one: the Developer account. No test identities, sample records or test files were left in production.

A rollback-only test was executed after migration installation. Synthetic authenticated users were provisioned and impersonated within a transaction. Results confirmed:
- Developer receives no access to the new module records.
- Super Admin can see operational team and clearance status but not clinical notes or medical-folder files.
- Team Manager cannot see medical or travel documents.
- Medical Officer can see clinical notes and medical files, but not travel documents.
- National Teams System Admin can see operational clearance and travel files, but not clinical notes or medical-folder files.
- Each Finance Project Manager sees only their own assigned project, milestones and project evidence; neither can read organisation-wide budgets.
- Finance Admin and Accountant can read the intended budget and budget-line records.
- All synthetic users and inserted records were rolled back; a subsequent check confirmed zero test accounts remain.

The financial integrity tests were performed against the same migration source in a rollback-only transaction before deployment. They verified separate-preparer approval, rejection of submitted budget amount tampering, successful posting of a balanced journal, and rejection of an unbalanced journal. These tests simulate signed-in roles at the database claim/RLS layer; they are not actual browser sign-in or live file-transfer tests.

### Remaining release gates

1. Appoint the first SLFA Super Admin through the existing Developer invitation flow. The live project currently has no SLFA Super Admin or departmental accounts.
2. Perform real Auth sign-in and browser workflow tests using the appointed Super Admin and separately invited departmental staff.
3. Test actual Storage API uploads, downloads, updates and deletes using real accounts; SQL policy simulation is not an end-to-end binary file transfer.
4. Establish a private off-site database export and separately copy every Storage bucket. Complete a restore drill against an isolated local or recovery environment. The current Supabase Free plan has no automatic daily database backups.
5. Supabase Security Advisor still reports 11 anonymous-executable and 66 authenticated-executable legacy SECURITY DEFINER functions, plus one leaked-password-protection warning. The function findings are project-wide and require function-by-function review; they were not bulk-revoked because League App workflows depend on existing RPCs.
6. Leaked-password protection is documented by Supabase as available on Pro and above. The current project is Free. No upgrade or charge has been made; the protection therefore remains unavailable unless the plan changes.
7. The Medical Officer role is currently organisation-wide across National Teams events. Obtain SLFA medical/privacy approval or implement team/event-scoped medical assignments before clinical material is entered.
8. Obtain written SLFA privacy, medical, finance, procurement, retention and user-acceptance sign-off. The Finance application is not a certified statutory accounting, tax, payroll or payment-execution system.

The current status is **deployed and database-integrated, but not yet approved for real confidential operations**.

## Module-only staff onboarding deployed — 29 November 2026

A further additive migration has been applied: `20261129060102_slfa_module_staff_invitations`. The `slfa_module_invitations` table has RLS enabled, is readable only by an active Super Admin, and is not client-writable. The authenticated service is deployed as Edge Function `send-module-staff-invitation`, version 1, with JWT verification enabled.

Both National Teams and Finance access panels now offer a Super Admin-only invitation form and invitation-history view. The function validates an active Super Admin caller, enforces independent application role allowlists, prevents reuse of a pending League invitation, and sends a Supabase Auth invitation. The Auth insert trigger creates a profile with `system_role = NONE`, status `Pending`, and only the selected module role. The email-confirmation trigger activates the profile and records acceptance. No real invitation has been sent yet because the project has no appointed SLFA Super Admin; no test invitation records or users remain in production.


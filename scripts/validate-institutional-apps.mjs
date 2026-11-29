import fs from 'node:fs';
import vm from 'node:vm';

const htmlFiles = ['national-teams.html', 'finance-management.html'];
let parsedScripts = 0;

for (const file of htmlFiles) {
  const html = fs.readFileSync(file, 'utf8');
  if (!html.includes('noindex,nofollow,noarchive')) {
    throw new Error(file + ': missing private-workspace robots directive');
  }
  if (!html.includes('sb_publishable_') && !html.includes('SLFA_CONFIG')) {
    throw new Error(file + ': expected Supabase public configuration binding is missing');
  }
  if (/service_role|sb_secret_/i.test(html)) {
    throw new Error(file + ': a server-side Supabase secret appears in browser source');
  }

  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
  let index = 0;
  for (const match of scripts) {
    const source = match[1].trim();
    if (!source) continue;
    index += 1;
    new vm.Script(source, { filename: file + ' inline-script-' + index });
    parsedScripts += 1;
  }
  if (!scripts.length) throw new Error(file + ': no script tags found');
}

const migrationPath = 'supabase/migrations/20261129010500_slfa_national_teams_finance_platforms.sql';
const sql = fs.readFileSync(migrationPath, 'utf8');
const requiredTables = [
  'nt_teams','nt_players','nt_staff','nt_events','nt_callups','nt_travel_records',
  'nt_medical_clearances','nt_equipment_items','slfa_module_access',
  'finance_accounts','finance_budgets','finance_budget_lines','finance_suppliers',
  'finance_procurement_requests','finance_procurement_items','finance_procurement_approvals',
  'finance_projects','finance_project_milestones','finance_journal_entries','finance_journal_lines',
  'slfa_module_audit_log'
];
for (const table of requiredTables) {
  if (!sql.includes('public.' + table)) throw new Error('Migration missing expected table: ' + table);
  if (!new RegExp('alter\\s+table\\s+public\\.' + table + '\\s+enable\\s+row\\s+level\\s+security','i').test(sql)) {
    throw new Error('RLS enable statement missing for: ' + table);
  }
}
for (const bucket of ['nt-confidential-documents','finance-private-documents']) {
  if (!sql.includes("'" + bucket + "','" + bucket + "',false")) {
    throw new Error('Expected private Storage bucket declaration not found: ' + bucket);
  }
}
if (!/security\s+invoker/i.test(sql)) throw new Error('Expected invoker-rights function declaration missing');
if (!/v_debits\s*<>\s*v_credits/i.test(sql)) throw new Error('Balanced journal posting check missing');
if (!/revoke\s+all\s+on[\s\S]*?from\s+anon/i.test(sql)) throw new Error('Expected anonymous access revocation statements missing');

console.log('Validated ' + htmlFiles.length + ' application pages and parsed ' + parsedScripts + ' inline JavaScript blocks.');
console.log('Validated presence of ' + requiredTables.length + ' RLS-protected table definitions and private Storage declarations.');
console.log('Note: this is a static source check, not a live Supabase migration or RLS integration test.');

const onboardingMigration = fs.readFileSync(
  'supabase/migrations/20261129020000_allow_pending_user_profiles.sql',
  'utf8'
);
if (!/drop constraint if exists user_profiles_status_check/i.test(onboardingMigration) ||
    !/check\s*\(status in \('Pending','Active','Suspended'\)\)/i.test(onboardingMigration)) {
  throw new Error('Pending invited staff profile status repair is missing or incomplete.');
}
console.log('Validated the auth onboarding status constraint repair.');

const invitationMigrationPath = 'supabase/migrations/20261129060000_slfa_module_staff_invitations.sql';
const invitationMigration = fs.readFileSync(invitationMigrationPath, 'utf8');
for (const required of [
  'public.slfa_module_invitations',
  'public.assign_slfa_module_invitation()',
  'public.activate_slfa_module_invitation()',
  'zz_assign_slfa_module_invitation',
  'zz_activate_slfa_module_invitation'
]) {
  if (!invitationMigration.includes(required)) {
    throw new Error('Module-only onboarding migration is missing: ' + required);
  }
}

const invitationFunctionPath = 'supabase/functions/send-module-staff-invitation/index.ts';
const invitationFunction = fs.readFileSync(invitationFunctionPath, 'utf8');
if (!/Only an active SLFA Super Admin can invite module-only staff/.test(invitationFunction) ||
    !/inviteUserByEmail/.test(invitationFunction) ||
    !/auth\.resend\(\s*\{\s*type:\s*"signup"/.test(invitationFunction)) {
  throw new Error('Module invitation edge function is missing the Super Admin and Auth invitation controls.');
}

for (const file of htmlFiles) {
  const html = fs.readFileSync(file, 'utf8');
  if (!/db\.functions\.invoke\('send-module-staff-invitation'/.test(html)) {
    throw new Error(file + ': Super Admin module-only invitation control is missing.');
  }
}

console.log('Validated module-only invitation schema, Auth triggers, Edge Function guard and both portal invitation controls.');

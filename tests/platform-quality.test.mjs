import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const PRIVATE_HTML_EXPECTED = ["/developer.html","/super-admin.html","/referee.html","/team-official.html","/match-data-operator.html","/media.html","/disciplinary.html","/league-admin.html","/audit-trail.html","/my-data.html","/reset-password.html"];

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['.git', 'node_modules'].includes(entry.name)) continue;
    const absolute = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(absolute, out);
    else out.push(absolute);
  }
  return out;
}

function localPath(reference, fromFile) {
  const value = String(reference || '').trim();
  if (!value || value.startsWith('#') || /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(value)) return null;
  if (/^(?:data:|blob:|javascript:|mailto:|tel:)/i.test(value)) return null;

  let pathname = value.split(/[?#]/, 1)[0];
  if (!pathname) return null;
  try { pathname = decodeURIComponent(pathname); } catch { /* keep original path */ }

  const absolute = pathname.startsWith('/')
    ? path.resolve(ROOT, pathname.replace(/^\/+/, ''))
    : path.resolve(path.dirname(fromFile), pathname);

  const relative = path.relative(ROOT, absolute);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`Local reference escapes repository: ${reference} in ${path.relative(ROOT, fromFile)}`);
  }
  return absolute;
}

function attributes(tag) {
  const out = {};
  for (const match of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    out[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? '';
  }
  return out;
}

function assertLocalFile(reference, sourceFile) {
  const target = localPath(reference, sourceFile);
  if (!target) return;
  const resolved = fs.existsSync(target)
    ? target
    : (reference.endsWith('/') && fs.existsSync(path.join(target, 'index.html')) ? path.join(target, 'index.html') : null);
  assert.ok(resolved, `Missing local dependency "${reference}" referenced by ${path.relative(ROOT, sourceFile)}`);
}

const files = walk(ROOT);
const htmlFiles = files.filter(file => file.endsWith('.html'));
const jsFiles = files.filter(file => file.endsWith('.js'));

test('required public and staff portals exist', () => {
  const required = [
    'index.html',
    'developer.html',
    'super-admin.html',
    'referee.html',
    'team-official.html',
    'match-data-operator.html',
    'media.html',
    'disciplinary.html',
    'league-admin.html'
  ];
  for (const file of required) assert.ok(fs.existsSync(path.join(ROOT, file)), `Missing portal: ${file}`);
});

test('critical competition-governance modules exist and load in the Super Admin workspace', () => {
  const page = fs.readFileSync(path.join(ROOT, 'super-admin.html'), 'utf8');
  const requiredModules = [
    'division-management.js',
    'competition-operations.js',
    'match-ops-notifications.js',
    'platform-broadcast.js',
    'super-admin-referee-match-records.js',
    'super-admin-team-sheets.js',
    'national-integrity.js'
  ];
  for (const module of requiredModules) {
    assert.ok(fs.existsSync(path.join(ROOT, module)), `Missing governance module: ${module}`);
    assert.ok(page.includes(module), `Super Admin workspace does not load ${module}`);
  }
});

test('all local HTML script, stylesheet, icon and media references resolve', () => {
  const missing = [];
  for (const file of htmlFiles) {
    const html = fs.readFileSync(file, 'utf8');
    const tags = [
      ...html.matchAll(/<(?:script|img|source|iframe|audio|video)\b[^>]*>/gi),
      ...html.matchAll(/<link\b[^>]*>/gi)
    ];
    for (const match of tags) {
      const attrs = attributes(match[0]);
      const tag = match[0].slice(1).split(/[\s>]/, 1)[0].toLowerCase();
      let reference = attrs.src;
      if (tag === 'link') {
        const rel = (attrs.rel || '').toLowerCase();
        if (!/(?:stylesheet|icon|manifest|preload|modulepreload)/.test(rel)) continue;
        reference = attrs.href;
      }
      if (!reference) continue;
      try { assertLocalFile(reference, file); }
      catch (error) { missing.push(error.message); }
    }

    for (const match of html.matchAll(/<a\b[^>]*>/gi)) {
      const href = attributes(match[0]).href;
      if (href && /\.(?:html|pdf)(?:[?#]|$)/i.test(href)) {
        try { assertLocalFile(href, file); }
        catch (error) { missing.push(error.message); }
      }
    }
  }
  assert.deepEqual(missing, [], missing.join('\n'));
});

test('public shell installation does not block on staff-only modules', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const shell = sw.match(/const\s+SHELL\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(shell, 'Could not locate the service-worker SHELL asset list');
  const cached = new Set([...shell[1].matchAll(/['"]([^'"]+)['"]/g)].map(m => m[1].split(/[?#]/, 1)[0].replace(/^\.\//, '')));
  for (const file of ['index.html', 'public.js', 'match-centre.js', 'home-dashboard.js', 'i18n.js', 'voter-key.js']) {
    assert.ok(cached.has(file), `Public app shell must precache ${file}`);
  }
  for (const file of ['admin.js', 'competition-operations.js', 'match-ops-notifications.js', 'platform-broadcast.js', 'super-admin-referee-match-records.js', 'super-admin-team-sheets.js', 'national-integrity.js', 'division-management.js', 'official-accreditation.js']) {
    assert.ok(!cached.has(file), `Staff-only module ${file} must not delay public shell installation`);
  }
  const assetStart = sw.indexOf('// Public app assets are installed into the versioned shell cache.');
  const pushStart = sw.indexOf("self.addEventListener('push'");
  assert.ok(assetStart >= 0 && pushStart > assetStart);
  assert.match(sw.slice(assetStart, pushStart), /cache\.put\(req, copy\)/,
    'Non-shell staff assets must be cached automatically on first request');
});

test('browser JavaScript files pass Node syntax parsing', () => {
  const failures = [];
  for (const file of jsFiles) {
    const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    if (result.status !== 0) failures.push(`${path.relative(ROOT, file)}\n${result.stderr || result.stdout}`);
  }
  assert.deepEqual(failures, [], failures.join('\n'));
});

test('public browser configuration does not contain server-side Supabase secrets', () => {
  const configPath = path.join(ROOT, 'config.js');
  const config = fs.readFileSync(configPath, 'utf8');
  assert.doesNotMatch(config, /sb_secret_[A-Za-z0-9_-]{16,}/i, 'A Supabase secret key appears in config.js');
  assert.doesNotMatch(config, /postgres(?:ql)?:\/\/[^\s'"\x60]+/i, 'A database connection string appears in config.js');
  assert.doesNotMatch(config, /SUPABASE_SERVICE_ROLE_KEY\s*[:=]\s*['"][^'"]+['"]/i, 'A service-role key assignment appears in config.js');
});


test('fan-data access uses a cryptographically random versioned browser token', () => {
  const tokenPath = path.join(ROOT, 'voter-key.js');
  const tokenSource = fs.readFileSync(tokenPath, 'utf8');
  assert.match(tokenSource, /cryptoApi\.getRandomValues/);
  assert.match(tokenSource, /new Uint8Array\(32\)/);
  assert.match(tokenSource, /v2_/);
  assert.doesNotMatch(tokenSource, /Math\.random|randomUUID/);

  for (const page of ['help.html', 'my-data.html']) {
    const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
    assert.match(html, /voter-key\.js\?v=\d+/, page + ' must load the shared secure token helper');
    assert.ok(html.includes('slfaGetVoterKey'), page + ' must use the shared secure token helper');
  }

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes('voter-key.js?v=1'), 'Service worker must precache the token helper');
  assert.match(sw, /const CACHE = 'slfa-app-v\d+'/, 'Service worker cache version must be advanced');
});

test('public past-season statistics are limited to published events', () => {
  const migration = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261127110133_published_only_season_player_statistics.sql'),
    'utf8'
  );
  const filters = migration.match(/e\.published_at\s+IS\s+NOT\s+NULL/gi) || [];
  assert.equal(filters.length, 2, 'Both goal and assist aggregations must filter unpublished events');
});

test('structured navigation assets load across every staff workspace', () => {
  const publicPage = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(publicPage, /workspace-shell\.css\?v=\d+/, 'Public League Centre must load the structured layout stylesheet');

  const staffPages = [
    'developer.html',
    'super-admin.html',
    'referee.html',
    'team-official.html',
    'match-data-operator.html',
    'media.html',
    'disciplinary.html',
    'league-admin.html'
  ];
  for (const pageName of staffPages) {
    const page = fs.readFileSync(path.join(ROOT, pageName), 'utf8');
    assert.match(page, /workspace-shell\.css\?v=\d+/, pageName + ' must load the shared workspace stylesheet');
    assert.match(page, /workspace-shell\.js\?v=\d+/, pageName + ' must load role-aware section navigation');
  }

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /workspace-shell\.css\?v=\d+/, 'Service worker must cache the workspace stylesheet');
  assert.match(sw, /workspace-shell\.js\?v=\d+/, 'Service worker must cache the workspace navigation script');
  assert.match(sw, /const CACHE = 'slfa-app-v\d+'/, 'Service worker cache must be versioned for the interface refresh');
});


test('official standings have one canonical public destination', () => {
  const leaguePages = fs.readFileSync(path.join(ROOT, 'league-pages.js'), 'utf8');
  const index = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

  assert.doesNotMatch(leaguePages, /LEAGUE TABLE|tableHtml|slfaLpTableSeason/,
    'Competition profiles must not render a second standings table or season selector');
  assert.match(leaguePages, /id="slfaLpViewTable"/,
    'Competition profiles must provide a shortcut to the official Table panel');
  assert.match(leaguePages, /tableTab\.click\(\)/,
    'The shortcut must open the canonical Table tab');
  assert.match(index, /data-tab="table"/,
    'The public navigation must retain the dedicated Table tab');
  assert.match(index, /id="tableBody"/,
    'The dedicated Table panel must retain its single standings table body');
  assert.match(leaguePages, /Home pts.*Away pts.*Last 5/,
    'Competition profiles should retain the unique home/away and recent-form insights');
});

test('official table shortcut is translated in all supported app languages', () => {
  const dictionary = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
  assert.match(dictionary, /View official table/);
  assert.match(dictionary, /Voir le classement officiel/);
  assert.match(dictionary, /Luk di ɔfisyal tebul/);
  assert.match(dictionary, /عرض الجدول الرسمي/);
});


test('Krio translations load across public and all staff portals', () => {
  const pages = [
    'index.html', 'developer.html', 'super-admin.html', 'referee.html',
    'team-official.html', 'match-data-operator.html', 'media.html',
    'disciplinary.html', 'league-admin.html', 'help.html', 'privacy.html',
    'my-data.html', 'reset-password.html'
  ];
  for (const pageName of pages) {
    const page = fs.readFileSync(path.join(ROOT, pageName), 'utf8');
    assert.match(page, /i18n\.js\?v=\d+/, pageName + ' must load a versioned shared language dictionary');
  }

  const leagueAdmin = fs.readFileSync(path.join(ROOT, 'league-admin.html'), 'utf8');
  assert.ok(leagueAdmin.includes('super-admin.html'), 'Legacy League Administrator bookmarks must redirect to the single authority workspace.');
  assert.ok(/i18n\.js\?v=\d+/.test(leagueAdmin), 'Legacy redirect page must retain the shared language dictionary.');
  assert.doesNotMatch(leagueAdmin, /league-admin\.js/, 'Legacy page must not render a second League Administrator application.');

  const dictionary = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
  for (const phrase of [
    'National Football Intelligence & Integrity Centre',
    'Division Leagues & Promotion / Relegation',
    'No referee match records have been submitted yet.',
    'Pitch condition',
    'Your assigned matches are ready. Choose the fixture and submit clear photographs.',
    'Signed in as',
    'Create fixture',
    'View official table'
  ]) {
    assert.ok(dictionary.includes(phrase), 'Missing Krio dictionary key: ' + phrase);
  }
  assert.ok(dictionary.includes('Load more matches'));
  assert.ok(dictionary.includes('matches shown'));
  assert.match(dictionary, /National Football Intelligence & Integrity Centre[\s\S]*?Nashɔnəl Futbɔl Infomeshɔn/);
  assert.match(dictionary, /No referee match records have been submitted yet\.[\s\S]*?Nɔ gɛt referee mach rikɔd/);

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /i18n\.js\?v=\d+/, 'Service worker must precache the expanded language dictionary');
  assert.match(sw, /const CACHE = 'slfa-app-v\d+'/, 'Service worker cache must be versioned for the Krio update');
});


test('supporter-first home screen avoids repeated standings and keeps Clubs and Players in section navigation', () => {
  const home = fs.readFileSync(path.join(ROOT, 'home-dashboard.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'home-dashboard.css'), 'utf8');
  const index = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(home.indexOf('id="slfaSupporterDashboard"') < home.indexOf('aria-label="Featured match"'),
    'Followed clubs and players should remain easy to reach on the Matches screen');
  assert.match(index, /data-tab="teams"/);
  assert.match(index, /data-tab="players"/);
  assert.doesNotMatch(home, /data-home-tab="teams"|data-home-tab="players"/);
  assert.doesNotMatch(home, /slfaQuickStandings|loadQuickStandings|renderQuickStandings/);
  assert.doesNotMatch(home, /db\.from\('league_standings'\)|db\.rpc\('season_table'/);
  assert.doesNotMatch(css, /\.slfa-home-quick-table/);
  assert.doesNotMatch(home, /data-slfa-open-table|View full official table/);
});

test('public navigation has five unique primary destinations and keeps News only in More', () => {
  const index = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const primaryStart = index.indexOf('<div class="tabs-primary"');
  const primaryEnd = index.indexOf('</div>', primaryStart);
  const moreStart = index.indexOf('<div class="tabs-more-menu"');
  const moreEnd = index.indexOf('</div>', moreStart);
  const primary = primaryStart >= 0 && primaryEnd > primaryStart ? index.slice(primaryStart, primaryEnd) : '';
  const more = moreStart >= 0 && moreEnd > moreStart ? index.slice(moreStart, moreEnd) : '';
  const primaryTabs = primary.match(/data-tab="/g) || [];
  assert.equal(primaryTabs.length, 5, 'Keep exactly five primary destinations');
  for (const key of ['overview','matches','table','teams','players']) assert.match(primary, new RegExp('data-tab="' + key + '"'));
  assert.doesNotMatch(primary, /data-tab="news"/);
  assert.match(more, /data-tab="news"/);
  assert.equal(index.split('data-tab="news"').length - 1, 1, 'News must have only one navigation entry');
  assert.match(index, /class="slfa-competition-toolbar"/);
  assert.match(index, /id="leagueSwitch"/);
  assert.match(index, /id="seasonPick"/);
});

test('public navigation groups secondary destinations and separates Overview from detailed Matches', () => {
  const index = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const publicJs = fs.readFileSync(path.join(ROOT, 'public.js'), 'utf8');
  assert.match(index, /class="tabs-primary"/);
  assert.match(index, /class="tabs-more-menu"/);
  for (const key of ['overview','matches','table','teams','players','news','videos','publications']) {
    assert.match(index, new RegExp('data-tab="' + key + '"'));
  }
  assert.match(index, /data-view="overview"/);
  assert.match(index, /data-view="matches" class="view card" id="matchList" hidden/);
  assert.match(publicJs, /var activePublicTab = 'overview'/);
  assert.match(index, /data-slfa-public-tab="overview"/);
});

test('Super Admin has one authoritative fixture details and status editor', () => {
  const admin = fs.readFileSync(path.join(ROOT, 'admin.js'), 'utf8');
  assert.match(admin, /id="matchInformationHeading">Fixture details &amp; status/);
  assert.doesNotMatch(admin, /id="msMatch"|id="msSave"|loadStatusOptions/);
});

test('staff workspaces avoid duplicate Developer navigation and duplicate return links', () => {
  const shell = fs.readFileSync(path.join(ROOT, 'workspace-shell.js'), 'utf8');
  assert.match(shell, /var isDeveloper = role === 'DEVELOPER'/);
  assert.match(shell, /document\.querySelector\('\.portal-head \.back'\)/);
});

test('Super Admin and League Administrator are one role, route and authority', () => {
  const portal = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
  const publicHome = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const superAdminPage = fs.readFileSync(path.join(ROOT, 'super-admin.html'), 'utf8');
  const privateRefereeInbox = fs.readFileSync(path.join(ROOT, 'super-admin-referee-match-records.js'), 'utf8');
  const shell = fs.readFileSync(path.join(ROOT, 'workspace-shell.js'), 'utf8');
  const admin = fs.readFileSync(path.join(ROOT, 'admin.js'), 'utf8');
  const legacy = fs.readFileSync(path.join(ROOT, 'league-admin.html'), 'utf8');
  const operations = fs.readFileSync(path.join(ROOT, 'competition-operations.js'), 'utf8');
  const publications = fs.readFileSync(path.join(ROOT, 'publications-admin.js'), 'utf8');
  const playerImport = fs.readFileSync(path.join(ROOT, 'player-import.js'), 'utf8');
  const nationalIntegrity = fs.readFileSync(path.join(ROOT, 'national-integrity.js'), 'utf8');
  const audit = fs.readFileSync(path.join(ROOT, 'audit-trail.js'), 'utf8');
  const auditPage = fs.readFileSync(path.join(ROOT, 'audit-trail.html'), 'utf8');
  const mediaPage = fs.readFileSync(path.join(ROOT, 'media.html'), 'utf8');
  assert.match(portal, /LEAGUE_ADMIN:'super-admin\.html'/);
  assert.match(publicHome, /LEAGUE_ADMIN: 'super-admin\.html'/);
  assert.ok(publicHome.includes("role === 'SUPER_ADMIN' ? 'Super Admin / League Administrator'"), 'Public account menu must use the combined authority label.');
  assert.ok(privateRefereeInbox.includes("roleLabel.indexOf('SUPER ADMIN') >= 0") && privateRefereeInbox.includes("roleLabel.indexOf('LEAGUE ADMIN') >= 0"), 'Private referee records must remain visible to the combined authority label.');
  assert.doesNotMatch(superAdminPage, /league-admin-super\.js/, 'The combined authority portal must not load obsolete competition-based League Administrator assignments.');
  assert.ok(portal.includes("==='LEAGUE_ADMIN'?'SUPER_ADMIN'"));
  assert.match(portal, /Super Admin \/ League Administrator/);
  assert.match(shell, /rawRole === 'LEAGUE_ADMIN' \? 'SUPER_ADMIN' : rawRole/);
  assert.match(shell, /SUPER_ADMIN: 'Super Admin \/ League Administrator'/);
  assert.doesNotMatch(shell, /LEAGUE_ADMIN:\s*\[/, 'Legacy League Administrator must not have a separate task-priority model.');
  assert.doesNotMatch(admin, /<option value="LEAGUE_ADMIN">League Administrator<\/option>/, 'The staff invitation form must not offer a second league-authority role.');
  assert.match(admin, /Super Admin \/ League Administrator Command Centre/);
  assert.match(legacy, /location\.replace\('super-admin\.html'\)/);
  assert.doesNotMatch(legacy, /league-admin\.js/, 'Legacy route must not run a second administrator application.');
  assert.match(operations, /hasLeagueAuthority/);
  assert.match(publications, /if \(role === 'LEAGUE_ADMIN'\) role = 'SUPER_ADMIN'/, 'Legacy League Administrator must retain publication-review privileges.');
  assert.ok(playerImport.includes("String(p.system_role).toUpperCase() !== 'SUPER_ADMIN'") && playerImport.includes("String(p.system_role).toUpperCase() !== 'LEAGUE_ADMIN'"), 'Legacy League Administrator must retain player portrait upload privileges.');
  assert.match(nationalIntegrity, /'SUPER_ADMIN','LEAGUE_ADMIN'/, 'Legacy League Administrator must retain national integrity privileges.');
  assert.match(audit, /'DEVELOPER','SUPER_ADMIN','LEAGUE_ADMIN'/, 'Legacy League Administrator must retain the same audit access as the Super Admin.');
  assert.ok(superAdminPage.includes('publications-admin.js?v=53') && superAdminPage.includes('player-import.js?v=6') && superAdminPage.includes('national-integrity.js?v=3'));
  assert.ok(mediaPage.includes('publications-admin.js?v=53'));
  assert.ok(auditPage.includes('audit-trail.js?v=4'));
});

test('staff workspaces render role-prioritised task dashboards without duplicating destinations', () => {
  const shell = fs.readFileSync(path.join(ROOT, 'workspace-shell.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'workspace-shell.css'), 'utf8');
  for (const role of ['DEVELOPER','SUPER_ADMIN','REFEREE','TEAM_OFFICIAL','MATCH_DATA_OPERATOR','MEDIA_OFFICER','DISCIPLINARY_OFFICER']) {
    assert.match(shell, new RegExp(role + ': \\['));
  }
  assert.match(shell, /mainDetails\.open = true/);
  for (const token of ['function roleTitle()', 'function roleTaskOrder(items)', 'function taskDescription(label)', 'slfa-workspace-task-card', 'slfa-workspace-task-card__badge', 'labels.workIntro']) {
    assert.ok(shell.includes(token), 'Missing task dashboard behaviour: ' + token);
  }
  assert.match(css, /\.slfa-workspace-task-card/);
  assert.match(css, /\.slfa-workspace-task-card__description/);
  assert.match(css, /@media\(max-width:680px\)/);
  assert.match(shell, /item\.id \+ '\\|' \+ item\.label/);
});

test('operational priorities use one alert panel and the existing recipient/admin alert records', () => {
  const priorities = fs.readFileSync(path.join(ROOT, 'match-ops-notifications.js'), 'utf8');
  const migrations = fs.readFileSync(path.join(ROOT, 'supabase/migrations/2026-11-26-matchday-command-compliance-notifications.sql'), 'utf8');
  assert.match(priorities, /ROOT_ID = 'slfaWorkPriorities'/);
  assert.match(priorities, /Today’s priorities/);
  assert.match(priorities, /list_match_ops_notifications_admin/);
  assert.match(priorities, /eq\('recipient_user_id',uid\)/);
  assert.match(priorities, /Overdue \/ urgent/);
  assert.match(priorities, /Due soon/);
  assert.match(priorities, /Needs review/);
  assert.doesNotMatch(priorities, /ADMIN_ROOT_ID|slfaMatchOpsAdminNotifications|slfaMatchOpsNotifications/,
    'Do not render two separate personal and administrator alert panels.');
  for (const kind of ['TEAM_SHEET_DUE','TEAM_SHEET_RETURNED','REFEREE_REPORT_OVERDUE','REFEREE_REPORT_RETURNED','COMMISSIONER_REPORT_OVERDUE','TEAM_SHEET_REVIEW','REFEREE_REPORT_REVIEW','RESULT_DISCREPANCY']) {
    assert.ok(migrations.includes(kind), 'Missing existing scheduled operational alert: ' + kind);
  }
});

test('staff navigation is searchable, grouped and includes Developer accordion tools', () => {
  const shell = fs.readFileSync(path.join(ROOT, 'workspace-shell.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'workspace-shell.css'), 'utf8');
  assert.match(shell, /details\.dev-accordion/);
  assert.match(shell, /Search this workspace/);
  assert.match(shell, /IntersectionObserver/);
  assert.match(shell, /aria-current', 'location'/);
  assert.match(shell, /function filterItems\(\)/);
  assert.match(shell, /nav\._slfaSectionObserver = observer/);
  assert.match(shell, /labels\[record\.item\.category\]/);
  assert.match(shell, /function itemSearchText\(item, categoryLabel\)/);
  assert.match(shell, /terms\.every\(function \(term\)/);
  assert.match(shell, /query\.split\(\/\\s\+\/\)/);
  assert.match(shell, /schedule scheduling fixture fixtures game games/);
  assert.match(shell, /event\.ctrlKey \|\| event\.metaKey/);
  assert.match(shell, /key === '\/'/);
  assert.match(shell, /resultCount\.textContent/);
  assert.match(shell, /other\.node\.open = false/);
  assert.match(shell, /event\.key === 'Escape'/);
  assert.match(css, /\.slfa-workspace-nav__search-input/);
  assert.match(css, /\.slfa-workspace-nav__group/);
  assert.match(css, /@media\(max-width:680px\)/);
  assert.match(css, /prefers-reduced-motion/);
});

test('Match Centre includes a swipeable seven-day date strip', () => {
  const matches = fs.readFileSync(path.join(ROOT, 'match-centre.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'match-centre.css'), 'utf8');
  assert.match(matches, /dateStripItems/);
  assert.match(matches, /data-mc-day/);
  assert.match(matches, /dateScope\.filter/);
  assert.match(matches, /chosenDate=b\.getAttribute\('data-mc-day'\)/);
  assert.match(matches, /id="mcDate"/, 'Keep the precise date picker as an alternative');
  assert.match(css, /\.slfa-mc-date-strip/);
  assert.match(css, /overflow-x:auto/);
});

test('new supporter and match browsing controls are translated in all supported languages', () => {
  const dictionary = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
  for (const phrase of [
    'No clubs followed yet. Save a club with the star in Teams.', 'No players followed yet. Save players from the Players directory.', 'Upcoming fixtures involving your followed clubs will appear here.' , 'Browse by date', 'All dates', 'Your followed teams',
    'Followed clubs & players', 'Quick table preview', 'View full official table',
    'See your saved clubs, followed players and upcoming club fixtures.', 'Load followed clubs and players', 'Followed clubs and players'
  ]) assert.ok(dictionary.includes(phrase), 'Missing translation key: ' + phrase);
  assert.match(dictionary, /Object\.assign\(DICT\.kri,[\s\S]*?Browse by date/);
  assert.match(dictionary, /Object\.assign\(DICT\.fr,[\s\S]*?Browse by date/);
  assert.match(dictionary, /Object\.assign\(DICT\.ar,[\s\S]*?Browse by date/);
  assert.ok(dictionary.includes('Luk yu klob dɛn we yu sev, pleya dɛn we yu de fala, ɛn mach dɛn we yu klob dɛn get we de kam.'));
  assert.ok(dictionary.includes('Lod klob ɛn pleya dɛn we yu de fala'));
});


test('Krio language preference supports dynamic text and efficient translation', () => {
  const dictionary = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
  assert.ok(dictionary.includes("if (v === 'krio') v = 'kri'"));
  assert.ok(dictionary.includes('var exactLookup = Object.create(null)'));
  assert.ok(dictionary.includes('var phraseKeys = []'));
  assert.ok(dictionary.includes('phrasePattern = phraseKeys.length'));
  assert.ok(dictionary.includes('var translatedTextWrites = new WeakMap()'));
  assert.ok(dictionary.includes("record.type === 'characterData'"));
  assert.ok(dictionary.includes('characterData: true'));
  assert.ok(dictionary.includes('translatedTextWrites.get(record.target)'));
});

test('public data loads on demand instead of fetching hidden tabs at startup', () => {
  const app = fs.readFileSync(path.join(ROOT, 'public.js'), 'utf8');
  assert.match(app, /function loadPublicTab\(name, force\)/);
  assert.match(app, /else if \(name === 'players'\) loadPlayers\(\)/);
  assert.match(app, /else if \(name === 'news'\) loadNews\(\)/);
  assert.match(app, /else if \(name === 'videos'\) loadVideos\(\)/);
  assert.match(app, /if \(activePublicTab === 'matches'\) loadLive\(\)/);
  assert.doesNotMatch(app, /loadMatches\(\);loadLive\(\);loadMatchDay\(\);loadTable\(\);loadTeams\(\);loadPlayers\(\);loadNews\(\);loadVideos\(\)/);
  assert.match(app, /setInterval\(function\(\)\{if\(document\.visibilityState !== 'hidden'\)refreshAll\(\);\}, 300000\)/);
});

test('Leagues panel data is fetched only when the panel is opened', () => {
  const pages = fs.readFileSync(path.join(ROOT, 'league-pages.js'), 'utf8');
  assert.match(pages, /function refreshIfVisible\(\)/);
  assert.doesNotMatch(pages, /\.then\(function\(\) \{ loading = false; \}\);\n  load\(\);/,
    'League Pages must not issue its multi-query load on initial home screen startup');
});

test('public views reuse the Match Centre public snapshot for shared data', () => {
  const app = fs.readFileSync(path.join(ROOT, 'public.js'), 'utf8');
  const matchCentre = fs.readFileSync(path.join(ROOT, 'match-centre.js'), 'utf8');
  assert.ok(app.includes('var shared = window.slfaPublicData;'), 'Live and match-day panels should use shared public data');
  assert.ok(app.includes('renderMatchDayRows(shared.matches)'), 'Match-day board should avoid a duplicate fixture query');
  assert.ok(app.includes('Array.isArray(window.slfaPublicData.seasons)'), 'Season selector should reuse shared season data');
  assert.ok(matchCentre.includes('liveEvents: liveEvents.slice()'), 'Match Centre should publish already-loaded live events');
  assert.ok(matchCentre.includes('logo_url,competition_type,gender_category'), 'Shared league data should include the public league metadata');
});

test('player directory defers squad queries until the Players tab is opened', () => {
  const directory = fs.readFileSync(path.join(ROOT, 'player-directory.js'), 'utf8');
  assert.match(directory, /playersTab\.addEventListener\('click',[\s\S]*?load\(\)/);
  assert.match(directory, /directoryLoaded = false, directoryLoading = false/);
  assert.doesNotMatch(directory, /try \{ currentLeague = localStorage\.getItem\('slfa_league'\)[\s\S]*?\n\s*load\(\);/);
});

test('service worker caches app assets cache-first and refreshes anonymous public data stale-while-revalidate', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const dataStart = sw.indexOf('if (isPublicDataRequest(req))');
  const assetStart = sw.indexOf('// Public app assets are installed into the versioned shell cache.');
  const pushStart = sw.indexOf("self.addEventListener('push'");
  assert.ok(dataStart >= 0 && assetStart > dataStart && pushStart > assetStart);
  const dataHandler = sw.slice(dataStart, assetStart);
  const assetHandler = sw.slice(assetStart, pushStart);
  assert.match(dataHandler, /caches\.open\(DATA_CACHE\)/);
  assert.match(dataHandler, /var networkPromise = fetch\(req\)/, 'Public data must use a network request before cache fallback');
  assert.match(dataHandler, /cache\.match\(req\)[\s\S]*?if \(hit\) return hit[\s\S]*?return networkPromise/, 'Cached public data may be shown while network refresh runs');
  assert.match(dataHandler, /cache\.match\(req\)[\s\S]*?if \(hit\) return hit/);
  assert.match(dataHandler, /networkPromise = fetch\(req\)/,
    'Anonymous public data must refresh from the network in the background.');
  assert.match(dataHandler, /e\.waitUntil\(networkPromise/);
  assert.match(dataHandler, /return networkPromise\.catch/,
    'A cache miss must still fall back to the network response.');
  assert.match(sw, /jwtRole\(auth\.replace[\s\S]*?!== 'anon'/,
    'Authenticated user data must not qualify for the public-data cache.');
  assert.match(assetHandler, /cache\.match\(req\)[\s\S]*?if \(hit\) return hit[\s\S]*?return fetch\(req\)/);
  assert.ok(assetHandler.includes("pathname.endsWith('/sw.js')"));
  assert.match(sw, /const CACHE = 'slfa-app-v\d+'/);
  const networkOnly = sw.match(/var NETWORK_ONLY_HTML = \[([\s\S]*?)\];/);
  assert.ok(networkOnly, 'Service worker must declare all private HTML routes as network-only');
  const privateHtmlPaths = [...networkOnly[1].matchAll(/['"]([^'"]+)['"]/g)].map(match => match[1]);
  for (const page of PRIVATE_HTML_EXPECTED) {
    assert.ok(privateHtmlPaths.includes(page), 'Private page must bypass shared-device HTML caching: ' + page);
  }
  assert.match(sw, /NETWORK_ONLY_HTML\.some\(function \(path\)/, 'Every declared private route must use the network-only handler');
});

test('Match Centre renders matches in small pages and loads commissioner verification on demand', () => {
  const matches = fs.readFileSync(path.join(ROOT, 'match-centre.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'match-centre.css'), 'utf8');
  assert.match(matches, /visibleCount = 24/);
  assert.match(matches, /visibleRows = list\.slice\(0, visibleCount\)/);
  assert.match(matches, /visibleRows\.map\(card\)/);
  assert.match(matches, /id="mcLoadMore"/);
  assert.match(matches, /visibleCount \+= 24/);
  assert.match(matches, /function requestCommissionerStatus\(rows\)/);
  assert.match(matches, /requestCommissionerStatus\(visibleRows\)/);
  assert.doesNotMatch(matches, /var finished=allMatches\.filter/);
  assert.match(css, /\.slfa-mc-more-wrap/);
});

test('staff workspace navigation batches DOM updates and ignores attribute-only changes', () => {
  const navigation = fs.readFileSync(path.join(ROOT, 'workspace-shell.js'), 'utf8');
  assert.match(navigation, /function scheduleNavigationBuild\(\)/);
  assert.match(navigation, /setTimeout\(buildNavigation, 90\)/);
  assert.match(navigation, /new MutationObserver\(scheduleNavigationBuild\)/);
  assert.match(navigation, /characterData: true/);
  assert.doesNotMatch(navigation, /attributes:\s*true/);
});

test('mobile workspace shell avoids sticky-header backdrop compositing', () => {
  const css = fs.readFileSync(path.join(ROOT, 'workspace-shell.css'), 'utf8');
  assert.match(css, /@media \(max-width: 680px\)/);
  assert.match(css, /backdrop-filter: none !important/);
});

test('public data changes refresh only the affected panel', () => {
  const app = fs.readFileSync(path.join(ROOT, 'public.js'), 'utf8');
  assert.match(app, /function scheduleRefresh\(tableName\)/);
  assert.match(app, /if \(changed\.application_control\) refreshAll\(\)/);
  assert.match(app, /if \(changed\.league_standings\)/);
  assert.match(app, /if \(changed\.media_posts\)/);
  assert.doesNotMatch(app, /refreshTimer = setTimeout\(refreshAll, 400\)/);
});

test('Leagues panel reuses shared league, club and season data', () => {
  const pages = fs.readFileSync(path.join(ROOT, 'league-pages.js'), 'utf8');
  const matchCentre = fs.readFileSync(path.join(ROOT, 'match-centre.js'), 'utf8');
  assert.match(pages, /var shared = window\.slfaPublicData/);
  assert.match(pages, /sharedLeagues = shared[\s\S]*?shared\.leagues/);
  assert.match(pages, /sharedClubs = shared[\s\S]*?shared\.clubs/);
  assert.match(pages, /sharedSeasons = shared[\s\S]*?shared\.seasons/);
  assert.match(pages, /sharedLeagues \? sharedResult\(sharedLeagues\)/);
  assert.match(pages, /sharedSeasons \? sharedResult\(sharedSeasons\)/);
  assert.match(matchCentre, /description,sort_order,season_id,start_date,end_date,venue,format_details/);
  assert.match(matchCentre, /stadium,city,founded_year,about/);
});

test('Media Centre tab has one loader and avoids duplicate media queries', () => {
  const app = fs.readFileSync(path.join(ROOT, 'public.js'), 'utf8');
  const media = fs.readFileSync(path.join(ROOT, 'premium-media.js'), 'utf8');
  assert.match(app, /if \(window\.slfaPremiumMediaLoad\) \{ window\.slfaPremiumMediaLoad\(\); return; \}/);
  assert.doesNotMatch(media, /nav\.addEventListener\('click'/);
  assert.match(media, /window\.slfaPremiumMediaLoad=load/);
});


test('database client table privileges are retained only when RLS has a matching permissive policy', () => {
  const migration = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261127165944_align_client_table_grants_with_rls_policies.sql'),
    'utf8'
  );
  assert.match(migration, /c\.relrowsecurity/);
  assert.match(migration, /p\.permissive = 'PERMISSIVE'/);
  assert.match(migration, /p\.cmd IN \('ALL', v_policy_command\)/);
  assert.match(migration, /ARRAY\[v_role\]::name\[\]/);
  assert.match(migration, /ARRAY\['public'::name\]/);
  assert.match(migration, /REVOKE %s ON TABLE public\.%I FROM %I/);
  assert.doesNotMatch(migration, /DELETE FROM public\.|DROP POLICY|ALTER TABLE .* DISABLE ROW LEVEL SECURITY/i);
});


test('electronic team sheets capture and publish named bench staff', () => {
  const teamOfficial = fs.readFileSync(path.join(ROOT, 'team-official.js'), 'utf8');
  const adminInbox = fs.readFileSync(path.join(ROOT, 'super-admin-team-sheets.js'), 'utf8');
  assert.match(teamOfficial, /tsoHeadCoach/);
  assert.match(teamOfficial, /tsoTeamManager/);
  assert.match(teamOfficial, /tsoAssistantCoach/);
  assert.match(teamOfficial, /tsoTeamDoctor/);
  assert.match(teamOfficial, /tsoPhysio/);
  assert.match(teamOfficial, /submit_match_team_sheet_with_staff/);
  assert.match(adminInbox, /head_coach_name/);
  assert.match(adminInbox, /physiotherapist_name/);
  assert.match(adminInbox, /Bench staff and team officials/);
});

test('official accreditation uses private evidence and administrator review history', () => {
  const accreditation = fs.readFileSync(path.join(ROOT, 'official-accreditation.js'), 'utf8');
  const refereePortal = fs.readFileSync(path.join(ROOT, 'referee.html'), 'utf8');
  const adminPortal = fs.readFileSync(path.join(ROOT, 'super-admin.html'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(accreditation, /slfa-official-documents/);
  assert.match(accreditation, /createSignedUrl/);
  assert.match(accreditation, /official_accreditation_reviews/);
  assert.match(accreditation, /getRandomValues/);
  assert.match(refereePortal, /official-accreditation\.js\?v=1/);
  assert.match(adminPortal, /official-accreditation\.js\?v=1/);
  const shell = sw.match(/const\s+SHELL\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(shell, 'The public cache shell must be defined');
  assert.doesNotMatch(shell[1], /official-accreditation\.js/, 'Private official evidence tooling must be loaded only in its staff portal');
});


test('Help, feedback, privacy and terms are fully covered by Krio translations', () => {
  const dictionary = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
  const help = fs.readFileSync(path.join(ROOT, 'help.html'), 'utf8');
  const privacy = fs.readFileSync(path.join(ROOT, 'privacy.html'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  for (const phrase of [
    '← Back to League Centre',
    'The public screens display information that has been published to the app.',
    'First enable Get alerts and allow notifications in your browser.',
    'The linked privacy and terms page currently identifies itself as a draft',
    'Please describe the issue in at least five characters.',
    'Submitting your report…',
    'Report received. It has been sent to the moderation queue for review.',
    'The SLFA League App is a demonstration developed by Koroma Leone Tech',
    'earlier demonstration versions accepted score predictions and poll votes.',
    'To operate the demonstration: to publish competition information',
    'Everyone can see published results, the league table',
    '. Problem reports are kept for',
    "Clear the app's site data to remove the saved code, name and language from your device.",
    '[SLFA to set the retention period]',
    '[SLFA to confirm how comments from under-18s are handled]'
  ]) assert.ok(dictionary.includes(phrase), 'Missing full-sentence Krio translation key: ' + phrase);
  assert.ok(help.includes('i18n.js?v=33'));
  assert.ok(privacy.includes('i18n.js?v=33'));
  assert.match(sw, /i18n\.js\?v=\d+/);
  assert.match(sw, /const CACHE = 'slfa-app-v\d+'/);
});


test('Match-Day Submission Inbox reconciles both club sheets and every assigned official live', () => {
  const operations = fs.readFileSync(path.join(ROOT, 'competition-operations.js'), 'utf8');
  const superAdmin = fs.readFileSync(path.join(ROOT, 'super-admin.html'), 'utf8');
  assert.match(operations, /function buildSubmissionInboxRows/);
  assert.match(operations, /category:'TEAM SHEET'/);
  assert.match(operations, /category:'REFEREE RECORD'/);
  assert.match(operations, /category:'COMMISSIONER REPORT'/);
  assert.match(operations, /slfa-matchday-command-centre-live/);
  assert.match(operations, /table:'match_team_sheets'/);
  assert.match(operations, /table:'referee_match_record_submissions'/);
  assert.match(operations, /table:'match_commissioner_reports'/);
  assert.match(operations, /coInboxRows/);
  assert.match(operations, /function exportSubmissionInbox/);
  assert.match(superAdmin, /competition-operations\.js\?v=6/);

  const teamSheetMigration = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/2026-11-26-team-official-team-sheet-and-ocr.sql'),
    'utf8'
  );
  assert.match(teamSheetMigration, /on conflict \(match_id,club_id\)/);
  assert.match(teamSheetMigration, /submit_match_team_sheet/);
});




test('Arabic translation covers privacy, public help, account data and staff operation panels', () => {
  const dictionary = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
  const requiredArabicKeys = [
    'Privacy notice and terms of use',
    'The SLFA League App is a demonstration developed by Koroma Leone Tech for review by the Sierra Leone Football Association (SLFA). It is not currently an officially adopted or operated SLFA service. Any future operating body, data controller and contact details must be confirmed by the Association before production deployment.',
    'Historical supporter entries:',
    'Why we store it',
    'Who can see it',
    'How long we keep it',
    'Terms of use',
    "Keep comments respectful. Do not post abuse, threats, hate, racism, spam, or anyone's personal details.",
    'Help & Feedback Centre',
    'My fan data',
    "This page provides access to match comments, problem reports and historic supporter entries previously submitted from this browser. Predictions and polls are no longer available in the current public app. Your browser keeps a small code to link them to you. Nobody else can see this page's contents unless they use this device. Clearing the app's site data removes the code, and the records then cannot be found again from this device.",
    'Match-Day Submission Inbox',
    'Electronic Team Sheet Inbox',
    'Referee Match Record Inbox',
    'Digital Publications Management',
    'Official document library',
    'Matchday Operations Command Centre',
    'National Football Intelligence & Integrity Centre',
    'League Administrator',
    'Technical Director · The SLFA League App',
    'Match Data Operator · The SLFA League App',
    'Authorised match data operator sign in',
    'Team Official · The SLFA League App',
    'Head Coach',
    'Team Manager',
    'Physiotherapist',
    'First half',
    'Second half',
    'No unread alerts',
    'Your session has expired. Sign in again.'
  ];
  for (const phrase of requiredArabicKeys) {
    assert.ok(dictionary.includes(phrase), 'Arabic dictionary is missing a required interface phrase: ' + phrase);
  }
  assert.ok(dictionary.includes("document.documentElement.setAttribute('dir', current === 'ar' ? 'rtl' : 'ltr')"),
    'The document direction must switch explicitly between RTL and LTR');
  assert.ok(dictionary.includes("el.tagName === 'INPUT' && /^(button|submit|reset)$/i.test"),
    'Only visible input button captions may have their value attribute translated');

  const pages = [
    'index.html','developer.html','super-admin.html','referee.html','team-official.html',
    'match-data-operator.html','media.html','disciplinary.html','league-admin.html',
    'help.html','privacy.html','my-data.html','reset-password.html'
  ];
  for (const pageName of pages) {
    const page = fs.readFileSync(path.join(ROOT, pageName), 'utf8');
    assert.ok(page.includes(pageName === 'index.html' ? 'i18n.js?v=34' : 'i18n.js?v=33'), pageName + ' must load the current shared language dictionary');
  }
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes('i18n.js?v=34'));
  assert.match(sw, /const CACHE = 'slfa-app-v\d+'/);
});

test('Arabic public match centre and dynamic operations wording is available in the shared dictionary', () => {
  const dictionary = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
  for (const phrase of [
    'No results for your clubs yet.',
    'Match reminders need push alerts. Use a browser that supports notifications.',
    'Your one-hour match reminder is set.',
    'Public match information',
    'No match events published.',
    'Digital Publications Management',
    'The review action failed.',
    'No electronic team sheets received yet.',
    'No referee match records have been submitted yet.',
    'Your assigned matches are ready. Choose the fixture and submit clear photographs.',
    'Match-Day Submission Inbox',
    'Matchday Operations Command Centre',
    'Super Admin only. Appoint Main and Assistant Referees, Match Commissioners and one Live Match Data Operator to each fixture. The Data Operator records live goals, cards and substitutions; the Main Referee alone controls the match clock and official result. Changes and cancellations are logged.',
    'Saving role and preparing the secure invitation…',
    'Account suspended.',
    'Final score confirmed and published.',
    'Rules saved. They apply to cards given from now on.',
    'Official document library',
    'Reconnect to the internet and refresh the library.',
    'Matchday photography, video highlights, player and coach interviews, and professional match reports.'
  ]) assert.ok(dictionary.includes(phrase), 'Missing Arabic interface phrase: ' + phrase);
});


test('French translation covers privacy, help, account data and all staff operation portals', () => {
  const dictionary = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
  const frenchExpansion = dictionary.indexOf('Expanded French coverage for legal pages');
  const lookupInitialization = dictionary.indexOf('var current = lang();');
  assert.ok(frenchExpansion >= 0 && frenchExpansion < lookupInitialization,
    'French dictionary additions must be loaded before the translation lookup is compiled');
  const requiredFrenchKeys = [
    'Privacy notice and terms of use',
    'The SLFA League App is a demonstration developed by Koroma Leone Tech for review by the Sierra Leone Football Association (SLFA). It is not currently an officially adopted or operated SLFA service. Any future operating body, data controller and contact details must be confirmed by the Association before production deployment.',
    'Historical supporter entries:',
    'How long we keep it',
    'My fan data',
    'This page provides access to match comments, problem reports and historic supporter entries previously submitted from this browser. Predictions and polls are no longer available in the current public app. Your browser keeps a small code to link them to you. Nobody else can see this page\'s contents unless they use this device. Clearing the app\'s site data removes the code, and the records then cannot be found again from this device.',
    'Help & Feedback Centre',
    'Frequently asked questions',
    'League Information Management',
    'Division Leagues & Promotion / Relegation',
    'League Administrator Access',
    'Matchday Operations Command Centre',
    'Match-Day Submission Inbox',
    'Electronic Team Sheet Review',
    'Match Commissioner Report Submission',
    'Referee Match Reporting',
    'Digital Publications Management',
    'Audit trail',
    'Saving role and preparing the secure invitation…',
    'Final score confirmed and published.',
    'No electronic team sheets received yet.',
    'No referee match records have been submitted yet.',
    'Your assigned matches are ready. Choose the fixture and submit clear photographs.',
    'French',
    'The result has been returned for review.',
    'The system does not change official results automatically.',
    'Loading cup ties…',
    'Match Data Operator · The SLFA League App',
    ', or ask the Developer to check your staff invitation.'
  ];
  for (const phrase of requiredFrenchKeys) {
    assert.ok(dictionary.includes(phrase), 'French dictionary is missing a required interface phrase: ' + phrase);
  }

  const pages = [
    'index.html','developer.html','super-admin.html','referee.html','team-official.html',
    'match-data-operator.html','media.html','disciplinary.html','league-admin.html',
    'help.html','privacy.html','my-data.html','reset-password.html'
  ];
  for (const pageName of pages) {
    const page = fs.readFileSync(path.join(ROOT, pageName), 'utf8');
    assert.ok(page.includes(pageName === 'index.html' ? 'i18n.js?v=34' : 'i18n.js?v=33'), pageName + ' must load the expanded French dictionary');
  }
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes('i18n.js?v=34'));
  assert.match(sw, /const CACHE = 'slfa-app-v\d+'/);
});

test('Pending invited staff profiles are permitted by the live profile status constraint repair', () => {
  const migration = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261129020000_allow_pending_user_profiles.sql'),
    'utf8'
  );
  assert.match(migration, /drop constraint if exists user_profiles_status_check/i);
  assert.match(migration, /check \(status in \('Pending','Active','Suspended'\)\)/i);
});


test('Public navigation defers analytics, avoids rebuilding Teams after favourites load, and parallelizes supporter reads', () => {
  const publicJs = fs.readFileSync(path.join(ROOT, 'public.js'), 'utf8');
  const dashboardJs = fs.readFileSync(path.join(ROOT, 'home-dashboard.js'), 'utf8');
  const index = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(publicJs, /requestIdleCallback\(flush/);
  assert.match(publicJs, /loadFavs\(\)\.then\(syncTeamFavouriteButtons\)/);
  assert.match(dashboardJs, /Promise\.all\(\[\s*requestFavouriteClubs\(\),[\s\S]*?user_favorite_players/);
  assert.ok(index.includes('public.js?v=111'));
  assert.ok(index.includes('home-dashboard.js?v=13'));
  assert.ok(sw.includes('./public.js?v=111'));
  assert.ok(sw.includes('./home-dashboard.js?v=13'));
});


test('encrypted backup workflow covers database and Storage exports, encryption, and optional off-site verification', () => {
  const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/supabase-encrypted-backup.yml'), 'utf8');
  const storageBackup = fs.readFileSync(path.join(ROOT, 'scripts/supabase-storage-backup.mjs'), 'utf8');
  const storageRestore = fs.readFileSync(path.join(ROOT, 'scripts/supabase-storage-restore.mjs'), 'utf8');
  assert.match(workflow, /schedule:[\s\S]*cron: "17 2 \* \* \*"/);
  assert.match(workflow, /SUPABASE_DB_URL/);
  assert.match(workflow, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(workflow, /BACKUP_ENCRYPTION_PASSPHRASE/);
  assert.match(workflow, /supabase db dump[\s\S]*--role-only/);
  assert.match(workflow, /scripts\/supabase-storage-backup\.mjs/);
  assert.match(workflow, /--symmetric --cipher-algo AES256/);
  assert.match(workflow, /--decrypt[\s\S]*cmp --silent/);
  assert.match(workflow, /BACKUP_S3_ENDPOINT_URL/);
  assert.match(workflow, /aws s3 cp[\s\S]*--endpoint-url/);
  assert.match(workflow, /head-object[\s\S]*ContentLength/);
  assert.match(workflow, /retention-days: 90/);
  assert.match(workflow, /No S3-compatible off-site destination is configured/);
  assert.match(storageBackup, /sha256/);
  assert.match(storageRestore, /checksum mismatch/);
});

test('Developer reliability panel links the backup workflow without claiming that recovery has passed', () => {
  const admin = fs.readFileSync(path.join(ROOT, 'admin.js'), 'utf8');
  assert.match(admin, /actions\/workflows\/supabase-encrypted-backup\.yml/);
  assert.match(admin, /latest workflow run succeeded and an encrypted artifact exists/);
  assert.match(admin, /Restore drill: not completed/);
});

test('Audit Trail front-end access matches the single Developer / League Authority allowlist', () => {
  const audit = fs.readFileSync(path.join(ROOT, 'audit-trail.js'), 'utf8');
  assert.match(audit, /\['DEVELOPER','SUPER_ADMIN','LEAGUE_ADMIN'\]\.indexOf\(role\)<0/);
  assert.doesNotMatch(audit, /\['DEVELOPER','SUPER_ADMIN'\]\.indexOf\(role\)<0/);
});


test('retired CLUB_ADMIN RLS policies are explicitly removed', () => {
  const migration = fs.readFileSync(path.join(ROOT, 'supabase/migrations/20261231115438_retire_legacy_club_admin_policies.sql'), 'utf8');
  assert.match(migration, /DROP POLICY IF EXISTS "club admin updates own club profile" ON public\.league_clubs/i);
  assert.match(migration, /DROP POLICY IF EXISTS "club admin manages own lineup" ON public\.match_lineups/i);
});

test('anonymous match reads are limited to public fields', () => {
  const migration = fs.readFileSync(path.join(ROOT, 'supabase/migrations/20261231115644_restrict_public_match_read_columns.sql'), 'utf8');
  const tableGrants = [
    [/REVOKE SELECT ON TABLE public\.matches FROM anon/i, /GRANT SELECT \([\s\S]*?\) ON TABLE public\.matches TO anon/i],
    [/REVOKE SELECT ON TABLE public\.match_events FROM anon/i, /GRANT SELECT \([\s\S]*?\) ON TABLE public\.match_events TO anon/i],
    [/REVOKE SELECT ON TABLE public\.match_lineups FROM anon/i, /GRANT SELECT \([\s\S]*?\) ON TABLE public\.match_lineups TO anon/i],
    [/REVOKE SELECT ON TABLE public\.match_results FROM anon/i, /GRANT SELECT \([\s\S]*?\) ON TABLE public\.match_results TO anon/i]
  ];
  for (const [revoke, grant] of tableGrants) {
    assert.match(migration, revoke);
    assert.match(migration, grant);
  }
  assert.doesNotMatch(migration, /referee_user_id|status_set_by|recorded_by|client_event_id|submitted_by|confirmed_by|change_reason|kickoff_reminder_sent_at/i);
});

test('client roles do not receive default public-table privileges or MAINTAIN', () => {
  const migration = fs.readFileSync(path.join(ROOT, 'supabase/migrations/20261231120148_revoke_client_default_public_grants.sql'), 'utf8');
  assert.match(migration, /ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public\s+REVOKE ALL ON TABLES FROM anon, authenticated/i);
  assert.match(migration, /REVOKE MAINTAIN ON ALL TABLES IN SCHEMA public FROM anon, authenticated/i);
});

test('anonymous users can read but cannot write compatibility views', () => {
  const migration = fs.readFileSync(path.join(ROOT, 'supabase/migrations/20261231120253_make_public_compatibility_views_read_only_for_anon.sql'), 'utf8');
  for (const view of ['my_favorite_clubs', 'player_suspension_flags', 'public_squad_photos']) {
    assert.ok(migration.includes('public.' + view), 'Missing anonymous DML revocation for ' + view);
  }
  assert.match(migration, /REVOKE INSERT, UPDATE, DELETE ON TABLE[\s\S]*FROM anon/i);
});


test('PWA updates activate automatically after precaching and navigate existing app windows', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const updater = fs.readFileSync(path.join(ROOT, 'sw-update.js'), 'utf8');
  const release = JSON.parse(fs.readFileSync(path.join(ROOT, 'release.json'), 'utf8'));
  assert.match(sw, /\.addAll\(SHELL\)[\s\S]*?self\.skipWaiting\(\)/);
  assert.match(sw, /self\.clients\.claim\(\)/);
  assert.match(sw, /self\.clients\.matchAll\(\{ type: 'window', includeUncontrolled: true \}\)/);
  assert.match(sw, /client\.navigate\(client\.url\)/);
  assert.match(updater, /registration\.update\(\)/);
  assert.doesNotMatch(updater, /window\.confirm|window\.location\.reload|Update now|Later|createBanner/);
  assert.equal(release.update_policy, 'automatic-after-precache');
  for (const pageName of ['index.html','developer.html','disciplinary.html','match-data-operator.html','media.html','referee.html','super-admin.html','team-official.html']) {
    const page = fs.readFileSync(path.join(ROOT, pageName), 'utf8');
    assert.ok(page.includes('sw-update.js?v=15'), pageName + ' must load the automatic update coordinator');
  }
});

test('changed governance scripts use fresh asset versions and a new service-worker cache release', () => {
  const developer = fs.readFileSync(path.join(ROOT, 'developer.html'), 'utf8');
  const superAdmin = fs.readFileSync(path.join(ROOT, 'super-admin.html'), 'utf8');
  const auditPage = fs.readFileSync(path.join(ROOT, 'audit-trail.html'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(developer.includes('admin.js?v=52'));
  assert.ok(superAdmin.includes('admin.js?v=52'));
  assert.ok(superAdmin.includes('platform-broadcast.js?v=1'));
  assert.ok(developer.includes('platform-broadcast.js?v=1'));
  assert.ok(auditPage.includes('audit-trail.js?v=4'));
  assert.match(sw, /const CACHE = 'slfa-app-v405'/);
});

test('SLFA app remains isolated from the Koroma Leone Tech website backend', () => {
  const config = fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8');
  const home = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(config.includes('https://ticcaervmjdzbprdpxxv.supabase.co'), 'SLFA app must use its dedicated Supabase project');
  assert.ok(!config.includes('https://nclncqlgnxnijlumznnt.supabase.co'), 'SLFA app must not point to the Koroma Leone Tech website database');
  assert.ok(!/https:\/\/koromaalhajiabu\.github\.io\/["']/.test(home), 'The standalone League Centre must not link to the Koroma Leone Tech website root');
});

test('main page button groups are explicitly laid out side by side', () => {
  const index = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'slfa-modern-ui.css'), 'utf8');
  assert.ok(index.includes('#staffAccountActions{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))'));
  assert.ok(index.includes('#staffAccountActions button:last-child{grid-column:1/-1}'));
  assert.ok(css.includes('Explicit parallel layout for the page-level hero and account actions'));
  assert.ok(css.includes('grid-template-columns:repeat(2,minmax(0,1fr)) !important'));
  assert.ok(css.includes('#public .hero-actions'));
});

test('unified SLFA design system is linked and available offline', () => {
  const stylesheet = path.join(ROOT, 'slfa-modern-ui.css');
  assert.ok(fs.existsSync(stylesheet), 'Missing unified SLFA interface stylesheet');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes('"./slfa-modern-ui.css?v=8"'), 'The new interface stylesheet must be cached in the public shell');
  const required = ['index.html','developer.html','super-admin.html','referee.html','team-official.html','match-data-operator.html','media.html','disciplinary.html','league-admin.html','help.html','my-data.html','privacy.html','reset-password.html','audit-trail.html'];
  for (const file of required) {
    const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
    assert.ok(html.includes('slfa-modern-ui.css?v=8'), file + ' does not load the unified SLFA design system');
  }
});


test('public player profiles are shareable and direct links resolve only approved, active public roster fields', () => {
  const profile = fs.readFileSync(path.join(ROOT, 'player-profile.js'), 'utf8');
  const index = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const directory = fs.readFileSync(path.join(ROOT, 'player-directory.js'), 'utf8');
  assert.match(profile, /function publicPlayerProfileUrl\(playerId\)/);
  assert.match(profile, /searchParams\.set\('player'/);
  assert.match(profile, /navigator\.share/);
  assert.match(profile, /window\.slfaOpenPublicPlayerProfile\s*=\s*openPublicPlayerProfile/);
  assert.match(profile, /select\('id,player_name,position,photo_url,jersey_number,club_id,season_id'\)/);
  assert.match(profile, /eq\('registration_status',\s*'Approved'\)/);
  assert.match(profile, /eq\('status',\s*'Active'\)/);
  assert.match(profile, /eq\('is_active',\s*true\)/);
  assert.doesNotMatch(profile, /player_nin|fifa_connect_id|date_of_birth/i);
  assert.match(index, /new URLSearchParams\(window\.location\.search\)\.get\('player'\)/);
  assert.match(index, /window\.slfaOpenPublicPlayerProfile\(requestedPublicPlayer\)/);
  assert.match(directory, /FIFA Connect/);
  assert.match(directory, /public player profiles/);
});

test('home screen promotes competition discovery without repeating Clubs and Players destinations', () => {
  const home = fs.readFileSync(path.join(ROOT, 'home-dashboard.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'home-dashboard.css'), 'utf8');
  const index = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(home, /function competitionDiscoveryHtml\(\)/);
  assert.match(home, /competitionClubs\.length/);
  assert.match(home, /competitionMatches\.filter\(done\)/);
  assert.match(home, /data-home-tab="leagues"/);
  assert.doesNotMatch(home, /data-home-tab="teams"|data-home-tab="players"/);
  assert.match(index, /data-tab="teams"/);
  assert.match(index, /data-tab="players"/);
  assert.match(index, /data-view="overview"/);
  assert.match(home, /FIFA Connect remains the system of record/);
  assert.match(css, /\.slfa-home-discovery/);
  assert.ok(index.includes('home-dashboard.css?v=3'));
  assert.ok(sw.includes('"./home-dashboard.css?v=3"'));
});


test('Football Visibility & Talent Spotlight uses lightweight media and public player links', () => {
  const admin = fs.readFileSync(path.join(ROOT, 'admin.js'), 'utf8');
  const media = fs.readFileSync(path.join(ROOT, 'premium-media.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'premium-media.css'), 'utf8');
  const migration = fs.readFileSync(path.join(ROOT, 'supabase/migrations/20270101100042_lightweight_media_storage_limits.sql'), 'utf8');
  assert.match(admin, /function compressPhoto\(file\)/);
  assert.match(admin, /450\*1024/);
  assert.match(admin, /npPlayerProfileId/);
  assert.match(admin, /public_player_id:playerProfileId\?Number\(playerProfileId\):null/);
  assert.doesNotMatch(admin, /npVideoFile|video\/mp4|45\*1024\*1024|40\*1024\*1024/);
  assert.match(admin, /upd\.video_url=row\.video_url\|\|null/);
  assert.match(media, /Open highlight on source platform/);
  assert.match(media, /data-media-tab="teams"/);
  assert.match(media, /data-media-tab="players"/);
  assert.match(media, /public_player_id/);
  assert.match(media, /loading="lazy" decoding="async"/);
  assert.doesNotMatch(media, /<iframe|<video|youtube-nocookie|player\.vimeo\.com/);
  assert.doesNotMatch(css, /\.pm-video-file|\.pm-video iframe/);
  assert.match(migration, /file_size_limit = 1048576/i);
  assert.match(migration, /image\/jpeg/i);
  assert.doesNotMatch(migration, /video\//i);
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /const CACHE = 'slfa-app-v405'/);
  assert.ok(sw.includes('"./premium-media.js?v=11"'));
  assert.ok(sw.includes('"./premium-media.css?v=5"'));
});


test('home screen has one destination per discovery, reminder and standings action', () => {
  const home = fs.readFileSync(path.join(ROOT, 'home-dashboard.js'), 'utf8');
  const supporter = home.slice(home.indexOf('function renderSupporterDashboard'), home.indexOf('function exportCalendar'));
  assert.match(fs.readFileSync(path.join(ROOT, "index.html"), "utf8"), /data-tab="teams"/);
  assert.match(fs.readFileSync(path.join(ROOT, "index.html"), "utf8"), /data-tab="players"/);
  assert.doesNotMatch(supporter, /data-slfa-open-tab|data-slfa-remind|slfa-supporter-actions/);
  assert.match(home, /data-slfa-remind/);
  assert.doesNotMatch(home, /data-slfa-open-table|View full official table/);
  assert.match(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), /data-tab="table"/);
});

test('mobile action groups retain a parallel two-column layout', () => {
  const css = fs.readFileSync(path.join(ROOT, 'slfa-modern-ui.css'), 'utf8');
  const homeCss = fs.readFileSync(path.join(ROOT, 'home-dashboard.css'), 'utf8');
  assert.ok(css.includes('Responsive parallel action groups'));
  assert.ok(css.includes('grid-template-columns:repeat(2,minmax(0,1fr))'));
  assert.ok(css.includes('html body .btns > :only-child'));
  assert.ok(homeCss.includes('grid-template-columns:repeat(2,minmax(0,1fr))'));
});

test('shared action-button system is loaded and cached on every app page', () => {
  const pages = [
    'index.html','audit-trail.html','developer.html','disciplinary.html','help.html',
    'league-admin.html','match-data-operator.html','media.html','my-data.html',
    'privacy.html','referee.html','reset-password.html','super-admin.html','team-official.html'
  ];
  for (const pageName of pages) {
    const page = fs.readFileSync(path.join(ROOT, pageName), 'utf8');
    assert.ok(page.includes('slfa-modern-ui.css?v=8'), pageName + ' must load the refined shared controls');
  }
  const css = fs.readFileSync(path.join(ROOT, 'slfa-modern-ui.css'), 'utf8');
  assert.match(css, /SLFA unified action buttons/);
  assert.ok(css.includes('button.primary'));
  assert.ok(css.includes('button.danger'));
  assert.match(css, /button:focus-visible/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /aria-selected="true"/);
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes('"./slfa-modern-ui.css?v=8"'));
  assert.match(sw, /const CACHE = 'slfa-app-v405'/);
});

test('public polls use cryptographic browser keys and validate them in the database', () => {
  const polls = fs.readFileSync(path.join(ROOT, 'polls-public.js'), 'utf8');
  const migration = fs.readFileSync(path.join(ROOT, 'supabase/migrations/20270101130000_harden_public_polls_and_retire_legacy_team_sheet_rpc.sql'), 'utf8');
  assert.ok(polls.includes('window.crypto.getRandomValues'));
  assert.ok(polls.includes('pv2_'));
  assert.ok(!polls.includes('Math.random('));
  assert.ok(migration.includes('pv2_[0-9a-f]{64}'));
  assert.ok(migration.includes('pv_[0-9a-f]{48}'));
  assert.ok(migration.includes("set search_path to ''"));
});

test('legacy Club Admin team-sheet RPC is revoked while named-staff workflow stays available', () => {
  const migration = fs.readFileSync(path.join(ROOT, 'supabase/migrations/20270101130000_harden_public_polls_and_retire_legacy_team_sheet_rpc.sql'), 'utf8');
  const teamOfficial = fs.readFileSync(path.join(ROOT, 'team-official.js'), 'utf8');
  assert.ok(migration.includes('revoke all on function public.submit_team_sheet(bigint, bigint[], bigint[])'));
  assert.ok(migration.includes('from public, anon, authenticated'));
  assert.ok(migration.includes('grant execute on function public.submit_match_team_sheet_with_staff('));
  assert.ok(migration.includes(') to authenticated;'));
  assert.ok(teamOfficial.includes("db.rpc('submit_match_team_sheet_with_staff'"));
  assert.ok(!teamOfficial.includes("db.rpc('submit_team_sheet'"));
});

test('poll security asset and database migration are included in the automatic public app cache', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const index = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const release = JSON.parse(fs.readFileSync(path.join(ROOT, 'release.json'), 'utf8'));
  assert.ok(sw.includes("const CACHE = 'slfa-app-v405'"));
  assert.ok(sw.includes('"./polls-public.js?v=2"'));
  assert.ok(index.includes('polls-public.js?v=2'));
  assert.equal(release.release_version, '2027.01.02.03');
  assert.equal(release.service_worker, 'slfa-app-v405');
});

test('RLS overlap consolidation migration retains separate anon and authenticated policies', () => {
  const migration = fs.readFileSync(path.join(ROOT, 'supabase/migrations/20270101131200_consolidate_overlapping_rls_policies.sql'), 'utf8');
  assert.match(migration, /ARRAY\['anon','authenticated'\]::text\[\]/);
  assert.match(migration, /pol\.roles @> ARRAY\['public'\]::name\[\] OR pol\.roles @> ARRAY\[r::name\]/);
  assert.match(migration, /Restrictive policies and all unrelated policies remain unchanged/);
  assert.match(migration, /ALTER POLICY "developer update own profile only"/);
  assert.match(migration, /SELECT auth\.uid\(\)/);
  assert.match(migration, /ALTER FUNCTION public\.admin_assign_league_admin\(text,bigint\) SECURITY INVOKER/);
  assert.match(migration, /ALTER FUNCTION public\.admin_revoke_league_admin\(bigint\) SECURITY INVOKER/);
  assert.match(migration, /RAISE EXCEPTION 'Unexpected custom role policy found/);
});

test('FOR ALL RLS policies are expanded per action and preserve anon/authenticated predicates', () => {
  const migration = fs.readFileSync(path.join(ROOT, 'supabase/migrations/20270101131800_expand_all_rls_policies_without_overlap.sql'), 'utf8');
  assert.ok(migration.includes("ARRAY['SELECT','INSERT','UPDATE','DELETE']::text[]"));
  assert.ok(migration.includes("pol.cmd IN ('ALL',a)"));
  assert.ok(migration.includes("pol.roles @> ARRAY['public']::name[] OR pol.roles @> ARRAY[r::name]"));
  assert.ok(migration.includes("WHEN a='UPDATE' THEN coalesce(pol.with_check,pol.qual)"));
  assert.ok(migration.includes("WHEN a='INSERT' AND pol.cmd='ALL' THEN coalesce(pol.with_check,pol.qual,'true')"));
  assert.ok(migration.includes("Unexpected custom role policy found"));
  assert.ok(migration.includes("Restrictive policies are never modified"));
});

test('intentionally public SECURITY DEFINER RPCs grant only anon and authenticated, not generic PUBLIC', () => {
  const migration = fs.readFileSync(path.join(ROOT, 'supabase/migrations/20270101132000_restrict_public_rpc_execute_grants.sql'), 'utf8');
  assert.ok(migration.includes('REVOKE EXECUTE ON FUNCTION'));
  assert.ok(migration.includes('FROM PUBLIC'));
  assert.ok(migration.includes('TO anon, authenticated'));
  for (const fn of ['cup_bracket(bigint,bigint)','get_push_public_key()','log_app_event(text)','public_match_comments(bigint)']) {
    assert.ok(migration.includes(fn), 'Missing explicit grant for ' + fn);
  }
});


test('shared UI version is synchronised across every public and staff page', () => {
  const pages = ['index.html','audit-trail.html','developer.html','disciplinary.html','help.html','league-admin.html','match-data-operator.html','media.html','my-data.html','privacy.html','referee.html','reset-password.html','super-admin.html','team-official.html'];
  for (const pageName of pages) {
    const html = fs.readFileSync(path.join(ROOT, pageName), 'utf8');
    assert.ok(html.includes('slfa-modern-ui.css?v=8'), pageName + ' must use the same shared UI release');
  }
  const superAdmin = fs.readFileSync(path.join(ROOT, 'super-admin.html'), 'utf8');
  assert.doesNotMatch(superAdmin, /aria-label="Content Management Centre"/, 'Super Admin must not show a second manual navigation to the same sections');
});
test('the shared action system applies one button hierarchy and equal action-group geometry', () => {
  const css = fs.readFileSync(path.join(ROOT, 'slfa-modern-ui.css'), 'utf8');
  for (const token of ['--slfa-button-primary:', 'button.primary', 'button.secondary', 'button.danger', 'button.ghost', 'button.small', 'grid-template-columns:repeat(2,minmax(0,1fr))!important', 'prefers-reduced-motion']) {
    assert.ok(css.includes(token), 'Missing shared button rule: ' + token);
  }
});

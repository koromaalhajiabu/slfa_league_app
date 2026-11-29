import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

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
  for (const file of ['admin.js', 'competition-operations.js', 'match-ops-notifications.js', 'super-admin-referee-match-records.js', 'super-admin-team-sheets.js', 'national-integrity.js', 'division-management.js', 'official-accreditation.js']) {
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
  assert.ok(/i18n\.js\?v=\d+/.test(leagueAdmin) && leagueAdmin.indexOf('i18n.js') < leagueAdmin.indexOf('league-admin.js'),
    'League Administrator must load translations before its dynamic interface');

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


test('supporter-first home screen and quick standings preview are present', () => {
  const home = fs.readFileSync(path.join(ROOT, 'home-dashboard.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'home-dashboard.css'), 'utf8');
  assert.ok(home.indexOf('id="slfaSupporterDashboard"') < home.indexOf('aria-label="Featured match"'),
    'Followed clubs and players should appear before the featured match on the home screen');
  assert.match(home, /data-slfa-open-tab="teams"/);
  assert.match(home, /data-slfa-open-tab="players"/);
  assert.match(home, /id="slfaQuickStandings"/);
  assert.match(home, /data-slfa-open-table/);
  assert.match(home, /db\.from\('league_standings'\)/);
  assert.match(home, /db\.rpc\('season_table'/);
  assert.match(home, /slice\(0,chosen\?5:3\)/);
  assert.match(css, /\.slfa-home-quick-table/);
  assert.match(css, /\.slfa-supporter-actions/);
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
    'Followed clubs & players', 'Quick table preview', 'View full official table'
  ]) assert.ok(dictionary.includes(phrase), 'Missing translation key: ' + phrase);
  assert.match(dictionary, /Object\.assign\(DICT\.kri,[\s\S]*?Browse by date/);
  assert.match(dictionary, /Object\.assign\(DICT\.fr,[\s\S]*?Browse by date/);
  assert.match(dictionary, /Object\.assign\(DICT\.ar,[\s\S]*?Browse by date/);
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
  assert.match(assetHandler, /pathname\.endsWith\('\/sw\.js'\)/);
  assert.match(sw, /const CACHE = 'slfa-app-v\d+'/);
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
  assert.match(superAdmin, /competition-operations\.js\?v=4/);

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
    assert.ok(page.includes('i18n.js?v=33'), pageName + ' must load the current shared language dictionary');
  }
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes('i18n.js?v=33'));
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
    assert.ok(page.includes('i18n.js?v=33'), pageName + ' must load the expanded French dictionary');
  }
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes('i18n.js?v=33'));
  assert.match(sw, /const CACHE = 'slfa-app-v\d+'/);
});

test('National Teams clinical notes and documents require a dedicated Medical Officer account', () => {
  const migration = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261129010500_slfa_national_teams_finance_platforms.sql'),
    'utf8'
  );
  const portal = fs.readFileSync(path.join(ROOT, 'national-teams.html'), 'utf8');

  assert.match(migration, /create table if not exists public\.nt_medical_clinical_notes/);
  assert.match(migration, /create or replace function public\.is_slfa_medical_officer\(\)[\s\S]*?security invoker[\s\S]*?set search_path = ''/);
  assert.match(migration, /public\.app_role\(\) not in \('DEVELOPER','SUPER_ADMIN'\)/);
  assert.match(migration, /a\.role_key='NT_MEDICAL_OFFICER'[\s\S]*?a\.access_status='ACTIVE'/);
  assert.match(migration, /revoke all on public\.nt_medical_clinical_notes from public, anon, authenticated;[\s\S]*?grant select,insert,update on public\.nt_medical_clinical_notes to authenticated/);
  assert.match(migration, /revoke delete on public\.nt_medical_clearances from public, anon, authenticated/);
  assert.match(migration, /create policy nt_medical_clinical_notes_read[\s\S]*?public\.is_slfa_medical_officer\(\)/);
  assert.match(migration, /create policy nt_confidential_files_read[\s\S]*?\[\d+\]='medical' and public\.is_slfa_medical_officer\(\)/);
  assert.match(migration, /create trigger audit_nt_medical_clinical_notes[\s\S]*?private\.slfa_module_audit_trigger\('NATIONAL_TEAMS'\)/);

  const medicalPage = portal.match(/medical:\{title:[\s\S]*?\},\n equipment:/);
  assert.ok(medicalPage, 'Medical module definition must remain identifiable');
  assert.doesNotMatch(medicalPage[0], /clinician_notes|restriction_summary|document_path/,
    'The general clearance table must not include clinical note or document fields.');
  assert.match(portal, /async function renderMedicalOfficerWorkspace\(\)/);
  assert.match(portal, /if\(key==='medical'&&appRole==='NT_MEDICAL_OFFICER'\)/);
  assert.match(portal, /db\.from\('nt_medical_clinical_notes'\)/);
  assert.match(portal, /createSignedUrl\(note\.document_path,60\)/);
  assert.match(portal, /key==='medical'\?appRole==='NT_MEDICAL_OFFICER'/);
});

test('Finance Project Managers are scoped to assigned project work and private project files', () => {
  const migration = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261129010500_slfa_national_teams_finance_platforms.sql'),
    'utf8'
  );
  const finance = fs.readFileSync(path.join(ROOT, 'finance-management.html'), 'utf8');

  const lastPolicy = (name) => {
    const needle = 'create policy ' + name;
    const at = migration.lastIndexOf(needle);
    assert.ok(at >= 0, 'Missing final RLS policy: ' + name);
    return migration.slice(at, migration.indexOf(';', at) + 1);
  };
  assert.doesNotMatch(lastPolicy('finance_budgets_read'), /PROJECT_MANAGER/);
  assert.doesNotMatch(lastPolicy('finance_budget_lines_read'), /PROJECT_MANAGER/);
  assert.match(lastPolicy('finance_projects_read'), /project_manager=\(select auth\.uid\(\)\)/);
  assert.match(lastPolicy('finance_projects_insert'), /FINANCE_ADMIN/);
  assert.doesNotMatch(lastPolicy('finance_projects_insert'), /PROJECT_MANAGER/);
  assert.match(lastPolicy('finance_projects_update'), /FINANCE_ADMIN/);
  assert.doesNotMatch(lastPolicy('finance_projects_update'), /PROJECT_MANAGER/);
  assert.match(migration, /where p\.id::text=\(storage\.foldername\(name\)\)\[2\][\s\S]*?p\.project_manager=\(select auth\.uid\(\)\)/);
  assert.match(finance, /roles:\['FINANCE_ADMIN','ACCOUNTANT','INTERNAL_AUDITOR','EXECUTIVE_APPROVER'\],writeRoles:\['FINANCE_ADMIN','ACCOUNTANT'\],columns:\['fiscal_year'/);
  assert.match(finance, /roles:\['FINANCE_ADMIN','ACCOUNTANT','INTERNAL_AUDITOR','EXECUTIVE_APPROVER'\],writeRoles:\['FINANCE_ADMIN','ACCOUNTANT'\],columns:\['budget_id'/);
  assert.match(finance, /writeRoles:\['FINANCE_ADMIN'\],columns:\['project_code'/);
  assert.ok(finance.includes("'projects/'+projectId+'/'+currentUser.id+'/"), 'Project evidence path must contain project and uploader identifiers.');
});

test('Finance approval and posting triggers preserve submitted values and enforce journal balance', () => {
  const migration = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261129010500_slfa_national_teams_finance_platforms.sql'),
    'utf8'
  );
  assert.match(migration, /create or replace function private\.enforce_finance_record_integrity\(\)[\s\S]*?security definer[\s\S]*?set search_path = ''/);
  assert.match(migration, /old\.budget_status='SUBMITTED'[\s\S]*?new\.supporting_document_path[\s\S]*?raise exception 'Budget details and supporting documents cannot be changed during approval/);
  assert.match(migration, /old\.request_status='SUBMITTED'[\s\S]*?new\.supporting_document_path[\s\S]*?raise exception 'Procurement details and supporting documents cannot be changed during approval/);
  assert.match(migration, /old\.entry_status='SUBMITTED' and new\.entry_status='POSTED'[\s\S]*?new\.attachment_path[\s\S]*?v_lines<2 or v_debits<=0 or v_credits<=0 or v_debits<>v_credits/);
  assert.match(migration, /create trigger finance_budget_record_integrity/);
  assert.match(migration, /create trigger finance_procurement_record_integrity/);
  assert.match(migration, /create trigger finance_journal_record_integrity/);
  assert.match(migration, /create policy finance_journals_post_submitted[\s\S]*?approved_by=\(select auth\.uid\(\)\)[\s\S]*?posted_at is not null/);
});

test('New institutional SECURITY DEFINER functions pin an empty search path', () => {
  const migration = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261129010500_slfa_national_teams_finance_platforms.sql'),
    'utf8'
  );
  const definitions = [...migration.matchAll(/create or replace function\s+([a-zA-Z0-9_.]+)\s*\([^)]*\)([\s\S]*?)as \$function\$/gi)];
  assert.ok(definitions.length >= 8, 'Expected the migration security functions to be defined');
  for (const definition of definitions) {
    if (/security definer/i.test(definition[2])) {
      assert.match(definition[2], /set search_path = ''/i,
        definition[1] + ' must pin an empty search_path when using SECURITY DEFINER');
    }
  }
  assert.match(migration, /revoke all on function public\.finance_post_journal_entry\(uuid\) from public, anon/);
  assert.match(migration, /grant execute on function public\.finance_post_journal_entry\(uuid\) to authenticated/);
});


test('Confidential National Teams and Finance uploads require cryptographically secure file identifiers', () => {
  const national = fs.readFileSync(path.join(ROOT, 'national-teams.html'), 'utf8');
  const finance = fs.readFileSync(path.join(ROOT, 'finance-management.html'), 'utf8');
  const nationalUpload = national.slice(national.indexOf('async function uploadPrivateFiles'), national.indexOf('async function fillLookups'));
  const financeUpload = finance.slice(finance.indexOf('async function uploadFinanceFile'), finance.indexOf('function genericForm'));
  assert.match(nationalUpload, /crypto\.randomUUID/);
  assert.match(nationalUpload, /crypto\.getRandomValues/);
  assert.doesNotMatch(nationalUpload, /Math\.random/);
  assert.match(financeUpload, /crypto\.randomUUID/);
  assert.match(financeUpload, /crypto\.getRandomValues/);
  assert.doesNotMatch(financeUpload, /Math\.random/);
  assert.match(nationalUpload, /Secure random file naming is unavailable/);
  assert.match(financeUpload, /Secure random file naming is unavailable/);
});


test('Pending invited staff profiles are permitted by the live profile status constraint repair', () => {
  const migration = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261129020000_allow_pending_user_profiles.sql'),
    'utf8'
  );
  assert.match(migration, /drop constraint if exists user_profiles_status_check/i);
  assert.match(migration, /check \(status in \('Pending','Active','Suspended'\)\)/i);
});


test('Institutional portals report RLS-denied record updates instead of false success', () => {
  const national = fs.readFileSync(path.join(ROOT, 'national-teams.html'), 'utf8');
  const finance = fs.readFileSync(path.join(ROOT, 'finance-management.html'), 'utf8');
  assert.match(national, /update\(data\)\.eq\('id',recordId\)\.select\('id'\)\.maybeSingle\(\)/);
  assert.match(national, /No record was changed\. Check that the record still exists/);
  assert.match(finance, /update\(data\)\.eq\('id',recordId\)\.select\('id'\)\.maybeSingle\(\)/);
  assert.match(finance, /Approval was not applied\. Only a different authorised approver/);
  assert.match(finance, /The record was not submitted\./);
});


test('Module-only staff invitations are Super Admin controlled and activate after email confirmation', () => {
  const migration = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261129060000_slfa_module_staff_invitations.sql'),
    'utf8'
  );
  const invitationFunction = fs.readFileSync(
    path.join(ROOT, 'supabase/functions/send-module-staff-invitation/index.ts'),
    'utf8'
  );
  const national = fs.readFileSync(path.join(ROOT, 'national-teams.html'), 'utf8');
  const finance = fs.readFileSync(path.join(ROOT, 'finance-management.html'), 'utf8');

  assert.match(migration, /create table if not exists public\.slfa_module_invitations/);
  assert.match(migration, /create policy slfa_module_invitations_super_admin_read[\s\S]*?public\.app_role\(\) = 'SUPER_ADMIN'/);
  assert.match(migration, /create trigger zz_assign_slfa_module_invitation[\s\S]*?after insert on auth\.users/i);
  assert.match(migration, /create trigger zz_activate_slfa_module_invitation[\s\S]*?after update of email_confirmed_at on auth\.users/i);
  assert.match(migration, /set status = 'Active',\s*system_role = 'NONE'/i);
  assert.match(invitationFunction, /Only an active SLFA Super Admin can invite module-only staff/);
  assert.match(invitationFunction, /inviteUserByEmail/);
  assert.match(invitationFunction, /auth\.resend\(\s*\{\s*type: "signup"/);
  assert.match(invitationFunction, /prior\?\.email_delivery_status === "SENT"[\s\S]*?already_sent/);
  assert.doesNotMatch(invitationFunction, /SERVICE_ROLE_KEY[^\n]*console\.(?:log|info)/i);
  assert.match(national, /db\.functions\.invoke\('send-module-staff-invitation'/);
  assert.match(finance, /db\.functions\.invoke\('send-module-staff-invitation'/);
  assert.match(national, /applicationKey:'NATIONAL_TEAMS'/);
  assert.match(finance, /applicationKey:'FINANCE'/);
});

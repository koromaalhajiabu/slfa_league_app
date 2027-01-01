// SLFA League App service worker.
// 1. Keeps the app shell available offline (pages, scripts, styles, images).
// 2. Shows league alerts sent as push messages.
// League data always comes from the network, so scores and news are never stale.
const CACHE = 'slfa-app-v394';
// Saved copies of public league data, so fans can still read the last information when offline
const DATA_CACHE = CACHE + '-data';
const PUBLIC_TABLES = ['matches', 'league_standings', 'season_standings', 'league_clubs', 'club_squad', 'media_posts', 'leagues', 'match_events', 'match_lineups', 'club_announcements', 'top_scorers', 'top_assists', 'clean_sheets', 'motm_awards', 'competition_rules', 'seasons', 'slfa_publications', 'league_division_settings', 'league_movement_records'];
const PUBLIC_RPCS = ['get_public_match_centre_matches', 'get_public_league_metadata'];
const SHELL = [
  "./",
  "./index.html",
  "./config.js",
  "./i18n.js?v=34",
  "./sw-update.js?v=15",
  "./release.json",
  "./match-minute-format.js?v=1",
  "./public.js?v=110",
  "./premium-media.js?v=11",
  "./premium-media.css?v=5",
  "./match-centre.js?v=98",
  "./home-dashboard.js?v=12",
  "./league-pages.js?v=83",
  "./league-pages.css?v=7",
  "./football-intelligence.js?v=2",
  "./football-intelligence.css?v=1",
  "./player-directory.js?v=9",
  "./player-directory.css?v=3",
  "./competition-history.js?v=3",
  "./competition-history.css?v=1",
  "./polls-public.js?v=1",
  "./polls-public.css?v=1",
  "./cup-bracket-public.js?v=1",
  "./cup-bracket-public.css?v=1",
  "./voter-key.js?v=1",
  "./match-centre.css?v=9",
  "./styles.css?v=11",
  "./performance.css?v=3",
  "./mobile-performance.css?v=3",
  "./premium-theme.css?v=64",
  "./flag-mobile.css?v=19",
  "./light-theme.css?v=12",
  "./contrast-accessibility.css?v=2",
  "./button-motion.css?v=1",
  "./button-system.css?v=1",
  "./buttons-compact.css?v=11",
  "./cosmic-theme.css?v=15",
  "./portal-visibility-fix.css?v=6",
  "./workspace-shell.css?v=4",
  "./slfa-modern-ui.css?v=4",
  "./home-dashboard.css?v=1",
  "./workspace-shell.js?v=3",
  "./manifest.json",
  "./slfa-logo.png?v=1",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-maskable-512.png"
];

self.addEventListener('install', function (e) {
  // Activate automatically only after every required app-shell asset is cached.
  e.waitUntil(
    caches.open(CACHE)
      .then(function (c) { return c.addAll(SHELL); })
      .then(function () { return self.skipWaiting(); })
  );
});
self.addEventListener('message', function (e) {
  if (e.data && e.data.type === 'KLT_SKIP_WAITING') self.skipWaiting();
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    // A prior version cache means this is an upgrade, not a first installation.
    var isUpgrade = keys.some(function (key) {
      return /^slfa-app-v\d+$/.test(key) && key !== CACHE;
    });
    return Promise.all(keys.filter(function (key) {
      return key !== CACHE && key !== DATA_CACHE;
    }).map(function (key) { return caches.delete(key); }))
      .then(function () { return self.clients.claim(); })
      .then(function () {
        if (!isUpgrade) return;
        // Refresh existing app windows so devices still running an older updater
        // also move to the fully cached release without a manual reload.
        return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (windows) {
          return Promise.all(windows.map(function (client) {
            var target;
            try { target = new URL(client.url); } catch (error) { return Promise.resolve(); }
            if (target.origin !== self.location.origin ||
                target.href.indexOf(self.registration.scope) !== 0 ||
                typeof client.navigate !== 'function') return Promise.resolve();
            return client.navigate(client.url).catch(function () {});
          }));
        });
      });
  }));
});
var NETWORK_ONLY_HTML = [
  "/developer.html",
  "/super-admin.html",
  "/referee.html",
  "/team-official.html",
  "/match-data-operator.html",
  "/media.html",
  "/disciplinary.html",
  "/league-admin.html",
  "/audit-trail.html",
  "/my-data.html",
  "/reset-password.html"
];
// Public league data from the database. Signed-in responses are never saved, so they cannot show on a shared phone.
function jwtRole(token) {
  try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role || ''; } catch (e) { return ''; }
}
function isPublicDataRequest(req) {
  var u = new URL(req.url);
  if (req.method !== 'GET' || u.hostname.slice(-'.supabase.co'.length) !== '.supabase.co' || u.pathname.indexOf('/rest/v1/') !== 0) return false;
  var apiPath = u.pathname.slice('/rest/v1/'.length).split('/');
  var endpoint = apiPath[0] === 'rpc' ? apiPath[1] : apiPath[0];
  if (!endpoint || (PUBLIC_TABLES.indexOf(endpoint) === -1 && PUBLIC_RPCS.indexOf(endpoint) === -1)) return false;
  var auth = req.headers.get('Authorization') || '';
  if (auth && auth.indexOf('Bearer sb_publishable_') !== 0 && jwtRole(auth.replace(/^Bearer\s+/i, '')) !== 'anon') return false;
  return true;
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  // Staff portals are deliberately network-only: never precache or retain their HTML on shared devices.
  var pathname = new URL(req.url).pathname;
  var privatePath = NETWORK_ONLY_HTML.some(function (path) { return pathname.endsWith(path); });
  if (privatePath && req.method === 'GET' && new URL(req.url).origin === self.location.origin) {
    e.respondWith(fetch(req).catch(function () { return caches.match('./index.html'); }));
    return;
  }
  if (isPublicDataRequest(req)) {
    // Stale-while-revalidate: show the last public snapshot immediately, then
    // refresh the cache in the background. Only anonymous public GET requests
    // are eligible; authenticated/private responses are never cached here.
    var cachePromise = caches.open(DATA_CACHE);
    var networkPromise = fetch(req).then(function (res) {
      if (!res.ok) return res;
      return cachePromise.then(function (cache) {
        return cache.put(req, res.clone()).catch(function () {});
      }).then(function () { return res; });
    });
    e.waitUntil(networkPromise.then(function () {}, function () {}));
    e.respondWith(cachePromise.then(function (cache) {
      return cache.match(req).then(function (hit) {
        if (hit) return hit;
        return networkPromise.catch(function () { return Response.error(); });
      });
    }));
    return;
  }
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  // Public app assets are installed into the versioned shell cache. Serve them
  // from cache first so moving between tabs does not wait on GitHub Pages again.
  // A new deployment installs a new cache version before it takes control.
  if (req.headers.has('range') || new URL(req.url).pathname.endsWith('/sw.js')) return;
  e.respondWith(caches.open(CACHE).then(function (cache) {
    return cache.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res.ok) { var copy = res.clone(); cache.put(req, copy); }
        return res;
      });
    });
  }).catch(function () {
    return caches.open(CACHE).then(function (cache) {
      return cache.match('./index.html').then(function (hit) { return hit || Response.error(); });
    });
  }));
});

self.addEventListener('push', function (event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = { title: 'The SLFA League App', body: event.data ? event.data.text() : '' }; }
  event.waitUntil(self.registration.showNotification(data.title || 'The SLFA League App', {
    body: data.body || '', icon: 'icon-192.png', badge: 'icon-192.png', data: { url: data.url || './' }
  }));
});
self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  event.waitUntil(clients.openWindow(event.notification.data.url || './'));
});

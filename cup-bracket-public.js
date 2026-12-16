// Public cup bracket viewer: pick a cup competition, see its rounds and
// results via the cup_bracket() RPC (read-only, no sign-in needed).
(function () {
  var cfg = window.SLFA_CONFIG;
  if (!cfg || !window.supabase) return;
  var db = window.slfaDb || window.supabase.createClient(cfg.supabaseUrl, cfg.supabasePublishableKey, {
    auth: { persistSession: true, autoRefreshToken: true }
  });
  var root = document.getElementById('cupBracketPublic');
  if (!root) return;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function renderBracket(rows) {
    if (!rows.length) { return '<div class="muted">No bracket has been published for this competition yet.</div>'; }
    var rounds = [], byRound = {};
    rows.forEach(function (t) {
      if (!byRound[t.round_name]) { byRound[t.round_name] = []; rounds.push(t.round_name); }
      byRound[t.round_name].push(t);
    });
    return '<div class="cup-rounds">' + rounds.map(function (name) {
      return '<section class="cup-round"><h3>' + esc(name) + '</h3>' + byRound[name].map(function (t) {
        return '<article class="cup-tie' + (t.winner_team ? ' cup-tie-decided' : '') + '">' +
          '<div class="cup-tie-row"><span' + (t.winner_team === t.home_team ? ' class="cup-winner"' : '') + '>' + esc(t.home_team) + '</span><strong>' + (t.home_score != null ? t.home_score : '-') + '</strong></div>' +
          '<div class="cup-tie-row"><span' + (t.winner_team === t.away_team ? ' class="cup-winner"' : '') + '>' + esc(t.away_team) + '</span><strong>' + (t.away_score != null ? t.away_score : '-') + '</strong></div>' +
          '<div class="muted cup-tie-status">' + esc(t.match_status || '') + (t.winner_team ? ' · Advances: ' + esc(t.winner_team) : '') + '</div>' +
          '</article>';
      }).join('') + '</section>';
    }).join('') + '</div>';
  }

  function loadBracket(competitionId) {
    var body = document.getElementById('cupBracketBody');
    if (!body) return;
    body.innerHTML = '<div class="muted">Loading bracket…</div>';
    db.rpc('cup_bracket', { p_competition_id: Number(competitionId) }).then(function (r) {
      if (r.error) { body.innerHTML = '<div class="muted">Bracket unavailable: ' + esc(r.error.message) + '</div>'; return; }
      body.innerHTML = renderBracket(r.data || []);
    });
  }

  db.from('leagues').select('id,name').eq('competition_type', 'CUP').eq('is_active', true).order('name').then(function (r) {
    var leagues = r.data || [];
    if (!leagues.length) {
      root.innerHTML = '<div class="muted">No cup competitions are active right now.</div>';
      return;
    }
    root.innerHTML = '<label for="cupBracketSelect">Cup competition</label>' +
      '<select id="cupBracketSelect">' + leagues.map(function (l) { return '<option value="' + esc(l.id) + '">' + esc(l.name) + '</option>'; }).join('') + '</select>' +
      '<div id="cupBracketBody"></div>';
    var select = document.getElementById('cupBracketSelect');
    select.addEventListener('change', function () { loadBracket(select.value); });
    loadBracket(select.value);
  });
})();

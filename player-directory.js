// Searchable public player directory, backed by approved club squad records.
(function () {
  var cfg = window.SLFA_CONFIG;
  if (!cfg || !window.supabase) return;
  var db = window.slfaDb || window.supabase.createClient(cfg.supabaseUrl, cfg.supabasePublishableKey, {
    auth: { persistSession: true, autoRefreshToken: true }
  });
  var root = document.getElementById('playerDirectory');
  if (!root) return;
  var clubs = [], players = [], currentLeague = '';
  var search = '', clubFilter = '', positionFilter = '';
  var compareIds = [];
  var favouritePlayerIds = {};
  var directoryLoaded = false, directoryLoading = false;
  var visiblePlayerCount = 24, PLAYER_PAGE_SIZE = 24;
  function localPlayerFavourites() {
    try { return JSON.parse(localStorage.getItem('slfa_fav_players') || '[]').map(String); }
    catch (e) { return []; }
  }
  function saveLocalPlayerFavourites(ids) {
    try { localStorage.setItem('slfa_fav_players', JSON.stringify(ids.map(String))); } catch (e) {}
  }
  function loadPlayerFavourites() {
    var local = localPlayerFavourites();
    favouritePlayerIds = {};
    local.forEach(function (id) { favouritePlayerIds[id] = true; });
    return db.auth.getUser().then(function (u) {
      if (!u.data || !u.data.user) return;
      var userId = u.data.user.id;
      var localRows = local.map(function (id) {
        var numericId = Number(id);
        return Number.isSafeInteger(numericId) && numericId > 0
          ? { user_id: userId, player_id: numericId } : null;
      }).filter(Boolean);
      var syncLocal = localRows.length
        ? db.from('user_favorite_players').upsert(localRows, {
            onConflict: 'user_id,player_id', ignoreDuplicates: true
          })
        : Promise.resolve({ error: null });
      return syncLocal.then(function (saved) {
        if (saved.error) return;
        if (localRows.length) {
          try { localStorage.removeItem('slfa_fav_players'); } catch (e) {}
        }
        return db.from('user_favorite_players').select('player_id')
          .eq('user_id', userId).then(function (r) {
            if (r.error) return;
            favouritePlayerIds = {};
            (r.data || []).forEach(function (x) { favouritePlayerIds[String(x.player_id)] = true; });
          });
      });
    }).catch(function () {});
  }
  function toggleFavouritePlayer(playerId) {
    var id = String(playerId), wasOn = !!favouritePlayerIds[id];
    db.auth.getUser().then(function (u) {
      if (!u.data || !u.data.user) {
        var ids = localPlayerFavourites();
        ids = wasOn ? ids.filter(function (x) { return String(x) !== id; }) : ids.concat([id]);
        saveLocalPlayerFavourites(ids);
        return loadPlayerFavourites().then(render);
      }
      var q = wasOn
        ? db.from('user_favorite_players').delete().eq('user_id', u.data.user.id).eq('player_id', id)
        : db.from('user_favorite_players').insert({ user_id: u.data.user.id, player_id: id });
      return q.then(function (r) {
        if (r.error) {
          var status = root.querySelector('.pd-favourite-status');
          if (status) status.textContent = 'Could not update followed players: ' + r.error.message;
          return;
        }
        return loadPlayerFavourites().then(render);
      });
    }).catch(function () {
      var status = root.querySelector('.pd-favourite-status');
      if (status) status.textContent = 'Player follows are temporarily unavailable.';
    });
  }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
    return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c];
  }); }
  function normal(v) { return String(v || '').trim().toLowerCase(); }
  function portrait(url, name) {
    var initial = esc(String(name || '?').trim().charAt(0).toUpperCase());
    return url ? '<img class="pd-photo" src="' + esc(url) + '" alt="" loading="lazy" onerror="this.hidden=true;this.nextElementSibling.hidden=false"><span class="pd-photo pd-initial" hidden>' + initial + '</span>'
      : '<span class="pd-photo pd-initial">' + initial + '</span>';
  }
  function selectedPlayers() {
    var q = normal(search);
    return players.filter(function (p) {
      return (!q || normal(p.player_name).indexOf(q) !== -1 || normal(p.club_name).indexOf(q) !== -1) &&
        (!clubFilter || String(p.club_id) === clubFilter) &&
        (!positionFilter || normal(p.position) === normal(positionFilter));
    }).sort(function (a,b) {
      var byClub = a.club_name.localeCompare(b.club_name);
      return byClub || a.player_name.localeCompare(b.player_name);
    });
  }
  function render() {
    var list = selectedPlayers();
    var visiblePlayers = list.slice(0, visiblePlayerCount);
    var clubById = Object.create(null);
    clubs.forEach(function (club) { clubById[String(club.id)] = club; });
    var clubOptions = clubs.slice().sort(function(a,b){return a.club_name.localeCompare(b.club_name);});
    var positions = Array.from(new Set(players.map(function(p){return p.position || '';}).filter(Boolean))).sort();
    root.innerHTML =
      '<section class="pd-hero"><div><span class="pd-eyebrow">THE PLAYERS BEHIND THE GAME</span><h3>Player Directory</h3><p>Discover public player profiles from participating clubs. Profiles show authorised information; official player registration and transfers remain in FIFA Connect.</p></div><span class="pd-hero-mark">⚽</span></section>' +
      '<div class="pd-tools"><label class="pd-search"><span>SEARCH PLAYERS</span><input id="pdSearch" type="search" placeholder="Search player or club…" value="' + esc(search) + '" autocomplete="off"></label>' +
      '<label><span>CLUB</span><select id="pdClub"><option value="">All clubs</option>' + clubOptions.map(function(c){return '<option value="' + esc(c.id) + '"' + (clubFilter === String(c.id) ? ' selected' : '') + '>' + esc(c.club_name) + '</option>';}).join('') + '</select></label>' +
      '<label><span>POSITION</span><select id="pdPosition"><option value="">All positions</option>' + positions.map(function(p){return '<option value="' + esc(p) + '"' + (normal(positionFilter) === normal(p) ? ' selected' : '') + '>' + esc(p) + '</option>';}).join('') + '</select></label>' +
      '<button type="button" class="pd-reset" id="pdReset">Reset</button></div>' +
      '<div class="pd-result-bar"><strong>' + list.length + '</strong><span>public profiles</span><small>' + (currentLeague ? 'Selected competition' : 'All active competitions') + '</small></div>' +
      '<p class="pd-favourite-status" aria-live="polite">' + Object.keys(favouritePlayerIds).length + ' followed players · ' + (db.auth ? 'Follow players to add them to your supporter dashboard.' : '') + '</p>' +
      (compareIds.length ? '<section class="pd-compare-panel"><div class="pd-compare-head"><div><span>PLAYER INTELLIGENCE</span><strong>Player comparison</strong></div><button type="button" id="pdCompareClear">Clear selection</button></div><p class="pd-compare-selected">' +
        compareIds.map(function(id){var p=players.find(function(x){return String(x.id)===String(id);});return p?esc(p.player_name)+' · '+esc(p.club_name):'';}).filter(Boolean).join(' vs ') +
        '</p><button type="button" class="pd-compare-run" id="pdCompareRun" '+(compareIds.length===2?'':'disabled')+'>Compare selected players</button><div id="pdCompareResult" aria-live="polite"></div></section>' : '') +
      (list.length ? '<div class="pd-grid">' + visiblePlayers.map(function(p){
        var playerClub=clubById[String(p.club_id)];
        var playerClubLogo=playerClub&&playerClub.logo_url||'';
        if(String(playerClubLogo).toLowerCase().indexOf('slfa-logo')!==-1)playerClubLogo='';
        return '<article class="pd-card player-profile-trigger" tabindex="0" data-profile-player="' + esc(p.player_name) + '" data-profile-id="' + esc(p.id) + '" data-profile-club="' + esc(p.club_name) + '" data-profile-club-logo="' + esc(playerClubLogo) + '" data-profile-photo="' + esc(p.photo_url || '') + '" data-profile-position="' + esc(p.position || '') + '" data-profile-jersey="' + esc(p.jersey_number || '') + '">' +
          portrait(p.photo_url,p.player_name) + '<div class="pd-card-info"><strong>' + esc(p.player_name) + '</strong><span>' + esc(p.club_name) + '</span><small>' + (p.position ? esc(p.position) : 'Position not listed') + '</small></div>' +
          (p.jersey_number ? '<b class="pd-shirt">#' + esc(p.jersey_number) + '</b>' : '') +
          '<button type="button" class="pd-favourite-toggle" data-favourite-player="' + esc(p.id) + '" aria-pressed="' + (!!favouritePlayerIds[String(p.id)]) + '" aria-label="' + (favouritePlayerIds[String(p.id)] ? 'Unfollow ' : 'Follow ') + esc(p.player_name) + '">' + (favouritePlayerIds[String(p.id)] ? '★ Following' : '☆ Follow') + '</button>' +
          '<button type="button" class="pd-compare-toggle" data-compare-player="' + esc(p.id) + '" aria-pressed="' + compareIds.some(function(id){return String(id)===String(p.id);}) + '">' +
          (compareIds.some(function(id){return String(id)===String(p.id);}) ? 'Selected' : 'Compare') + '</button><span class="pd-open">VIEW PROFILE ↗</span></article>';
      }).join('') + '</div>' : '<div class="pd-empty"><span>⚽</span><strong>'+(players.length?'No players match your search':'No public player profiles have been published yet.')+'</strong><p>'+(players.length?'Try another name, club or position, or reset the filters.':'Public profiles appear when authorised current-season squad information is approved for release. Player registration and transfers remain in FIFA Connect.')+'</p></div>') +
      (list.length > visiblePlayers.length ? '<div class="pd-more-wrap"><small>Showing ' + visiblePlayers.length + ' of ' + list.length + ' players</small><button type="button" class="pd-more" id="pdLoadMore">Load more players</button></div>' : '');
    var input = root.querySelector('#pdSearch');
    input.addEventListener('input', function(){search=input.value; visiblePlayerCount=PLAYER_PAGE_SIZE; var pos=input.selectionStart; render(); var next=root.querySelector('#pdSearch'); next.focus(); next.setSelectionRange(pos,pos);});
    root.querySelector('#pdClub').addEventListener('change',function(){clubFilter=this.value;visiblePlayerCount=PLAYER_PAGE_SIZE;render();});
    root.querySelector('#pdPosition').addEventListener('change',function(){positionFilter=this.value;visiblePlayerCount=PLAYER_PAGE_SIZE;render();});
    root.querySelector('#pdReset').addEventListener('click',function(){search='';clubFilter='';positionFilter='';visiblePlayerCount=PLAYER_PAGE_SIZE;render();});
    var clear=root.querySelector('#pdCompareClear');
    if(clear)clear.addEventListener('click',function(){compareIds=[];render();});
    var run=root.querySelector('#pdCompareRun');
    if(run)run.addEventListener('click',loadComparison);
    var more=root.querySelector('#pdLoadMore');
    if(more)more.addEventListener('click',function(){visiblePlayerCount+=PLAYER_PAGE_SIZE;render();});
  }
  function statTotal(result,key){return result.error?null:(result.data||[]).reduce(function(n,row){return n+(Number(row[key])||0);},0);}
  function loadComparison(){
    var selected=compareIds.map(function(id){return players.find(function(p){return String(p.id)===String(id);});}).filter(Boolean);
    var out=root.querySelector('#pdCompareResult');
    if(selected.length!==2||!out)return;
    out.innerHTML='<p class="pd-compare-loading">Comparing published player statistics…</p>';
    Promise.all(selected.map(function(p){
      return Promise.all([
        db.from('top_scorers').select('goals').eq('player',p.player_name).eq('club',p.club_name),
        db.from('top_assists').select('assists').eq('player',p.player_name).eq('club',p.club_name),
        db.from('clean_sheets').select('clean_sheets').eq('goalkeeper',p.player_name).eq('club',p.club_name),
        db.from('motm_awards').select('awards').eq('player',p.player_name).eq('club',p.club_name)
      ]);
    })).then(function(results){
      if(!root.querySelector('#pdCompareResult'))return;
      var labels=['Goals','Assists','Clean sheets','MOTM awards'],keys=['goals','assists','clean_sheets','awards'];
      var rows=labels.map(function(label,i){
        var vals=results.map(function(r){return statTotal(r[i],keys[i]);});
        return '<tr><th>'+label+'</th>'+vals.map(function(v){return '<td>'+(v==null?'—':v)+'</td>';}).join('')+'</tr>';
      }).join('');
      out.innerHTML='<div class="pd-compare-table-wrap"><table class="pd-compare-table"><thead><tr><th>Statistic</th>'+selected.map(function(p){return '<th>'+esc(p.player_name)+'<small>'+esc(p.club_name)+'</small></th>';}).join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div><p class="pd-compare-note">Figures reflect published current-season leaderboard records. A dash means no published figure is available, not necessarily zero.</p>';
    }).catch(function(){out.innerHTML='<p class="pd-compare-loading">Comparison data is temporarily unavailable.</p>';});
  }
  root.addEventListener('click',function(e){
    var favourite=e.target.closest&&e.target.closest('[data-favourite-player]');
    if(favourite){
      e.preventDefault();e.stopPropagation();
      toggleFavouritePlayer(favourite.getAttribute('data-favourite-player'));
      return;
    }
    var toggle=e.target.closest&&e.target.closest('[data-compare-player]');
    if(!toggle)return;
    e.preventDefault();e.stopPropagation();
    var id=String(toggle.getAttribute('data-compare-player'));
    if(compareIds.some(function(x){return String(x)===id;}))compareIds=compareIds.filter(function(x){return String(x)!==id;});
    else if(compareIds.length>=2){var status=root.querySelector('.pd-compare-panel');if(status){var note=document.createElement('p');note.className='pd-compare-note';note.textContent='Select no more than two players at a time.';status.appendChild(note);}return;}
    else compareIds.push(id);
    render();
  });
  function load(force) {
    if (directoryLoading || (directoryLoaded && !force)) return;
    directoryLoading = true;
    visiblePlayerCount = PLAYER_PAGE_SIZE;
    root.innerHTML = '<div class="pd-loading">Loading published player profiles…</div>';
    var shared = window.slfaPublicData;
    var sharedClubs = shared && Array.isArray(shared.clubs) && shared.clubs.length ? shared.clubs : null;
    var clubRequest = sharedClubs
      ? Promise.resolve({ data: sharedClubs, error: null })
      : db.from('league_clubs').select('id, league_id, club_name, logo_url').eq('is_active', true).order('club_name');
    clubRequest.then(function (res) {
        if (res.error) throw res.error;
        var allClubs = res.data || [];
        clubs = currentLeague ? allClubs.filter(function(c){return String(c.league_id || '') === currentLeague;}) : allClubs;
        if (!clubs.length) { players=[]; return loadPlayerFavourites().then(render).then(function(){return null;}); }
        var sharedCurrent = shared && Array.isArray(shared.seasons) && shared.seasons.length
          ? shared.seasons.filter(function(s){return s.is_current;})[0] || null : undefined;
        var seasonRequest = sharedCurrent !== undefined
          ? Promise.resolve({ data: sharedCurrent ? { id: sharedCurrent.id } : null, error: null })
          : db.from('seasons').select('id').eq('is_current', true).maybeSingle();
        return seasonRequest.then(function(seasonRes) {
          var squadQuery = db.from('club_squad').select('id, player_name, position, photo_url, jersey_number, club_id, season_id')
            .in('club_id', clubs.map(function(c){return c.id;}))
            .eq('registration_status', 'Approved').eq('status', 'Active');
          if (seasonRes.data && seasonRes.data.id) squadQuery = squadQuery.eq('season_id', seasonRes.data.id);
          return squadQuery.order('player_name');
        });
      }).then(function (res) {
        if (!res) return;
        if (res.error) throw res.error;
        var clubMap = {};
        clubs.forEach(function(c){clubMap[String(c.id)]=c.club_name;});
        players = (res.data || []).filter(function(p){return p.player_name && clubMap[String(p.club_id)];}).map(function(p){
          p.club_name=clubMap[String(p.club_id)]; return p;
        });
        return loadPlayerFavourites().then(render);
      }).then(function () {
        directoryLoading = false;
        directoryLoaded = true;
      }).catch(function(){
        directoryLoading = false;
        directoryLoaded = false;
        root.innerHTML = '<div class="pd-empty"><strong>Player directory unavailable</strong><p>We could not load the public squad records. Please refresh and try again.</p><button type="button" id="pdRetry">Retry</button></div>';
        var retry=root.querySelector('#pdRetry'); if(retry) retry.addEventListener('click',load);
      });
  }
  document.addEventListener('slfa:public-clubs-changed', function () { if (directoryLoaded) load(true); });
  document.addEventListener('slfa:public-roster-changed', function () { if (directoryLoaded) load(true); });
  document.addEventListener('slfa:league-change',function(e){
    currentLeague=String(e.detail && e.detail.leagueId || '');
    clubFilter='';
    if (directoryLoaded) load(true);
  });
  db.auth.onAuthStateChange(function () { if (directoryLoaded) loadPlayerFavourites().then(render); });
  try { currentLeague = localStorage.getItem('slfa_league') || ''; } catch(e) {}
  var playersTab = document.querySelector('[data-tab="players"]');
  if (playersTab) playersTab.addEventListener('click', function () { if (!directoryLoaded) load(); });
  if (window.location.hash === '#players') load();
})();

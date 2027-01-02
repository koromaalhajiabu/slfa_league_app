/* SLFA operational priorities.
   Personal alerts are recipient-scoped. Super Admin / League Administrator can
   also review the outstanding alert queue across officials. */
(function () {
  'use strict';

  var db = window.slfaDb;
  if (!db) return;

  var ROOT_ID = 'slfaWorkPriorities';
  var uid = null;
  var channel = null;
  var loadingSelf = false;
  var loadingTeam = false;
  var observer = null;
  var refreshTimer = null;
  var selfRows = [];
  var teamRows = [];
  var lastUpdated = null;

  function $(id) { return document.getElementById(id); }
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
    });
  }
  function roleText() {
    var role = $('whoRole');
    return role ? String(role.textContent || '').toUpperCase() : '';
  }
  function isSuperAdmin() {
    var text = roleText();
    return text.indexOf('SUPER ADMIN') >= 0 || text.indexOf('LEAGUE ADMIN') >= 0;
  }
  function roleAllowed() {
    var text = roleText();
    return isSuperAdmin() || text.indexOf('REFEREE') >= 0 ||
      text.indexOf('TEAM OFFICIAL') >= 0 || text.indexOf('MATCH COMMISSIONER') >= 0 ||
      text.indexOf('MATCH DATA OPERATOR') >= 0;
  }
  function safeUrl(value) {
    var allowed = ['super-admin.html','referee.html','team-official.html','match-data-operator.html'];
    return allowed.indexOf(String(value || '')) >= 0 ? String(value) : 'super-admin.html';
  }
  function alertLabel(type) {
    var key = String(type || '').toUpperCase();
    if (key.indexOf('OVERDUE') >= 0 || key.indexOf('DISCREPANCY') >= 0) return 'OVERDUE / URGENT';
    if (key.indexOf('RETURNED') >= 0) return 'RETURNED';
    if (key.indexOf('REVIEW') >= 0) return 'NEEDS REVIEW';
    if (key.indexOf('DUE') >= 0) return 'DUE SOON';
    return 'ACTION';
  }
  function alertTone(type) {
    var key = String(type || '').toUpperCase();
    if (key.indexOf('OVERDUE') >= 0 || key.indexOf('DISCREPANCY') >= 0) return 'urgent';
    if (key.indexOf('RETURNED') >= 0 || key.indexOf('REVIEW') >= 0) return 'review';
    if (key.indexOf('DUE') >= 0) return 'due';
    return 'normal';
  }
  function alertScore(type) {
    var tone = alertTone(type);
    return tone === 'urgent' ? 0 : tone === 'review' ? 1 : tone === 'due' ? 2 : 3;
  }
  function ordered(rows) {
    return (rows || []).slice().sort(function (a, b) {
      var score = alertScore(a.alert_type) - alertScore(b.alert_type);
      return score || new Date(b.created_at || 0) - new Date(a.created_at || 0);
    });
  }
  function dateText(value) {
    if (!value) return 'Time not recorded';
    try {
      return new Date(value).toLocaleString('en-GB', {
        timeZone:'Africa/Freetown', day:'2-digit', month:'short',
        year:'numeric', hour:'2-digit', minute:'2-digit'
      });
    } catch (_) { return String(value); }
  }
  function summaryCounts(rows) {
    var out = {overdue:0,due:0,review:0,total:(rows || []).length};
    (rows || []).forEach(function (row) {
      var tone = alertTone(row.alert_type);
      if (tone === 'urgent') out.overdue++;
      else if (tone === 'due') out.due++;
      else if (tone === 'review') out.review++;
    });
    return out;
  }
  function addStyle() {
    if ($('slfaWorkPrioritiesStyle')) return;
    var style = document.createElement('style');
    style.id = 'slfaWorkPrioritiesStyle';
    style.textContent = [
      '#'+ROOT_ID+'{margin:12px 0 18px;padding:15px;border:1px solid rgba(125,190,160,.32);border-radius:15px;background:linear-gradient(145deg,rgba(8,46,49,.42),rgba(8,26,42,.72));color:inherit}',
      '#'+ROOT_ID+' *{box-sizing:border-box}',
      '#'+ROOT_ID+' .wp-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}',
      '#'+ROOT_ID+' .wp-kicker{display:block;font-size:9px;font-weight:850;letter-spacing:1.4px;color:#82cbaa}',
      '#'+ROOT_ID+' h2{margin:4px 0 4px;font-size:17px}',
      '#'+ROOT_ID+' .wp-intro{margin:0;color:rgba(235,245,250,.72);font-size:11px;line-height:1.5}',
      '#'+ROOT_ID+' .wp-refresh{min-height:38px;padding:8px 12px;border:1px solid rgba(190,220,205,.38);border-radius:9px;background:transparent;color:inherit;font-size:11px;font-weight:750}',
      '#'+ROOT_ID+' .wp-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:14px 0}',
      '#'+ROOT_ID+' .wp-metric{min-width:0;padding:10px;border:1px solid rgba(190,220,205,.18);border-radius:10px;background:rgba(0,0,0,.13)}',
      '#'+ROOT_ID+' .wp-metric span{display:block;font-size:9px;font-weight:750;color:rgba(235,245,250,.68)}',
      '#'+ROOT_ID+' .wp-metric strong{display:block;margin-top:4px;font-size:22px;font-variant-numeric:tabular-nums}',
      '#'+ROOT_ID+' .wp-section{margin-top:13px;padding-top:12px;border-top:1px solid rgba(190,220,205,.18)}',
      '#'+ROOT_ID+' .wp-section-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}',
      '#'+ROOT_ID+' h3{margin:0;font-size:12px;font-weight:800}',
      '#'+ROOT_ID+' .wp-section-note{margin:4px 0 0;font-size:10px;line-height:1.45;color:rgba(235,245,250,.62)}',
      '#'+ROOT_ID+' .wp-list{display:grid;gap:7px;margin-top:9px}',
      '#'+ROOT_ID+' .wp-item{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:10px;padding:10px;border:1px solid rgba(190,220,205,.18);border-radius:10px;background:rgba(0,0,0,.13)}',
      '#'+ROOT_ID+' .wp-item-main{min-width:0}',
      '#'+ROOT_ID+' .wp-item-title{display:flex;align-items:center;gap:7px;flex-wrap:wrap;font-size:11px;font-weight:800}',
      '#'+ROOT_ID+' .wp-item small{display:block;margin-top:4px;font-size:10px;line-height:1.5;color:rgba(235,245,250,.7);overflow-wrap:anywhere}',
      '#'+ROOT_ID+' .wp-badge{display:inline-flex;align-items:center;padding:3px 6px;border-radius:6px;font-size:8px;font-weight:900;letter-spacing:.04em}',
      '#'+ROOT_ID+' .wp-badge.urgent{background:rgba(190,65,65,.2);color:#ffb5ad}',
      '#'+ROOT_ID+' .wp-badge.review{background:rgba(192,143,57,.2);color:#f2d38e}',
      '#'+ROOT_ID+' .wp-badge.due{background:rgba(59,139,199,.2);color:#a9d8f8}',
      '#'+ROOT_ID+' .wp-badge.normal{background:rgba(125,190,160,.17);color:#b4e6ca}',
      '#'+ROOT_ID+' .wp-actions{display:flex;gap:6px;flex-wrap:wrap}',
      '#'+ROOT_ID+' .wp-actions button{min-height:36px;padding:7px 10px;border:1px solid rgba(190,220,205,.35);border-radius:8px;background:transparent;color:inherit;font-size:10px;font-weight:800}',
      '#'+ROOT_ID+' .wp-actions button:disabled{opacity:.5;cursor:not-allowed}',
      '#'+ROOT_ID+' .wp-status,#'+ROOT_ID+' .wp-empty{margin:8px 0 0;padding:8px 0;font-size:10px;line-height:1.5;color:rgba(235,245,250,.68)}',
      '#'+ROOT_ID+' .wp-empty{padding:10px;border:1px dashed rgba(190,220,205,.25);border-radius:9px}',
      '#'+ROOT_ID+' .wp-total{display:inline-flex;align-items:center;justify-content:center;min-width:23px;height:23px;padding:0 7px;border-radius:20px;background:#ccefdc;color:#125b3b;font-size:10px;font-weight:900}',
      'html[data-theme="light"] #'+ROOT_ID+'{background:#f3faf6;border-color:#cddfd5;color:#173629}',
      'html[data-theme="light"] #'+ROOT_ID+' .wp-intro,html[data-theme="light"] #'+ROOT_ID+' .wp-section-note,html[data-theme="light"] #'+ROOT_ID+' .wp-item small,html[data-theme="light"] #'+ROOT_ID+' .wp-status,html[data-theme="light"] #'+ROOT_ID+' .wp-empty{color:#596f65}',
      'html[data-theme="light"] #'+ROOT_ID+' .wp-metric{background:#fff;border-color:#d8e5dc}',
      'html[data-theme="light"] #'+ROOT_ID+' .wp-metric span{color:#5c7065}',
      'html[data-theme="light"] #'+ROOT_ID+' .wp-item{background:#fff;border-color:#d6e4da}',
      'html[data-theme="light"] #'+ROOT_ID+' .wp-badge.urgent{color:#9c2424;background:#fdeaea}',
      'html[data-theme="light"] #'+ROOT_ID+' .wp-badge.review{color:#7e5b0a;background:#fff2cf}',
      'html[data-theme="light"] #'+ROOT_ID+' .wp-badge.due{color:#155d8e;background:#e4f3ff}',
      'html[data-theme="light"] #'+ROOT_ID+' .wp-badge.normal{color:#17633f;background:#e5f4eb}',
      '@media(max-width:650px){#'+ROOT_ID+' .wp-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}#'+ROOT_ID+' .wp-item{grid-template-columns:1fr}#'+ROOT_ID+' .wp-actions button{min-height:42px}}',
      '@media(prefers-reduced-motion:reduce){#'+ROOT_ID+' *{scroll-behavior:auto!important;transition:none!important}}'
    ].join('');
    document.head.appendChild(style);
  }
  function isPanelReady() {
    return !!$('whoRole') && roleAllowed();
  }
  function ensurePanel() {
    var target = $('roleTools');
    if (!target || !isPanelReady()) return null;
    addStyle();
    var panel = $(ROOT_ID);
    if (!panel) {
      panel = document.createElement('section');
      panel.id = ROOT_ID;
      panel.setAttribute('aria-labelledby','slfaWorkPrioritiesTitle');
      panel.innerHTML =
        '<div class="wp-head"><div><span class="wp-kicker">SLFA · LIVE OPERATIONAL WORK</span><h2 id="slfaWorkPrioritiesTitle">Today’s priorities</h2><p class="wp-intro">Overdue items appear first, followed by upcoming deadlines and work awaiting review. Counts are drawn from the existing scheduled alert records; the League Authority can also see outstanding alerts assigned to other officials.</p></div><button type="button" class="wp-refresh" id="slfaWpRefresh">Refresh priorities</button></div>' +
        '<div class="wp-metrics">' +
          '<article class="wp-metric"><span>Unread · latest 15</span><strong id="slfaWpMyUnread">—</strong></article>' +
          '<article class="wp-metric"><span>Overdue / urgent</span><strong id="slfaWpOverdue">—</strong></article>' +
          '<article class="wp-metric"><span>Due soon</span><strong id="slfaWpDue">—</strong></article>' +
          '<article class="wp-metric"><span>Needs review</span><strong id="slfaWpReview">—</strong></article>' +
        '</div>' +
        '<section class="wp-section"><div class="wp-section-head"><h3>Your alerts</h3><span class="wp-total" id="slfaWpMyTotal">0</span></div><p class="wp-section-note">The latest alerts addressed to your account. Open an alert to mark it read and continue to the relevant staff workspace.</p><div class="wp-list" id="slfaWpMyList"></div><div class="wp-status" id="slfaWpMyStatus" role="status" aria-live="polite">Loading your alerts…</div></section>' +
        '<section class="wp-section" id="slfaWpTeamSection" hidden><div class="wp-section-head"><h3>Outstanding across officials</h3><span class="wp-total" id="slfaWpTeamTotal">0</span></div><p class="wp-section-note">For the single Super Admin / League Administrator authority. This queue helps identify officials who need follow-up; it does not change their records or permissions.</p><div class="wp-list" id="slfaWpTeamList"></div><div class="wp-status" id="slfaWpTeamStatus" role="status" aria-live="polite">Loading official alerts…</div></section>' +
        '<div class="wp-status" id="slfaWpUpdated" aria-live="polite"></div>';
      target.insertBefore(panel, target.firstChild);
      $('slfaWpRefresh').addEventListener('click', refreshAll);
    }
    $('slfaWpTeamSection').hidden = !isSuperAdmin();
    if (isSuperAdmin()) {
      var metricLabels = panel.querySelectorAll('.wp-metric span');
      if (metricLabels[1]) metricLabels[1].textContent = 'Overdue / urgent · staff';
      if (metricLabels[2]) metricLabels[2].textContent = 'Due soon · staff';
      if (metricLabels[3]) metricLabels[3].textContent = 'Needs review · staff';
    }
    return panel;
  }
  function renderSelf() {
    var rows = ordered(selfRows);
    var counts = summaryCounts(rows);
    var unread = rows.filter(function (row) { return !row.read_at; }).length;
    $('slfaWpMyUnread').textContent = String(unread);
    $('slfaWpOverdue').textContent = String(counts.overdue);
    $('slfaWpDue').textContent = String(counts.due);
    $('slfaWpReview').textContent = String(counts.review);
    $('slfaWpMyTotal').textContent = String(rows.length);
    var list = $('slfaWpMyList');
    list.innerHTML = rows.length ? rows.map(function (row) {
      var tone = alertTone(row.alert_type);
      var actionLabel = row.read_at ? 'Open workspace' : 'Open & mark read';
      var resend = row.read_at ? '<button type="button" data-wp-resend="' + esc(row.id) + '">Resend to myself</button>' : '';
      return '<article class="wp-item ' + (!row.read_at ? 'unread' : '') + '">' +
        '<div class="wp-item-main"><div class="wp-item-title"><span class="wp-badge ' + tone + '">' + esc(alertLabel(row.alert_type)) + '</span>' + esc(row.title) + '</div>' +
        '<small>' + esc(row.body) + '<br>' + esc(dateText(row.created_at)) + '</small></div>' +
        '<div class="wp-actions"><button type="button" data-wp-open="' + esc(row.action_url) + '" data-wp-id="' + esc(row.id) + '">' + actionLabel + '</button>' + resend + '</div></article>';
    }).join('') : '<p class="wp-empty">No match-operation alerts are waiting for you. Your role-specific task cards remain available below.</p>';
    $('slfaWpMyStatus').textContent = rows.length ? (unread + ' unread in the latest ' + rows.length + ' alerts.') : 'No alerts for this account.';
    list.querySelectorAll('[data-wp-open]').forEach(function (button) {
      button.addEventListener('click', async function () {
        var id = button.getAttribute('data-wp-id');
        button.disabled = true;
        try {
          if (!button.textContent.toLowerCase().includes('open workspace')) {
            var update = await db.from('match_ops_notifications')
              .update({read_at:new Date().toISOString()})
              .eq('id',id).eq('recipient_user_id',uid);
            if (update.error) throw update.error;
          }
          window.location.href = safeUrl(button.getAttribute('data-wp-open'));
        } catch (error) {
          button.disabled = false;
          $('slfaWpMyStatus').textContent = 'Could not update this alert: ' + (error.message || 'Try again.');
        }
      });
    });
    list.querySelectorAll('[data-wp-resend]').forEach(function (button) {
      button.addEventListener('click', async function () {
        button.disabled = true; button.textContent = 'Resending…';
        try {
          var result = await db.rpc('resend_match_ops_notification',{p_notification_id:button.getAttribute('data-wp-resend')});
          if (result.error) throw result.error;
          $('slfaWpMyStatus').textContent = 'Alert restored to your unread queue.';
          await loadSelf();
        } catch (error) {
          button.disabled = false; button.textContent = 'Resend to myself';
          $('slfaWpMyStatus').textContent = 'Could not resend this alert: ' + (error.message || 'Try again.');
        }
      });
    });
  }
  function renderTeam() {
    var rows = ordered(teamRows.filter(function (row) { return String(row.recipient_user_id) !== String(uid); }));
    var counts = summaryCounts(rows);
    $('slfaWpTeamTotal').textContent = String(rows.length);
    if (isSuperAdmin()) {
      $('slfaWpOverdue').textContent = String(counts.overdue);
      $('slfaWpDue').textContent = String(counts.due);
      $('slfaWpReview').textContent = String(counts.review);
    }
    var list = $('slfaWpTeamList');
    list.innerHTML = rows.length ? rows.slice(0,40).map(function (row) {
      var tone = alertTone(row.alert_type);
      var role = String(row.recipient_role || '').replace(/_/g,' ');
      var fixture = row.home_team && row.away_team ? row.home_team + ' v ' + row.away_team : 'Match record';
      return '<article class="wp-item"><div class="wp-item-main"><div class="wp-item-title"><span class="wp-badge ' + tone + '">' + esc(alertLabel(row.alert_type)) + '</span>' + esc(row.title) + '</div>' +
        '<small>' + esc(row.recipient_name || 'Assigned official') + ' · ' + esc(role) + ' · ' + esc(fixture) + '<br>' + esc(row.body) + '<br>' + esc(dateText(row.created_at)) + '</small></div>' +
        '<div class="wp-actions"><button type="button" data-wp-admin-resend="' + esc(row.id) + '">Resend alert</button></div></article>';
    }).join('') : '<p class="wp-empty">No outstanding match-operation alerts across other officials.</p>';
    $('slfaWpTeamStatus').textContent = rows.length ? (rows.length + ' outstanding alerts across other officials; showing up to 40, ordered by urgency.') : 'No outstanding alerts for other officials.';
    list.querySelectorAll('[data-wp-admin-resend]').forEach(function (button) {
      button.addEventListener('click', async function () {
        button.disabled = true; button.textContent = 'Resending…';
        try {
          var result = await db.rpc('resend_match_ops_notification',{p_notification_id:button.getAttribute('data-wp-admin-resend')});
          if (result.error) throw result.error;
          $('slfaWpTeamStatus').textContent = 'Alert resent to the assigned official.';
          await loadTeam();
        } catch (error) {
          button.disabled = false; button.textContent = 'Resend alert';
          $('slfaWpTeamStatus').textContent = 'Could not resend this alert: ' + (error.message || 'Try again.');
        }
      });
    });
  }
  async function loadSelf() {
    if (loadingSelf) return;
    if (!ensurePanel()) return;
    loadingSelf = true;
    var status = $('slfaWpMyStatus');
    try {
      var auth = await db.auth.getUser();
      if (auth.error) throw auth.error;
      uid = auth.data && auth.data.user ? auth.data.user.id : null;
      if (!uid) throw new Error('Sign in to view your operational alerts.');
      var result = await db.from('match_ops_notifications')
        .select('id,match_id,alert_type,title,body,action_url,read_at,created_at')
        .eq('recipient_user_id',uid)
        .order('created_at',{ascending:false})
        .limit(15);
      if (result.error) throw result.error;
      selfRows = result.data || [];
      renderSelf();
      if (status) status.textContent = selfRows.length ? status.textContent : 'No alerts for this account.';
    } catch (error) {
      if (status) status.textContent = 'Your operational alerts are temporarily unavailable: ' + (error.message || 'Check your connection.');
      $('slfaWpMyList').innerHTML = '<p class="wp-empty">Alert status could not be verified. Use the task dashboard below and refresh the alerts when connected.</p>';
    } finally {
      loadingSelf = false;
    }
  }
  async function loadTeam() {
    if (!isSuperAdmin() || loadingTeam || !ensurePanel()) return;
    loadingTeam = true;
    var status = $('slfaWpTeamStatus');
    try {
      var result = await db.rpc('list_match_ops_notifications_admin');
      if (result.error) throw result.error;
      teamRows = result.data || [];
      renderTeam();
    } catch (error) {
      teamRows = [];
      if (status) status.textContent = 'Outstanding alerts across officials could not be loaded: ' + (error.message || 'Check your connection.');
      $('slfaWpTeamList').innerHTML = '<p class="wp-empty">Team-wide alert status is unavailable. The Matchday Operations Command Centre below provides the detailed compliance register.</p>';
    } finally {
      loadingTeam = false;
    }
  }
  async function refreshAll() {
    var button = $('slfaWpRefresh');
    if (button) { button.disabled = true; button.textContent = 'Refreshing…'; }
    await Promise.all([loadSelf(), loadTeam()]);
    lastUpdated = new Date();
    var updated = $('slfaWpUpdated');
    if (updated) updated.textContent = 'Last refreshed ' + dateText(lastUpdated) + '. The database alert generator runs on its scheduled cycle.';
    if (button) { button.disabled = false; button.textContent = 'Refresh priorities'; }
  }
  function subscribe() {
    if (!db.channel || !uid) return;
    if (channel) { try { db.removeChannel(channel); } catch (_) {} channel = null; }
    channel = db.channel('slfa-work-priorities-' + uid)
      .on('postgres_changes',{event:'*',schema:'public',table:'match_ops_notifications',filter:'recipient_user_id=eq.' + uid},function () {
        window.clearTimeout(refreshTimer);
        refreshTimer = window.setTimeout(refreshAll,250);
      }).subscribe();
  }
  function start() {
    ensurePanel();
    if (observer || !document.body) return;
    observer = new MutationObserver(function () {
      var existed = !!$(ROOT_ID);
      var panel = ensurePanel();
      if (panel && !existed) refreshAll();
    });
    observer.observe(document.body,{childList:true,subtree:true,characterData:true});
    if (db.auth && db.auth.onAuthStateChange) {
      db.auth.onAuthStateChange(function () {
        uid = null;
        window.setTimeout(async function () { await refreshAll(); subscribe(); },0);
      });
    }
    refreshAll().then(subscribe);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',start);
  else start();
})();
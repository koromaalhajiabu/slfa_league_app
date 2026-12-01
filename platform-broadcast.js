/* SLFA platform-wide in-app announcements and administrator broadcast centre.
   Supabase RLS and publish_platform_broadcast() are the authority; browser role checks
   only decide which controls to display. Public supporters receive web push through the
   existing league_alerts queue when they have enabled ANNOUNCEMENTS alerts. */
(function () {
  'use strict';
  var db = window.slfaDb;
  if (!db || !db.auth) return;

  var ROOT_ID = 'slfaPlatformBroadcastCentre';
  var uid = null;
  var profile = null;
  var realtimeChannel = null;
  var loading = false;
  var observer = null;

  function $(id) { return document.getElementById(id); }
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
    });
  }
  function isAdmin() {
    return !!profile && ['DEVELOPER','SUPER_ADMIN','LEAGUE_ADMIN'].indexOf(String(profile.system_role || '').toUpperCase()) >= 0;
  }
  function safeLocalPath(value) {
    var raw = String(value || './index.html').trim();
    if (!raw || raw.indexOf('//') === 0 || /^[a-z][a-z0-9+.-]*:/i.test(raw)) return './index.html';
    try {
      var target = new URL(raw, window.location.href);
      if (target.origin !== window.location.origin) return './index.html';
      return target.href;
    } catch (_) {
      return './index.html';
    }
  }
  function dateLabel(value) {
    try {
      return new Date(value).toLocaleString('en-GB', {timeZone:'Africa/Freetown', dateStyle:'medium', timeStyle:'short'});
    } catch (_) { return ''; }
  }
  function style() {
    if ($('slfaPlatformBroadcastStyle')) return;
    var node = document.createElement('style');
    node.id = 'slfaPlatformBroadcastStyle';
    node.textContent = [
      '#'+ROOT_ID+'{margin:14px 0;padding:15px;border:1px solid rgba(125,190,160,.28);border-radius:14px;background:rgba(7,35,46,.34);color:inherit}',
      '#'+ROOT_ID+' *{box-sizing:border-box}',
      '#'+ROOT_ID+' .pbc-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}',
      '#'+ROOT_ID+' .pbc-head h2{margin:0;font-size:14px}',
      '#'+ROOT_ID+' .pbc-muted{font-size:10px;line-height:1.55;opacity:.78}',
      '#'+ROOT_ID+' .pbc-form{display:grid;gap:8px;margin:12px 0;padding:12px;border:1px solid rgba(190,220,205,.18);border-radius:11px;background:rgba(0,0,0,.12)}',
      '#'+ROOT_ID+' label{display:block;font-size:10px;font-weight:800;margin:3px 0}',
      '#'+ROOT_ID+' input,#'+ROOT_ID+' textarea,#'+ROOT_ID+' select{width:100%;max-width:100%;padding:9px;border:1px solid rgba(190,220,205,.3);border-radius:8px;background:rgba(0,0,0,.2);color:inherit;font:inherit;font-size:12px}',
      '#'+ROOT_ID+' textarea{min-height:90px;resize:vertical}',
      '#'+ROOT_ID+' .pbc-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}',
      '#'+ROOT_ID+' button{border:1px solid rgba(190,220,205,.35);border-radius:8px;padding:8px 11px;background:rgba(255,255,255,.06);color:inherit;font-size:10px;font-weight:800}',
      '#'+ROOT_ID+' button.primary{background:#bdebd1;color:#103d2c;border-color:#bdebd1}',
      '#'+ROOT_ID+' button:disabled{opacity:.55;cursor:wait}',
      '#'+ROOT_ID+' .pbc-status{min-height:16px;margin:7px 0;font-size:10px;line-height:1.5}',
      '#'+ROOT_ID+' .pbc-section-title{margin:15px 0 7px;font-size:12px}',
      '#'+ROOT_ID+' .pbc-list{display:grid;gap:7px}',
      '#'+ROOT_ID+' .pbc-item{padding:10px;border:1px solid rgba(190,220,205,.18);border-radius:9px;background:rgba(0,0,0,.1)}',
      '#'+ROOT_ID+' .pbc-item.unread{border-left:3px solid #9ad9b3}',
      '#'+ROOT_ID+' .pbc-item strong{display:block;font-size:11px}',
      '#'+ROOT_ID+' .pbc-item p{margin:4px 0;font-size:10px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}',
      '#'+ROOT_ID+' .pbc-item small{font-size:9px;opacity:.72}',
      '#'+ROOT_ID+' .pbc-item .pbc-actions{margin-top:7px}',
      '#'+ROOT_ID+' .pbc-empty{padding:8px 0;font-size:10px;opacity:.72}',
      '#'+ROOT_ID+' .pbc-status-pill{display:inline-block;padding:3px 6px;border-radius:20px;background:rgba(160,210,185,.16);font-size:9px;font-weight:800}',
      '@media(max-width:560px){#'+ROOT_ID+'{padding:11px}#'+ROOT_ID+' .pbc-actions button{min-height:36px}}'
    ].join('');
    document.head.appendChild(node);
  }
  function mount() {
    var target = $('roleTools') || $('signedIn');
    if (!target || !profile || String(profile.status).toLowerCase() !== 'active') return null;
    style();
    var root = $(ROOT_ID);
    if (!root) {
      root = document.createElement('section');
      root.id = ROOT_ID;
      root.setAttribute('aria-label', 'SLFA platform notifications');
      root.innerHTML =
        '<div class="pbc-head"><h2>Platform Notifications</h2><span class="pbc-status-pill" id="pbcUnread">0 unread</span></div>' +
        '<p class="pbc-muted">Official SLFA announcements appear here for your account. New alerts refresh automatically while you are signed in.</p>' +
        (isAdmin() ? (
          '<h3 class="pbc-section-title">Broadcast Centre</h3>' +
          '<form class="pbc-form" id="pbcForm">' +
            '<div><label for="pbcTitle">Notification title</label><input id="pbcTitle" maxlength="120" required placeholder="e.g. Official fixture announcement"></div>' +
            '<div><label for="pbcBody">Message</label><textarea id="pbcBody" maxlength="2000" required placeholder="Write the official announcement..."></textarea><div class="pbc-muted">Maximum 2,000 characters.</div></div>' +
            '<div><label for="pbcAudience">Recipients</label><select id="pbcAudience">' +
              '<option value="ALL">All active platform accounts and all subscribed fan devices</option>' +
              '<option value="SUPER_ADMIN">Super Admins</option>' +
              '<option value="REFEREE">Referees</option>' +
              '<option value="MATCH_COMMISSIONER">Match Commissioners</option>' +
              '<option value="TEAM_OFFICIAL">Club Team Officials</option>' +
              '<option value="MATCH_DATA_OPERATOR">Match Data Operators</option>' +
              '<option value="MEDIA_OFFICER">Media Officers</option>' +
              '<option value="DISCIPLINARY_OFFICER">Disciplinary Officers</option>' +
            '</select><div class="pbc-muted">Role targeting affects in-app staff delivery. Web-push announcements go to devices subscribed to the ANNOUNCEMENTS category.</div></div>' +
            '<div><label for="pbcUrl">Open this page when the notification is tapped (optional)</label><input id="pbcUrl" maxlength="300" value="./index.html" placeholder="./index.html"></div>' +
            '<div class="pbc-actions"><button class="primary" id="pbcSend" type="submit">Publish notification</button><button type="button" id="pbcRefresh">Refresh history</button></div>' +
          '</form>' +
          '<div class="pbc-status" id="pbcSendStatus" role="status" aria-live="polite"></div>' +
          '<h3 class="pbc-section-title">Broadcast delivery history</h3><div class="pbc-list" id="pbcHistory"><div class="pbc-empty">Loading delivery history…</div></div>'
        ) : '') +
        '<h3 class="pbc-section-title">Your notifications</h3><div class="pbc-list" id="pbcInbox"><div class="pbc-empty">Loading notifications…</div></div>';
      target.appendChild(root);
      if (isAdmin()) {
        $('pbcForm').addEventListener('submit', publish);
        $('pbcRefresh').addEventListener('click', loadAll);
      }
    }
    return root;
  }
  async function loadInbox() {
    if (!uid || !profile) return;
    var list = $('pbcInbox');
    if (!list) return;
    try {
      var delivery = await db.from('platform_broadcast_recipients')
        .select('broadcast_id,read_at,delivered_at')
        .eq('recipient_user_id', uid)
        .order('delivered_at', {ascending:false})
        .limit(20);
      if (delivery.error) throw delivery.error;
      var rows = delivery.data || [];
      if (!rows.length) {
        list.innerHTML = '<div class="pbc-empty">No platform announcements yet.</div>';
        $('pbcUnread').textContent = '0 unread';
        return;
      }
      var ids = rows.map(function (r) { return r.broadcast_id; });
      var messages = await db.from('platform_broadcasts')
        .select('id,title,body,action_url,created_at,audience_role')
        .in('id', ids);
      if (messages.error) throw messages.error;
      var byId = {};
      (messages.data || []).forEach(function (m) { byId[m.id] = m; });
      var unread = rows.filter(function (r) { return !r.read_at; }).length;
      $('pbcUnread').textContent = unread + ' unread';
      list.innerHTML = rows.map(function (r) {
        var m = byId[r.broadcast_id];
        if (!m) return '';
        return '<article class="pbc-item '+(!r.read_at?'unread':'')+'">' +
          '<strong>'+esc(m.title)+'</strong><p>'+esc(m.body)+'</p>' +
          '<small>'+esc(dateLabel(m.created_at))+'</small>' +
          '<div class="pbc-actions"><button type="button" data-pbc-open="'+esc(m.action_url)+'" data-pbc-id="'+esc(r.broadcast_id)+'">'+(r.read_at?'Open notification':'Open & mark read')+'</button></div>' +
        '</article>';
      }).join('') || '<div class="pbc-empty">No platform announcements yet.</div>';
      list.querySelectorAll('[data-pbc-open]').forEach(function (button) {
        button.addEventListener('click', async function () {
          button.disabled = true;
          try {
            var update = await db.from('platform_broadcast_recipients')
              .update({read_at:new Date().toISOString()})
              .eq('broadcast_id', button.getAttribute('data-pbc-id'))
              .eq('recipient_user_id', uid);
            if (update.error) throw update.error;
            window.location.assign(safeLocalPath(button.getAttribute('data-pbc-open')));
          } catch (error) {
            button.disabled = false;
            var inboxStatus = $('pbcSendStatus');
            if (inboxStatus) inboxStatus.textContent = 'Could not mark the notification as read: '+(error.message || 'Try again.');
          }
        });
      });
    } catch (error) {
      list.innerHTML = '<div class="pbc-empty">Notifications are temporarily unavailable: '+esc(error.message || 'Check your connection.')+'</div>';
    }
  }
  async function loadHistory() {
    if (!isAdmin() || !$('pbcHistory')) return;
    var list = $('pbcHistory');
    try {
      var result = await db.rpc('get_platform_broadcast_history');
      if (result.error) throw result.error;
      var rows = result.data || [];
      if (!rows.length) {
        list.innerHTML = '<div class="pbc-empty">No broadcasts have been published.</div>';
        return;
      }
      list.innerHTML = rows.map(function (r) {
        var pushStatus = String(r.push_status || 'UNKNOWN').replace(/_/g,' ');
        var pushDetail = r.push_status === 'SENT'
          ? (Number(r.push_delivered_count || 0)+' device(s) confirmed by the push service')
          : r.push_status === 'PENDING'
            ? 'Waiting for the scheduled push worker'
            : r.push_status === 'NO_RECIPIENTS'
              ? 'No subscribed devices opted in to announcements'
              : r.push_status === 'FAILED'
                ? 'Push delivery needs administrator review'
                : 'Push delivery status: '+pushStatus;
        return '<article class="pbc-item">' +
          '<strong>'+esc(r.title)+'</strong><p>'+esc(r.body)+'</p>' +
          '<small>'+esc(String(r.audience_role || 'ALL').replace(/_/g,' '))+' · '+esc(dateLabel(r.created_at))+'</small>' +
          '<div class="pbc-actions"><span class="pbc-status-pill">'+esc(r.recipient_count)+' in-app recipient(s)</span>' +
          '<span class="pbc-status-pill">'+esc(r.read_count)+' read</span>' +
          '<span class="pbc-status-pill">'+esc(pushStatus)+'</span></div>' +
          '<div class="pbc-muted">'+esc(pushDetail)+'</div>' +
        '</article>';
      }).join('');
    } catch (error) {
      list.innerHTML = '<div class="pbc-empty">Delivery history is temporarily unavailable: '+esc(error.message || 'Check your permissions.')+'</div>';
    }
  }
  async function publish(event) {
    event.preventDefault();
    var button = $('pbcSend'), status = $('pbcSendStatus');
    var title = $('pbcTitle').value.trim();
    var body = $('pbcBody').value.trim();
    var audience = $('pbcAudience').value;
    var actionUrl = $('pbcUrl').value.trim() || './index.html';
    if (title.length < 4 || !body) {
      status.textContent = 'Enter a title of at least 4 characters and a message.';
      return;
    }
    var audienceLabel = $('pbcAudience').options[$('pbcAudience').selectedIndex].text;
    if (!window.confirm('Publish this official notification to '+audienceLabel+'?')) return;
    button.disabled = true;
    button.textContent = 'Publishing…';
    status.textContent = 'Saving the in-app notification and queuing web-push delivery…';
    try {
      var result = await db.rpc('publish_platform_broadcast', {
        p_title:title,
        p_body:body,
        p_audience_role:audience,
        p_action_url:actionUrl
      });
      if (result.error) throw result.error;
      var data = result.data || {};
      status.textContent = 'Published. '+Number(data.in_app_recipients || 0)+' active account(s) received an in-app notification. Web-push delivery is queued for subscribed devices.';
      $('pbcTitle').value = '';
      $('pbcBody').value = '';
      await loadAll();
    } catch (error) {
      status.textContent = 'Notification was not published: '+(error.message || 'Check the connection and try again.');
    } finally {
      button.disabled = false;
      button.textContent = 'Publish notification';
    }
  }
  async function loadAll() {
    if (loading) return;
    loading = true;
    try {
      await Promise.all([loadInbox(), loadHistory()]);
    } finally {
      loading = false;
    }
  }
  async function initialise() {
    try {
      var auth = await db.auth.getUser();
      if (auth.error || !auth.data || !auth.data.user) return;
      uid = auth.data.user.id;
      var result = await db.from('user_profiles')
        .select('id,system_role,status,official_title')
        .eq('id', uid)
        .maybeSingle();
      if (result.error || !result.data || String(result.data.status).toLowerCase() !== 'active' ||
          String(result.data.system_role).toUpperCase() === 'NONE') return;
      profile = result.data;
      if (!mount()) return;
      await loadAll();
      if (realtimeChannel) {
        try { await db.removeChannel(realtimeChannel); } catch (_) {}
      }
      realtimeChannel = db.channel('slfa-platform-broadcasts-'+uid)
        .on('postgres_changes', {
          event:'INSERT',
          schema:'public',
          table:'platform_broadcast_recipients',
          filter:'recipient_user_id=eq.'+uid
        }, function () { loadAll(); })
        .subscribe();
    } catch (error) {
      console.warn('[SLFA platform notifications] Initialisation failed:', error);
    }
  }
  function start() {
    initialise();
    if (!observer && document.body) {
      observer = new MutationObserver(function () {
        if (profile && !$(ROOT_ID)) {
          if (mount()) loadAll();
        }
      });
      observer.observe(document.body, {childList:true,subtree:true});
    }
    if (db.auth.onAuthStateChange) {
      db.auth.onAuthStateChange(function () {
        uid = null;
        profile = null;
        if (realtimeChannel) { try { db.removeChannel(realtimeChannel); } catch (_) {} realtimeChannel = null; }
        window.setTimeout(initialise, 0);
      });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();

(function () {
  'use strict';
  // Public fan polls: one vote per anonymous browser key; no account is required.
  var cfg = window.SLFA_CONFIG;
  if (!cfg || !window.supabase) return;
  var db = window.slfaDb || window.supabase.createClient(cfg.supabaseUrl, cfg.supabasePublishableKey, {
    auth: { persistSession: true, autoRefreshToken: true }
  });
  var root = document.getElementById('pollsPublic');
  if (!root) return;

  var VOTER_KEY_STORAGE = 'slfa_poll_voter_key';
  var LEGACY_TOKEN = /^pv_[0-9a-f]{48}$/;
  var CURRENT_TOKEN = /^pv2_[0-9a-f]{64}$/;

  function voterKey() {
    try {
      var saved = window.localStorage.getItem(VOTER_KEY_STORAGE) || '';
      if (LEGACY_TOKEN.test(saved) || CURRENT_TOKEN.test(saved)) return saved;
      // New keys require a cryptographically secure random source. No Math.random fallback.
      if (!window.crypto || typeof window.crypto.getRandomValues !== 'function') return '';
      var bytes = new Uint8Array(32);
      window.crypto.getRandomValues(bytes);
      var key = 'pv2_';
      for (var i = 0; i < bytes.length; i++) key += ('0' + bytes[i].toString(16)).slice(-2);
      window.localStorage.setItem(VOTER_KEY_STORAGE, key);
      return key;
    } catch (e) {
      return '';
    }
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function groupByPoll(rows) {
    var polls = [], byId = {};
    (rows || []).forEach(function (r) {
      var poll = byId[r.poll_id];
      if (!poll) {
        poll = { poll_id: r.poll_id, question: r.question, options: [] };
        byId[r.poll_id] = poll;
        polls.push(poll);
      }
      poll.options.push({ option_id: r.option_id, label: r.label, votes: r.votes, already_voted: r.already_voted });
    });
    return polls;
  }

  function render() {
    var key = voterKey();
    if (!key) {
      root.innerHTML = '<div class="muted" role="status">Secure voting is unavailable in this browser. Update your browser or use a supported secure connection.</div>';
      return;
    }
    db.rpc('open_polls', { p_voter_key: key }).then(function (r) {
      if (r.error) { root.innerHTML = '<div class="muted">Polls are unavailable right now: ' + esc(r.error.message) + '</div>'; return; }
      var polls = groupByPoll(r.data || []);
      if (!polls.length) { root.innerHTML = '<div class="muted">No polls are open right now. Check back after the next matchday.</div>'; return; }
      root.innerHTML = polls.map(function (p) {
        var voted = p.options.some(function (o) { return o.already_voted; });
        var totalVotes = p.options.reduce(function (sum, o) { return sum + (Number(o.votes) || 0); }, 0);
        return '<article class="poll-card" data-poll="' + p.poll_id + '">' +
          '<h3>' + esc(p.question) + '</h3>' +
          '<div class="poll-options">' + p.options.map(function (o) {
            var pct = totalVotes > 0 ? Math.round((Number(o.votes) || 0) * 100 / totalVotes) : 0;
            if (voted) {
              return '<div class="poll-option poll-option-result' + (o.already_voted ? ' poll-option-mine' : '') + '">' +
                '<div class="poll-option-row"><span>' + esc(o.label) + (o.already_voted ? ' · your vote' : '') + '</span><span>' + pct + '%</span></div>' +
                '<div class="poll-bar"><span style="width:' + pct + '%"></span></div></div>';
            }
            return '<button type="button" class="poll-option poll-option-vote" data-option="' + o.option_id + '">' + esc(o.label) + '</button>';
          }).join('') + '</div>' +
          (voted ? '<div class="muted poll-total">' + totalVotes + (totalVotes === 1 ? ' vote' : ' votes') + ' so far</div>' : '') +
          '<div class="status poll-status" role="status"></div>' +
          '</article>';
      }).join('');
      root.querySelectorAll('.poll-option-vote').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var card = btn.closest('.poll-card');
          var statusEl = card.querySelector('.poll-status');
          card.querySelectorAll('.poll-option-vote').forEach(function (b) { b.disabled = true; });
          db.rpc('cast_poll_vote', { p_poll_id: Number(card.dataset.poll), p_option_id: Number(btn.dataset.option), p_voter_key: key }).then(function (res) {
            if (res.error) {
              statusEl.textContent = res.error.message || 'Could not record your vote.';
              card.querySelectorAll('.poll-option-vote').forEach(function (b) { b.disabled = false; });
              return;
            }
            render();
          });
        });
      });
    });
  }

  render();
})();

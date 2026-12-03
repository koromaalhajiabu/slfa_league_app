/* Shared official letterhead for SLFA matchday documents: the Electronic
   Team Sheet and the Match Commissioner Report. Presents the SLFA crest and
   the Sierra Leone coat of arms together with a flag-colour accent bar, so
   both forms read as official association documents rather than a plain
   web form. Exposes window.slfaOfficialLetterhead(opts) returning an HTML
   string; callers place it at the top of their own panel markup. */
(function () {
  'use strict';
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
    });
  }
  function ensureStyle() {
    if (document.getElementById('slfaLetterheadStyle')) return;
    var s = document.createElement('style');
    s.id = 'slfaLetterheadStyle';
    s.textContent = [
      '.slfa-letterhead{position:relative;display:flex;align-items:center;gap:14px;padding:16px 18px 18px;margin:-16px -16px 16px;border-radius:15px 15px 0 0;background:linear-gradient(180deg,rgba(11,107,58,.07),rgba(11,107,58,0) 70%);border-bottom:3px solid transparent;border-image:linear-gradient(90deg,#0b6b3a 0 33%,#e7ece8 33% 67%,#13456e 67% 100%) 1}',
      '.slfa-letterhead img{height:46px;width:auto;flex:none;display:block}',
      '.slfa-letterhead .slfa-lh-mid{flex:1;min-width:0;text-align:center}',
      '.slfa-letterhead .slfa-lh-org{font-size:9.5px;font-weight:800;letter-spacing:1.6px;color:#0b6b3a;text-transform:uppercase}',
      '.slfa-letterhead h1{font-size:15px;margin:3px 0 1px;font-family:Georgia,"Times New Roman",serif;letter-spacing:.2px}',
      '.slfa-letterhead .slfa-lh-sub{font-size:10.5px;color:var(--muted,#718096)}',
      '.slfa-letterhead .slfa-lh-ref{position:absolute;top:10px;right:16px;font-size:8.5px;font-weight:800;letter-spacing:.6px;color:#13456e;background:rgba(19,69,110,.08);padding:3px 8px;border-radius:999px;white-space:nowrap}',
      '@media(max-width:520px){.slfa-letterhead{flex-wrap:wrap;justify-content:center;text-align:center;padding-top:40px}.slfa-letterhead .slfa-lh-ref{top:8px;right:50%;transform:translateX(50%)}.slfa-letterhead img{height:38px}}'
    ].join('');
    document.head.appendChild(s);
  }
  function build(opts) {
    opts = opts || {};
    ensureStyle();
    var refTag = opts.referenceCode ? '<span class="slfa-lh-ref">REF '+esc(opts.referenceCode)+'</span>' : '';
    return '<div class="slfa-letterhead">' + refTag +
      '<img src="assets/official/slfa-crest.png" alt="Sierra Leone Football Association crest" width="46" height="46">' +
      '<div class="slfa-lh-mid"><div class="slfa-lh-org">Sierra Leone Football Association</div>' +
      '<h1>' + esc(opts.title || 'Official Matchday Document') + '</h1>' +
      (opts.subtitle ? '<div class="slfa-lh-sub">' + esc(opts.subtitle) + '</div>' : '') +
      '</div>' +
      '<img src="assets/official/sierra-leone-coat-of-arms.png" alt="Coat of arms of Sierra Leone" width="46" height="46">' +
      '</div>';
  }
  window.slfaOfficialLetterhead = build;
})();

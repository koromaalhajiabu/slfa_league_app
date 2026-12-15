// SLFA League App update coordinator.
// New versions are staged for the user; first-time installs activate automatically.
(function () {
  'use strict';
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;

  var registration = null;
  var registrationWatcherBound = false;
  var waitingWorker = null;
  var applyRequested = false;
  var dismissed = false;
  var banner = null;
  var applyButton = null;
  var laterButton = null;

  function createBanner() {
    if (banner) return;
    var style = document.createElement('style');
    style.textContent =
      '#slfa-update-banner{position:fixed;z-index:10080;left:14px;right:14px;bottom:calc(14px + env(safe-area-inset-bottom,0px));max-width:620px;margin:auto;padding:14px 15px;border:1px solid rgba(69,201,145,.38);border-radius:15px;background:#061f19;color:#f2f8f5;box-shadow:0 18px 48px rgba(0,0,0,.35);font:12px/1.5 system-ui,sans-serif;display:flex;align-items:center;justify-content:space-between;gap:13px}' +
      '#slfa-update-banner[hidden]{display:none}#slfa-update-banner strong{display:block;font-size:13px;margin-bottom:3px}#slfa-update-banner p{margin:0;color:#c5d8cf;max-width:355px}' +
      '#slfa-update-actions{display:flex;gap:7px;flex:0 0 auto}#slfa-update-actions button{min-height:38px;padding:8px 11px;border-radius:9px;font:800 11px system-ui;cursor:pointer}' +
      '#slfa-update-now{border:0;background:#42cc95;color:#062319}#slfa-update-later{border:1px solid rgba(255,255,255,.22);background:transparent;color:#f3f8f5}' +
      '@media(max-width:560px){#slfa-update-banner{align-items:stretch;flex-direction:column}#slfa-update-actions button{flex:1}}';
    document.head.appendChild(style);

    banner = document.createElement('section');
    banner.id = 'slfa-update-banner';
    banner.hidden = true;
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');

    var copy = document.createElement('div');
    var title = document.createElement('strong');
    title.textContent = 'A SLFA League App update is ready';
    var message = document.createElement('p');
    message.textContent = 'Save any unfinished work, then update now or continue with this version.';
    copy.append(title, message);

    var actions = document.createElement('div');
    actions.id = 'slfa-update-actions';
    applyButton = document.createElement('button');
    applyButton.id = 'slfa-update-now';
    applyButton.type = 'button';
    applyButton.textContent = 'Update now';
    laterButton = document.createElement('button');
    laterButton.id = 'slfa-update-later';
    laterButton.type = 'button';
    laterButton.textContent = 'Later';
    actions.append(applyButton, laterButton);
    banner.append(copy, actions);
    document.body.appendChild(banner);

    applyButton.addEventListener('click', function () {
      if (!waitingWorker) return;
      if (!window.confirm('Apply the SLFA League App update and reload now? Save any unfinished work first.')) return;
      applyRequested = true;
      applyButton.disabled = true;
      applyButton.textContent = 'Updating…';
      waitingWorker.postMessage({ type: 'KLT_SKIP_WAITING' });
    });
    laterButton.addEventListener('click', function () {
      dismissed = true;
      banner.hidden = true;
    });
  }

  function offerUpdate(worker) {
    if (dismissed || applyRequested) return;
    waitingWorker = worker || (registration && registration.waiting);
    if (!waitingWorker) return;
    createBanner();
    banner.hidden = false;
  }

  function activateFirstInstall(worker) {
    if (worker && !navigator.serviceWorker.controller) {
      worker.postMessage({ type: 'KLT_SKIP_WAITING' });
    }
  }

  async function checkForUpdate() {
    try {
      if (!registration) {
        registration = await navigator.serviceWorker.getRegistration(location.href);
      }
      if (!registration) return;

      if (!registrationWatcherBound) {
        registrationWatcherBound = true;
        registration.addEventListener('updatefound', function () {
        var installing = registration.installing;
        if (!installing) return;
        installing.addEventListener('statechange', function () {
          if (installing.state !== 'installed') return;
          if (navigator.serviceWorker.controller) offerUpdate(registration.waiting || installing);
          else activateFirstInstall(registration.waiting || installing);
        });
        });
      }

      if (registration.waiting) {
        if (navigator.serviceWorker.controller) offerUpdate(registration.waiting);
        else activateFirstInstall(registration.waiting);
      }
      await registration.update().catch(function () {});
      if (registration.waiting) {
        if (navigator.serviceWorker.controller) offerUpdate(registration.waiting);
        else activateFirstInstall(registration.waiting);
      }
    } catch (error) {
      console.warn('SLFA app update check failed:', error);
    }
  }

  navigator.serviceWorker.addEventListener('controllerchange', function () {
    if (applyRequested) location.reload();
  });

  navigator.serviceWorker.register('sw.js?v=259', { updateViaCache: 'none' })
    .then(function (reg) {
      registration = reg;
      checkForUpdate();
    })
    .catch(function (error) {
      console.warn('SLFA service worker registration failed:', error);
    });

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') checkForUpdate();
  });
  window.setInterval(function () {
    if (document.visibilityState === 'visible') checkForUpdate();
  }, 5 * 60 * 1000);
})();

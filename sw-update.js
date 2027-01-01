// SLFA League App automatic update coordinator.
// A new version installs in the background. Once every shell asset is cached,
// the new worker activates and controlled pages refresh automatically.
(function () {
  'use strict';
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;

  var registration = null;
  var hasController = Boolean(navigator.serviceWorker.controller);
  var reloadPending = false;
  var reloadStarted = false;

  function reloadWhenVisible() {
    if (!reloadPending || reloadStarted || document.visibilityState !== 'visible') return;
    reloadStarted = true;
    window.location.reload();
  }

  function onControllerChange() {
    // Do not reload a first visit merely because its first service worker took control.
    if (!hasController) {
      hasController = true;
      return;
    }
    reloadPending = true;
    reloadWhenVisible();
  }

  function activateWaitingWorker() {
    if (registration && registration.waiting) {
      // Compatibility for a worker that was waiting from an earlier app version.
      registration.waiting.postMessage({ type: 'KLT_SKIP_WAITING' });
    }
  }

  async function checkForUpdate() {
    try {
      if (!registration) {
        registration = await navigator.serviceWorker.getRegistration(location.href);
      }
      if (!registration) return;

      activateWaitingWorker();
      await registration.update().catch(function () {});
      activateWaitingWorker();
    } catch (error) {
      console.warn('SLFA automatic update check failed:', error);
    }
  }

  navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') {
      reloadWhenVisible();
      checkForUpdate();
    }
  });
  window.addEventListener('focus', checkForUpdate);

  navigator.serviceWorker.register('sw.js?v=264', { updateViaCache: 'none' })
    .then(function (reg) {
      registration = reg;
      checkForUpdate();
    })
    .catch(function (error) {
      console.warn('SLFA service worker registration failed:', error);
    });

  window.setInterval(function () {
    if (document.visibilityState === 'visible') checkForUpdate();
  }, 5 * 60 * 1000);
})();

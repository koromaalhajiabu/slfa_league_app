// SLFA League App automatic update checker.
// The service worker activates only after caching the full app shell and
// refreshes existing app windows itself, including windows running older code.
(function () {
  'use strict';
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;

  var registration = null;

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

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') checkForUpdate();
  });
  window.addEventListener('focus', checkForUpdate);

  navigator.serviceWorker.register('sw.js?v=265', { updateViaCache: 'none' })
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

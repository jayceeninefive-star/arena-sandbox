// PWA: register the offline service worker on real web origins (not in the Android app, not on file://).
(function () {
  const web = /^https?:$/.test(location.protocol) && location.host !== 'appassets.androidplatform.net';
  if (web && 'serviceWorker' in navigator) window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => { }); });
  // iOS: block pinch / double-tap zoom and rubber-band scrolling on the game surface (inputs and scrollable screens keep working)
  document.addEventListener('gesturestart', e => e.preventDefault(), { passive: false });
  document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', e => { if (e.touches.length > 1 || !e.target.closest('.screen')) e.preventDefault(); }, { passive: false });
})();

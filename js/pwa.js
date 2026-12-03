// PWA: register the offline service worker on real web origins (not in the Android app, not on file://).
(function () {
  const web = /^https?:$/.test(location.protocol) && location.host !== 'appassets.androidplatform.net';
  if (web && 'serviceWorker' in navigator) window.addEventListener('load', () => { const had = !!navigator.serviceWorker.controller; let rl = false; navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !rl) { rl = true; location.reload(); } }); /* a new deploy's worker took over: reload once so the page runs the new build, not the cached one */ navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => { try { r.update(); } catch (e) { } }).catch(() => { }); });
  // iOS: block pinch / double-tap zoom and rubber-band scrolling on the game surface (inputs and scrollable screens keep working)
  document.addEventListener('gesturestart', e => e.preventDefault(), { passive: false });
  document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', e => { if (e.touches.length > 1 || !e.target.closest('.screen')) e.preventDefault(); }, { passive: false });
  // iOS Safari (not yet on the Home Screen): one small, dismissible tip so it opens full screen like an app
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches);
  let seen = false; try { seen = localStorage.getItem('arena.a2hs.v1') === '1'; } catch (e) { }
  if (web && ios && !standalone && !seen) window.addEventListener('load', () => {
    const d = document.createElement('div'); d.id = 'a2hs';
    d.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:99;padding:10px 40px 10px 14px;border-radius:10px;background:#11161cf2;color:#e8edf2;font:600 14px/1.35 system-ui,sans-serif;border:1px solid #ffffff22;max-width:480px;margin:0 auto';
    d.textContent = 'Play full screen: tap Share, then Add to Home Screen.';
    const x = document.createElement('button'); x.textContent = '\u00d7'; x.setAttribute('aria-label', 'Close');
    x.style.cssText = 'position:absolute;right:6px;top:4px;width:32px;height:32px;border:0;background:none;color:#e8edf2;font-size:22px';
    x.onclick = () => { d.remove(); try { localStorage.setItem('arena.a2hs.v1', '1'); } catch (e) { } };
    d.appendChild(x); document.body.appendChild(d);
  });
})();

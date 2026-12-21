// Se carga antes que el CSS para que la página no parpadee con el tema equivocado.
(function () {
  var system = matchMedia('(prefers-color-scheme: light)');
  function chosen() { try { return localStorage.getItem('neco-theme') || 'dark'; } catch (e) { return 'dark'; } }
  function paint() {
    var t = chosen();
    var theme = t === 'auto' ? (system.matches ? 'light' : 'dark') : t;
    if (document.documentElement.dataset.theme === theme) return;
    document.documentElement.dataset.theme = theme;
    dispatchEvent(new CustomEvent('neco-theme', { detail: theme }));
  }
  /** 'dark', 'light' o 'auto' (el del sistema). */
  window.necoTheme = { get: chosen, set: function (t) { try { localStorage.setItem('neco-theme', t); } catch (e) { /* navegación privada */ } paint(); } };
  system.addEventListener('change', paint);
  addEventListener('storage', function (e) { if (e.key === 'neco-theme') paint(); });
  paint();
})();

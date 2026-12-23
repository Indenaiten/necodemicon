// Se carga antes que el CSS para que la página no parpadee con el tema (claro u oscuro) ni con los colores equivocados.
(function () {
  var system = matchMedia('(prefers-color-scheme: light)');
  function chosen() { try { return localStorage.getItem('neco-theme') || 'dark'; } catch (e) { return 'dark'; } }
  function paint() {
    var t = chosen();
    var theme = t === 'auto' ? (system.matches ? 'light' : 'dark') : t;
    if (document.documentElement.dataset.theme === theme) return;
    document.documentElement.dataset.theme = theme;
    var bar = document.querySelector('meta[name=theme-color]'); // la barra del navegador del móvil, a juego
    if (bar) bar.content = theme === 'light' ? '#faf8fd' : '#150f1e';
    dispatchEvent(new CustomEvent('neco-theme', { detail: theme }));
  }
  // Los colores del tema elegido (Bosque, Océano, uno propio…) en un <style> que gana a app.css. Se guarda el CSS
  // aquí para pintarlo antes de que llegue la respuesta del servidor; preview() lo cambia sin guardarlo.
  function skin(css) {
    var el = document.getElementById('neco-skin');
    if (!el) { el = document.createElement('style'); el.id = 'neco-skin'; document.head.appendChild(el); }
    if (el.textContent !== css) el.textContent = css || '';
  }
  function savedSkin() { try { return localStorage.getItem('neco-skin') || ''; } catch (e) { return ''; } }
  /** 'dark', 'light' o 'auto' (el del sistema). */
  window.necoTheme = {
    get: chosen,
    set: function (t) { try { localStorage.setItem('neco-theme', t); } catch (e) { /* navegación privada */ } paint(); },
    skin: function (css) { try { localStorage.setItem('neco-skin', css || ''); } catch (e) { /* navegación privada */ } skin(css); },
    preview: function (css) { skin(css == null ? savedSkin() : css); },
  };
  system.addEventListener('change', paint);
  addEventListener('storage', function (e) { if (e.key === 'neco-theme') paint(); if (e.key === 'neco-skin') skin(savedSkin()); });
  skin(savedSkin());
  paint();
})();

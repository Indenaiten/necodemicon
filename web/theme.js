// Se carga antes del CSS para evitar parpadeo del tema
(function () {
  var t = localStorage.getItem('neco-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = t;
})();

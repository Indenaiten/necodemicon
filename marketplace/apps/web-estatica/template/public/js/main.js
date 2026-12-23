import { siguienteTema, temaInicial } from './tema.js';

const raiz = document.documentElement, boton = document.querySelector('#tema');
const guardado = () => { try { return localStorage.getItem('tema'); } catch { return null; } };

let tema = temaInicial(guardado(), matchMedia('(prefers-color-scheme: dark)').matches);
const pintar = () => { raiz.dataset.tema = tema; boton.setAttribute('aria-pressed', String(tema === 'oscuro')); };
boton.addEventListener('click', () => {
  tema = siguienteTema(tema);
  try { localStorage.setItem('tema', tema); } catch { /* navegación privada */ }
  pintar();
});
pintar();

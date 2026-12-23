// Programas de este ordenador (Git, Node, FFmpeg…): instalar, actualizar y quitar con el gestor de paquetes del sistema.
// Lo que pide la contraseña de administrador se abre en la terminal integrada, y la página se actualiza sola al terminar.
import { html } from './lib.js';
import { Btn, Command, Dialog, attempt, confirm, form, open, runDialog, toast } from './ui.js';
import { get, post, stream } from './api.js';
import { showTerminal, termSize } from './terminal.js';

const VERB = { install: ['Instalar', 'instalado'], update: ['Actualizar', 'actualizado'], uninstall: ['Desinstalar', 'desinstalado'] };
export const VIA = { winget: 'winget', brew: 'Homebrew', apt: 'apt', dnf: 'dnf', pacman: 'pacman', zypper: 'zypper', script: 'instalador oficial' };

// Mientras una instalación sigue en una terminal, se mira cada pocos segundos si ya ha terminado.
const watching = new Map();
export const stopWatching = () => { for (const t of watching.values()) clearInterval(t); watching.clear(); };
export const login = (t) => attempt(async () => showTerminal(await post(`/api/hub/tools/${t.id}/login`, termSize())));
function watch(t, action, reload) {
  clearInterval(watching.get(t.id));
  const until = Date.now() + 20 * 60e3, was = `${t.installed}:${t.version}`;
  const timer = setInterval(async () => {
    if (Date.now() > until) { clearInterval(timer); watching.delete(t.id); return; }
    const now = await get(`/api/hub/tools/${t.id}`).catch(() => null);
    if (!now || `${now.installed}:${now.version}` === was) return;
    clearInterval(timer); watching.delete(t.id);
    toast(action === 'uninstall' ? `${t.name} desinstalado` : `${t.name} ${now.version ? `v${now.version} ` : ''}listo`);
    void reload();
  }, 4000);
  watching.set(t.id, timer);
}

export async function act(t, action, reload, { autoClose = false } = {}) {
  let version;
  if (action === 'install' && t.versions) {
    const v = await form({
      title: `Instalar ${t.name}`, icon: 'download', submit: 'Instalar',
      fields: [{ name: 'version', label: 'Versión', type: 'choice', options: t.versions.map((x, i) => ({ value: x, label: `${t.name} ${x}`, hint: i === 0 ? 'La más reciente con soporte largo. Recomendada' : 'Con soporte largo (LTS)' })) }],
      onSubmit: (x) => x,
    });
    if (!v) return;
    version = v.version;
  }
  if (action === 'uninstall' && !(await confirm({ title: `¿Desinstalar ${t.name}?`, text: 'Se quita de este ordenador. Los proyectos que lo usan no podrán compilarse ni arrancar hasta que lo vuelvas a instalar.', yes: 'Desinstalar', danger: true }))) return;
  if (t.sudo[action]) {
    const ok = await confirm({
      title: `${VERB[action][0]} ${t.name} en una terminal`, yes: 'Abrir la terminal',
      text: 'Este paso pide tu contraseña de administrador, así que se hace en la terminal integrada: escríbela allí cuando te la pida. Necodemicon no la ve.',
      children: html`<${Command}>${t.lines[action]}<//>`,
    });
    if (!ok) return;
    await attempt(async () => {
      showTerminal(await post(`/api/hub/tools/${t.id}/${action}/terminal`, { version, ...termSize() }));
      watch(t, action, reload);
    });
    return;
  }
  const [verb, done] = VERB[action];
  await runDialog({ autoClose, title: `${verb} ${t.name}`, icon: action === 'uninstall' ? 'trash' : 'download', okText: `${t.name} ${done}`, run: (onLine) => stream('POST', `/api/hub/tools/${t.id}/${action}`, { version }, onLine) });
  await reload();
}

export const showCommands = (t) => open(({ close }) => html`<${Dialog} title=${`Comandos de ${t.name}`} icon="terminal" width=${640} onClose=${() => close()} foot=${html`<${Btn} kind="primary" onClick=${() => close()}>Cerrar<//>`}>
  <p class="intro">Es lo que ejecuta Necodemicon en este ordenador. Puedes copiarlos para hacerlo a mano.</p>
  ${['install', 'update', 'uninstall'].filter((a) => t.lines[a]).map((a) => html`<div class="field"><span class="label">${VERB[a][0]}${t.sudo[a] ? ' · pide contraseña' : ''}</span><${Command}>${t.lines[a]}<//></div>`)}
  ${!t.lines.install && html`<p class="muted">En este sistema no hay instalador: sigue <a href=${t.docs} target="_blank" rel="noopener">su guía</a>.</p>`}
<//>`);

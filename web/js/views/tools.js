// Herramientas del equipo: Git, Docker, lenguajes y gestores, instalados con el gestor de paquetes del sistema.
// Lo que pide la contraseña de administrador se abre en la terminal integrada, y la página se actualiza sola al terminar.
import { html, useEffect } from '../lib.js';
import { ToolMark } from '../icons.js';
import { Btn, Command, Dialog, Menu, PageHead, Skeleton, Tag, attempt, confirm, fail, form, open, runDialog, toast, useLoad } from '../ui.js';
import { get, post, stream } from '../api.js';
import { showTerminal, termSize } from '../terminal.js';

const VERB = { install: ['Instalar', 'instalado'], update: ['Actualizar', 'actualizado'], uninstall: ['Desinstalar', 'desinstalado'] };
const VIA = { winget: 'winget', brew: 'Homebrew', apt: 'apt', dnf: 'dnf', pacman: 'pacman', zypper: 'zypper', script: 'instalador oficial' };
const MANAGER = { windows: 'winget, el gestor de paquetes de Windows', macos: 'Homebrew', linux: 'el gestor de paquetes de tu distribución' };

// Mientras una instalación sigue en una terminal, se mira cada pocos segundos si ya ha terminado.
const watching = new Map();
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

async function act(t, action, reload) {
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
  if (action === 'uninstall' && !(await confirm({ title: `¿Desinstalar ${t.name}?`, text: 'Se quita de este equipo. Los proyectos que lo usan no podrán compilarse ni arrancar hasta que lo vuelvas a instalar.', yes: 'Desinstalar', danger: true }))) return;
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
  await runDialog({ title: `${verb} ${t.name}`, icon: action === 'uninstall' ? 'trash' : 'download', okText: `${t.name} ${done}`, run: (onLine) => stream('POST', `/api/hub/tools/${t.id}/${action}`, { version }, onLine) });
  await reload();
}

const showCommands = (t) => open(({ close }) => html`<${Dialog} title=${`Comandos de ${t.name}`} icon="terminal" width=${640} onClose=${() => close()} foot=${html`<${Btn} kind="primary" onClick=${() => close()}>Cerrar<//>`}>
  <p class="intro">Es lo que ejecuta Necodemicon en este equipo. Puedes copiarlos para hacerlo a mano.</p>
  ${['install', 'update', 'uninstall'].filter((a) => t.lines[a]).map((a) => html`<div class="field"><span class="label">${VERB[a][0]}${t.sudo[a] ? ' · pide contraseña' : ''}</span><${Command}>${t.lines[a]}<//></div>`)}
  ${!t.lines.install && html`<p class="muted">En este sistema no hay instalador: sigue <a href=${t.docs} target="_blank" rel="noopener">su guía</a>.</p>`}
<//>`);

function ToolCard({ t, all, reload }) {
  const dep = t.requires?.tool && all.find((x) => x.id === t.requires.tool);
  const login = () => attempt(async () => showTerminal(await post(`/api/hub/tools/${t.id}/login`, termSize())));
  return html`<article class="assistant tool" id=${`tool-${t.id}`}>
    <header><${ToolMark} id=${t.id} size=${46} /><div class="grow"><h3>${t.name}</h3><p>${t.maker}</p></div></header>
    <p class="desc">${t.about}</p>
    ${t.note && html`<p class="muted small">${t.note}</p>`}
    <div class="facts">
      ${t.installed ? html`<${Tag} kind="ok" icon="check">${t.version ? `v${t.version}` : 'instalado'}<//>` : html`<${Tag}>sin instalar<//>`}
      ${t.installed && t.account && html`<${Tag} icon="user">cuenta conectada<//>`}
      ${!t.installed && t.requires && html`<${Tag} kind="warn" icon="alert">${t.requires.text}<//>`}
      ${!t.installed && t.via && !t.requires && html`<${Tag} title="Con qué se instala">con ${VIA[t.via] || t.via}<//>`}
    </div>
    <footer>
      ${t.installed ? html`${t.login && t.account === false && html`<${Btn} icon="user" onClick=${login}>Conectar cuenta<//>`}${t.sideBySide && !t.requires && html`<${Btn} icon="download" onClick=${() => act(t, 'install', reload)}>Instalar ${t.maker.split(' · ')[0]} al lado<//>`}`
        : dep ? html`<${Btn} kind="primary" icon="download" onClick=${() => act(dep, 'install', reload)}>Instalar ${dep.name} primero<//>`
        : t.can.install && !t.requires ? html`<${Btn} kind="primary" icon=${t.sudo.install ? 'terminal' : 'download'} onClick=${() => act(t, 'install', reload)}>Instalar<//>`
        : html`<${Btn} kind="primary" icon="external" href=${t.requires?.docs || t.docs} target="_blank">Cómo instalarlo<//>`}
      <span class="grow" />
      <${Menu} title=${`Más opciones de ${t.name}`} items=${[
        t.installed && t.can.update && { label: 'Actualizar a la última versión', icon: 'download', run: () => act(t, 'update', reload) },
        t.installed && t.login && t.account && { label: 'Cambiar de cuenta', icon: 'user', run: login },
        { label: 'Ver los comandos', icon: 'terminal', run: () => showCommands(t) },
        { label: 'Documentación', icon: 'docs', href: t.docs, target: '_blank' },
        t.installed && t.can.uninstall && '-', t.installed && t.can.uninstall && { label: 'Desinstalar', icon: 'trash', danger: true, run: () => act(t, 'uninstall', reload) },
      ]} />
    </footer>
  </article>`;
}

export function tools() {
  const st = useLoad(() => get('/api/hub/tools'), []);
  const reload = async (refresh = false) => st.set(await get(`/api/hub/tools${refresh ? '?refresh=1' : ''}`));
  useEffect(() => () => { for (const t of watching.values()) clearInterval(t); watching.clear(); }, []);
  const d = st.data;
  return html`<div class="page wide">
    <${PageHead} title="Herramientas" icon="tool" desc=${`Lo que necesitan tus proyectos en este equipo. Se instalan con ${d ? MANAGER[d.platform] : 'el gestor de paquetes del sistema'} y se actualizan desde aquí.`}>
      <${Btn} icon="refresh" onClick=${() => attempt(() => reload(true), 'Comprobado')}>Comprobar de nuevo<//>
    <//>
    ${!d ? html`<${Skeleton} rows=${3} height=${150} />` : d.groups.map(([g, label]) => {
      const list = d.tools.filter((t) => t.group === g);
      return list.length > 0 && html`<section class="tool-group" key=${g}><h2 class="group-title">${label}<span class="muted">${list.filter((t) => t.installed).length} de ${list.length} instaladas</span></h2>
        <div class="assistants">${list.map((t) => html`<${ToolCard} key=${t.id} t=${t} all=${d.tools} reload=${() => reload().catch(fail)} />`)}</div></section>`;
    })}
    <p class="muted small foot-note">Se instalan para todo el equipo. Lo que necesita permisos de administrador te los pide ${d?.platform === 'windows' ? 'con la ventana de Windows de siempre' : 'en la terminal, donde escribes tu contraseña'}: Necodemicon nunca la ve.</p>
  </div>`;
}

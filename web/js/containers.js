// Terminales dentro de los contenedores: entrar en uno, o elegir en cuál entre todos los que están en marcha.
import { html, useEffect, useMemo, useState, cx, matches } from './lib.js';
import { get, post } from './api.js';
import { Icon } from './icons.js';
import { Dialog, Empty, Loaded, Search, Switch, Tag, attempt, open, useLoad } from './ui.js';
import { showTerminal, term, termSize } from './terminal.js';

/** Abre una terminal dentro de un contenedor (con bash si lo tiene, si no con sh). */
export const enterContainer = (c, { root = false } = {}) => attempt(async () => { const t = await post(`${term.get().base}/services/terminal`, { container: c.id, root, ...termSize() }); showTerminal(t); return t; });

/** Los contenedores en marcha de un servicio, como opciones de un menú. */
export const containerItems = (s) => (s.containers || []).filter((c) => c.state === 'running').map((c) => ({ label: c.service || c.name, icon: 'terminal', hint: c.name, run: () => enterContainer(c) }));

function Picker({ only, close }) {
  const st = useLoad(() => get(`${term.get().base}/docker/containers`), []), [q, setQ] = useState(''), [root, setRoot] = useState(false), [at, setAt] = useState(0);
  const groups = useMemo(() => {
    const by = new Map();
    for (const c of st.data?.containers || []) { if ((only && !only(c)) || (q && !matches(q, c.name, c.service, c.image, c.project))) continue; const k = c.group || 'Sueltos'; if (!by.has(k)) by.set(k, []); by.get(k).push(c); }
    return [...by].sort(([, a], [, b]) => (b[0].mine - a[0].mine) || a[0].group.localeCompare(b[0].group, 'es'));
  }, [st.data, q]);
  const flat = groups.flatMap(([, l]) => l);
  useEffect(() => setAt(0), [q]);
  const go = (c) => { close(); void enterContainer(c, { root }); };
  const key = (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((n) => Math.max(0, Math.min(flat.length - 1, n + (e.key === 'ArrowDown' ? 1 : -1)))); } else if (e.key === 'Enter' && flat[at]) { e.preventDefault(); go(flat[at]); } };
  return html`<${Dialog} title="Terminal de un servicio" icon="terminal" width=${620} onClose=${() => close()} foot=${html`<span class="cnt-root"><${Switch} checked=${root} onChange=${setRoot} label="Entrar como root" /> <span>Entrar como root</span></span><span class="grow" /><small class="muted">Se abre con bash o, si no lo tiene, con sh</small>`}>
    <div class="cnt" onKeyDown=${key}><${Search} value=${q} onChange=${setQ} placeholder="Buscar un servicio o un contenedor" autofocus />
    <${Loaded} from=${st} rows=${4} height=${44}>${(d) => (!d.docker ? html`<${Empty} small icon="cube" title="Docker no está en marcha">Arranca Docker Desktop y vuelve a probar.<//>`
      : !flat.length ? html`<${Empty} small icon="server" title=${q ? 'Nada coincide' : 'No hay ningún contenedor en marcha'}>${q ? 'Prueba con otro nombre.' : 'Arranca un servicio y podrás entrar en su terminal.'}<//>`
      : groups.map(([name, list]) => html`<section key=${name}><h3>${name}${list[0].mine && html` <${Tag}>${list[0].scope === 'global' ? 'global' : 'este proyecto'}<//>`}</h3><ul>${list.map((c) => html`<li key=${c.id}><button type="button" class=${cx(flat[at] === c && 'on')} onClick=${() => go(c)}><${Icon} name="terminal" size=${16} /><span><b>${c.service || c.name}</b><small>${c.name} · ${c.image}</small></span><small class="muted">${c.status}</small></button></li>`)}</ul></section>`))}<//></div>
  <//>`;
}
/** Elige un contenedor en marcha y entra en él. */
export const pickContainer = (only) => open(Picker, { only });
/** El botón «Terminal» de un servicio: si tiene un solo contenedor entra directamente. */
export const enterService = (s) => { const up = (s.containers || []).filter((c) => c.state === 'running'); return up.length === 1 ? enterContainer(up[0]) : pickContainer((c) => up.some((x) => x.id === c.id)); };

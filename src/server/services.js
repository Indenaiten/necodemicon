// Las rutas de los servicios de Docker, iguales para un proyecto (/p/<id>/api/services…) y para los globales de este
// ordenador (/api/hub/services…).
import * as services from '../services.js';
import { streamRun } from './http.js';
import { NecoError } from '../util.js';

export function serviceRoutes(route, base, root, { before = async () => {}, terminal } = {}) {
  const run = (path, fn) => route('POST', `${base}${path}`, (_, b, __, res) => fn(b, res));
  route('GET', `${base}/services`, async () => { await before(); return services.overview(root); });
  run('/services/add', (b, res) => {
    const global = b.scope === 'global' || root === services.GLOBAL, names = [].concat(b.names || b.name);
    services.addServices(global ? services.GLOBAL : root, names, { secret: b.scope === 'private' });
    return streamRun(res, async (onOutput) => {
      let r = { ok: true };
      for (const n of names) { if (names.length > 1) onOutput('stdout', `── ${n}`); const x = await services.act(root, global ? `global:${n}` : n, 'up', onOutput); if (!x.ok) r = x; }
      return r;
    }, { title: `Instalar ${names.join(', ')}`, icon: 'cube' });
  });
  if (root !== services.GLOBAL) {
    // De privado a común y al revés (sin tocar sus datos), y «este no lo necesito».
    route('POST', `${base}/services/share`, (_, b) => { services.shareService(root, b.name, b.scope === 'project'); return { ok: true }; });
    route('POST', `${base}/services/skip`, (_, b) => { services.skipServices(root, [].concat(b.names || b.name), b.on !== false); return { ok: true }; });
    route('GET', `${base}/services/pending`, () => services.pendingServices(root));
  }
  run('/services/run', (b, res) => streamRun(res, (onOutput) => services.act(root, b.id, b.action, onOutput)));
  route('POST', `${base}/services/remove`, async (_, b) => {
    const t = services.target(root, b.id);
    if (t.kind === 'app') throw new NecoError('El compose de una app no se quita desde aquí: es parte de su código');
    await services.act(root, b.id, 'down');
    if (t.kind === 'catalog') services.removeService(t.scope === 'global' ? services.GLOBAL : root, t.name);
    else if (b.files) services.removeOwn(root, t.name);
    return { ok: true };
  });
  route('GET', `${base}/services/logs`, (_, __, q) => services.logs(root, q.get('id'), { tail: q.get('tail') }));
  route('GET', `${base}/docker/containers`, () => services.runningContainers(root));
  route('POST', `${base}/services/terminal`, async (_, b) => terminal(await services.containerShell(b.container, { root: !!b.root }), b));
  route('GET', `${base}/docker`, () => services.dockerPanel());
  run('/docker/container', (b, res) => streamRun(res, (onOutput) => services.containerAction(b.id, b.action, onOutput)));
  route('GET', `${base}/docker/logs`, (_, __, q) => services.containerLogs(q.get('id'), q.get('tail')));
  run('/docker/prune', (b, res) => streamRun(res, (onOutput) => services.prune(b.what, onOutput)));
}

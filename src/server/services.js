// Las rutas de los servicios de Docker, iguales para un proyecto (/p/<id>/api/services…) y para los globales de este
// equipo (/api/hub/services…).
import * as services from '../services.js';
import { streamRun } from './http.js';
import { NecoError } from '../util.js';

export function serviceRoutes(route, base, root, { before = async () => {}, terminal } = {}) {
  const run = (path, fn) => route('POST', `${base}${path}`, (_, b, __, res) => fn(b, res));
  route('GET', `${base}/services`, async () => { await before(); return services.overview(root); });
  run('/services/add', (b, res) => {
    const global = b.scope === 'global' || root === services.GLOBAL;
    services.addServices(global ? services.GLOBAL : root, [b.name]);
    return streamRun(res, (onOutput) => services.act(root, global ? `global:${b.name}` : b.name, 'up', onOutput), { title: `Instalar ${b.name}`, icon: 'cube' });
  });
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

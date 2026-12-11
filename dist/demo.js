import fs from 'node:fs';
import path from 'node:path';
import { stringify } from 'yaml';
import { defaultConfig } from './config.js';
import { CONFIG_FILE, initProject, writeFrontmatter } from './store.js';
/** Proyecto de ejemplo con sprints, épicas e historial, para probar la herramienta. */
export function createDemo(dir) {
    const root = path.resolve(dir);
    if (fs.existsSync(path.join(root, CONFIG_FILE)))
        throw new Error('Ya hay un proyecto en ' + root);
    const c = defaultConfig('Ludocon', 'LUDO');
    c.description = 'Plataforma para organizar quedadas de juegos de mesa.';
    c.members = [
        { id: 'angel', name: 'Ángel', color: '#2f6fed' },
        { id: 'patri', name: 'Patri', color: '#d6457a' },
        { id: 'marta', name: 'Marta', color: '#1f9d6b' },
        { id: 'leo', name: 'Leo', color: '#d97706' },
    ];
    c.labels = [
        { id: 'frontend', color: '#2f6fed' },
        { id: 'backend', color: '#7c3aed' },
        { id: 'ux', color: '#d6457a' },
        { id: 'infra', color: '#0e7490' },
        { id: 'mobile', color: '#ca8a04' },
    ];
    c.fields = [{ id: 'cliente', name: 'Cliente', type: 'select', options: ['Interno', 'Asociación', 'Tienda'] }];
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(path.join(root, CONFIG_FILE), '# Proyecto de Necodemicon\n' + stringify(c, { lineWidth: 0 }));
    initProject(root);
    const DAY = 86400e3;
    const t0 = Date.now();
    const at = (daysAgo, h = 10) => {
        const d = new Date(t0 - daysAgo * DAY);
        d.setUTCHours(h, 0, 0, 0);
        return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
    };
    const date = (daysAgo) => new Date(t0 - daysAgo * DAY).toISOString().slice(0, 10);
    const sprint = (id, meta, body = '') => fs.writeFileSync(path.join(root, 'sprints', id + '.md'), writeFrontmatter(meta, body));
    sprint('S-1', { name: 'Sprint 1 · Cimientos', goal: 'Cuentas y catálogo de juegos', state: 'closed', start: date(41), end: date(28), closed: at(28, 17) }, '## Retrospectiva\n\n- Bien: el catálogo quedó listo.\n- Mejorar: estimaciones de backend.\n');
    sprint('S-2', { name: 'Sprint 2 · Quedadas', goal: 'Crear y unirse a quedadas', state: 'closed', start: date(27), end: date(14), closed: at(14, 17) });
    sprint('S-3', { name: 'Sprint 3 · Notificaciones', goal: 'Avisar a los jugadores y pulir la app móvil', state: 'active', start: date(9), end: date(-5) });
    sprint('S-4', { name: 'Sprint 4', goal: 'Ranking y logros', state: 'planned' });
    const sh = [
        { at: at(41, 9), by: 'angel', sprint: 'S-1', field: 'started', to: { issues: 6, points: 21 } },
        { at: at(28, 17), by: 'angel', sprint: 'S-1', field: 'closed', to: { done: 5, pending: 1, points: 18, moveTo: 'S-2' } },
        { at: at(27, 9), by: 'angel', sprint: 'S-2', field: 'started', to: { issues: 7, points: 26 } },
        { at: at(14, 17), by: 'angel', sprint: 'S-2', field: 'closed', to: { done: 7, pending: 0, points: 26, moveTo: 'backlog' } },
        { at: at(9, 9), by: 'angel', sprint: 'S-3', field: 'started', to: { issues: 9, points: 31 } },
    ];
    fs.writeFileSync(path.join(root, 'sprints', 'history.jsonl'), sh.map((e) => JSON.stringify(e)).join('\n') + '\n');
    const specs = [
        {
            title: 'Cuentas de usuario',
            type: 'epic',
            status: 'done',
            priority: 'high',
            created: 45,
            done: 20,
            start: 41,
            due: 20,
            body: 'Registro, inicio de sesión y perfil de jugador.',
        },
        {
            title: 'Quedadas de juego',
            type: 'epic',
            status: 'progress',
            priority: 'highest',
            created: 44,
            doing: 27,
            start: 27,
            due: -10,
            body: 'Todo lo necesario para organizar una partida: fecha, lugar, juego y plazas.',
        },
        { title: 'Notificaciones', type: 'epic', status: 'progress', priority: 'high', created: 30, doing: 9, start: 9, due: -12 },
        { title: 'Ranking y logros', type: 'epic', status: 'todo', priority: 'medium', created: 20, start: -6, due: -30 },
        {
            title: 'Registro con email y contraseña',
            type: 'story',
            status: 'done',
            priority: 'high',
            assignee: 'marta',
            labels: ['backend'],
            sprint: 'S-1',
            parent: 'LUDO-1',
            points: 5,
            created: 43,
            doing: 40,
            done: 36,
        },
        {
            title: 'Inicio de sesión con Google',
            type: 'story',
            status: 'done',
            priority: 'medium',
            assignee: 'marta',
            labels: ['backend'],
            sprint: 'S-1',
            parent: 'LUDO-1',
            points: 3,
            created: 43,
            doing: 37,
            done: 33,
        },
        {
            title: 'Perfil de jugador con juegos favoritos',
            type: 'story',
            status: 'done',
            priority: 'medium',
            assignee: 'patri',
            labels: ['frontend', 'ux'],
            sprint: 'S-2',
            parent: 'LUDO-1',
            points: 5,
            created: 40,
            doing: 25,
            done: 19,
        },
        {
            title: 'Catálogo de juegos con búsqueda',
            type: 'story',
            status: 'done',
            priority: 'high',
            assignee: 'angel',
            labels: ['frontend'],
            sprint: 'S-1',
            points: 8,
            created: 42,
            doing: 38,
            done: 30,
        },
        {
            title: 'Crear quedada (fecha, lugar, juego, plazas)',
            type: 'story',
            status: 'done',
            priority: 'highest',
            assignee: 'angel',
            labels: ['frontend', 'backend'],
            sprint: 'S-2',
            parent: 'LUDO-2',
            points: 8,
            created: 35,
            doing: 26,
            done: 20,
            body: 'Como **organizador** quiero crear una quedada para que otros jugadores se apunten.\n\n## Criterios de aceptación\n\n- [x] Formulario con fecha, hora y lugar\n- [x] Elegir juego del catálogo\n- [x] Número de plazas\n- [x] Validaciones\n',
        },
        {
            title: 'Unirse y salir de una quedada',
            type: 'story',
            status: 'done',
            priority: 'high',
            assignee: 'marta',
            labels: ['backend'],
            sprint: 'S-2',
            parent: 'LUDO-2',
            points: 5,
            created: 34,
            doing: 22,
            done: 16,
        },
        {
            title: 'Lista de espera cuando la quedada está llena',
            type: 'story',
            status: 'review',
            priority: 'high',
            assignee: 'marta',
            labels: ['backend'],
            sprint: 'S-3',
            parent: 'LUDO-2',
            points: 5,
            created: 25,
            doing: 7,
            body: 'Si no quedan plazas, el jugador entra en lista de espera y sube automáticamente si alguien se va.\n\n- [x] Modelo de datos\n- [x] Promoción automática\n- [ ] Aviso al promocionado\n',
            comments: [
                ['patri', '¿Mostramos la posición en la lista de espera?', 5],
                ['marta', 'Sí, lo añado en el detalle de la quedada.', 4],
            ],
        },
        {
            title: 'Mapa de quedadas cercanas',
            type: 'story',
            status: 'progress',
            priority: 'medium',
            assignee: 'patri',
            labels: ['frontend', 'ux'],
            sprint: 'S-3',
            parent: 'LUDO-2',
            points: 8,
            created: 24,
            doing: 5,
            due: -3,
            body: '- [x] Integrar mapa\n- [x] Marcadores por quedada\n- [ ] Filtro por distancia\n- [ ] Agrupar marcadores\n',
        },
        {
            title: 'Notificación push al llenarse una quedada',
            type: 'story',
            status: 'progress',
            priority: 'high',
            assignee: 'leo',
            labels: ['mobile'],
            sprint: 'S-3',
            parent: 'LUDO-3',
            points: 5,
            created: 20,
            doing: 3,
        },
        {
            title: 'Recordatorio 24 h antes de la partida',
            type: 'story',
            status: 'todo',
            priority: 'high',
            assignee: 'leo',
            labels: ['backend'],
            sprint: 'S-3',
            parent: 'LUDO-3',
            points: 3,
            created: 20,
        },
        {
            title: 'Preferencias de notificación',
            type: 'task',
            status: 'todo',
            priority: 'medium',
            labels: ['frontend'],
            sprint: 'S-3',
            parent: 'LUDO-3',
            points: 2,
            created: 18,
        },
        {
            title: 'La hora de la quedada sale en UTC',
            type: 'bug',
            status: 'done',
            priority: 'highest',
            assignee: 'angel',
            labels: ['frontend'],
            sprint: 'S-3',
            points: 2,
            created: 8,
            doing: 8,
            done: 6,
            body: '## Pasos para reproducir\n\n1. Crear una quedada a las 19:00\n2. Abrir el detalle\n\n## Resultado esperado\n\n19:00 hora local.\n\n## Resultado actual\n\n18:00 (UTC).\n',
        },
        {
            title: 'El botón «Unirme» no responde en iOS',
            type: 'bug',
            status: 'progress',
            priority: 'highest',
            assignee: 'leo',
            labels: ['mobile'],
            sprint: 'S-3',
            points: 3,
            created: 4,
            doing: 2,
            due: 1,
            links: [{ type: 'blocks', id: 'LUDO-13' }],
        },
        {
            title: 'Revisar contraste de la app en modo oscuro',
            type: 'task',
            status: 'done',
            priority: 'low',
            assignee: 'patri',
            labels: ['ux'],
            sprint: 'S-3',
            points: 1,
            created: 9,
            doing: 6,
            done: 2,
        },
        {
            title: 'Configurar CI con tests y despliegue',
            type: 'task',
            status: 'review',
            priority: 'medium',
            assignee: 'angel',
            labels: ['infra'],
            sprint: 'S-3',
            points: 2,
            created: 12,
            doing: 4,
        },
        {
            title: 'Tabla de clasificación por juego',
            type: 'story',
            status: 'todo',
            priority: 'medium',
            labels: ['frontend', 'backend'],
            sprint: 'S-4',
            parent: 'LUDO-4',
            points: 8,
            created: 15,
        },
        {
            title: 'Logros por número de partidas',
            type: 'story',
            status: 'backlog',
            priority: 'low',
            labels: ['backend'],
            sprint: 'S-4',
            parent: 'LUDO-4',
            points: 5,
            created: 15,
        },
        { title: 'Importar colección desde BoardGameGeek', type: 'story', status: 'backlog', priority: 'medium', labels: ['backend'], points: 8, created: 13 },
        { title: 'Chat dentro de cada quedada', type: 'story', status: 'backlog', priority: 'medium', labels: ['frontend', 'backend'], created: 11 },
        {
            title: 'Investigar pagos para quedadas en tiendas',
            type: 'task',
            status: 'backlog',
            priority: 'low',
            created: 10,
            body: '## Pregunta a responder\n\n¿Stripe o Redsys para cobrar la reserva de mesa?\n',
        },
        { title: 'Exportar quedada al calendario', type: 'story', status: 'backlog', priority: 'low', labels: ['frontend'], points: 3, created: 6 },
        {
            title: 'Revisar textos de la pantalla de bienvenida',
            type: 'subtask',
            status: 'done',
            priority: 'low',
            assignee: 'patri',
            parent: 'LUDO-7',
            created: 30,
            doing: 24,
            done: 21,
            sprint: 'S-2',
            points: 1,
        },
    ];
    specs.forEach((s, k) => {
        const id = 'LUDO-' + (k + 1);
        const h = [{ at: at(s.created, 9), by: 'angel', field: 'created', to: s.title }];
        const status0 = s.status === 'backlog' ? 'backlog' : 'todo';
        if (s.doing !== undefined)
            h.push({ at: at(s.doing, 11), by: s.assignee ?? 'angel', field: 'status', from: status0, to: 'progress' });
        if (s.status === 'review')
            h.push({ at: at(Math.max(0, (s.doing ?? 2) - 3), 16), by: s.assignee ?? 'angel', field: 'status', from: 'progress', to: 'review' });
        if (s.done !== undefined)
            h.push({ at: at(s.done, 15), by: s.assignee ?? 'angel', field: 'status', from: s.doing !== undefined ? 'progress' : status0, to: 'done' });
        for (const [who, , ago] of s.comments ?? [])
            h.push({ at: at(ago, 12), by: who, field: 'comment' });
        const dir = path.join(root, 'issues', id);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'history.jsonl'), h.map((e) => JSON.stringify(e)).join('\n') + '\n');
        s.comments?.forEach(([who, text, ago], n) => {
            fs.mkdirSync(path.join(dir, 'comments'), { recursive: true });
            fs.writeFileSync(path.join(dir, 'comments', `${at(ago, 12).replace(/[-:Z]/g, '')}-${who}-${n}.md`), writeFrontmatter({ author: who, created: at(ago, 12) }, text));
        });
        const last = h[h.length - 1].at;
        fs.writeFileSync(path.join(root, 'issues', id + '.md'), writeFrontmatter({
            id,
            title: s.title,
            type: s.type,
            status: s.status,
            priority: s.priority,
            assignee: s.assignee,
            reporter: 'angel',
            labels: s.labels,
            sprint: s.sprint,
            parent: s.parent,
            points: s.points,
            start: s.start !== undefined ? date(s.start) : undefined,
            due: s.due !== undefined ? date(s.due) : undefined,
            links: s.links,
            rank: (k + 1) * 1000,
            created: at(s.created, 9),
            updated: last,
            resolved: s.done !== undefined ? at(s.done, 15) : undefined,
            fields: k === 8 ? { cliente: 'Asociación' } : undefined,
        }, s.body ?? ''));
    });
    return root;
}

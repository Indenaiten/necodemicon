// Los tickets de una cosa del proyecto (una página, una nota, una app, un servicio, una API, una pieza…): un botón con
// los que la tratan, y desde ahí crear uno sobre ella o enlazar uno que ya existe.
import { html } from './lib.js';
import { enc } from './api.js';
import { Menu, attempt, confirm, form, toast, useLoad } from './ui.js';
import { project } from './state.js';
import { plannerUrl } from './router.js';
import { newTicket } from './dialogs.js';

const openTicket = (id) => { const { id: pid, ws } = project.get(); window.open(plannerUrl(pid, ws, `/issue/${id}`), '_blank', 'noopener'); };

async function linkExisting(api, ref, have) {
  const { tickets = [] } = await api.get('/planner').catch(() => ({}));
  const free = tickets.filter((t) => !have.includes(t.id));
  if (!free.length) { toast('No hay más tickets abiertos que enlazar', 'info'); return null; }
  return form({
    title: 'Enlazar un ticket', icon: 'link', submit: 'Enlazar',
    fields: [{ name: 'ticket', label: 'Ticket', type: 'select', options: free.map((t) => ({ value: t.id, label: `${t.id} · ${t.title}` })) }],
    onSubmit: (v) => api.post('/refs/tickets', { ticket: v.ticket, add: ref }),
  });
}

/** Lo que va en un menú: los tickets de `refId` y cómo añadir otro. `about`: de qué trata, para el título de uno nuevo. */
export function ticketItems({ api, refId, about, list = [], reload = () => {} }) {
  const unlink = async (t) => { if (await confirm({ title: `¿Quitar el enlace con ${t.id}?`, text: 'El ticket no se borra.', yes: 'Quitar' })) { await attempt(() => api.post('/refs/tickets', { ticket: t.id, remove: refId }), 'Enlace quitado'); reload(); } };
  return [
    list.length > 0 && { title: 'Tickets' },
    ...list.map((t) => ({ label: `${t.id} · ${t.title}`, hint: t.status, icon: t.category === 'done' ? 'check' : 'ticket', run: () => openTicket(t.id) })),
    list.length > 0 && '-',
    { label: 'Nuevo ticket sobre esto', icon: 'plus', run: async () => { if (await newTicket({ title: about ? `${about}: ` : '', refs: [refId] })) reload(); } },
    { label: 'Enlazar uno que ya existe', icon: 'link', run: async () => { if (await linkExisting(api, refId, list.map((t) => t.id))) { toast('Enlazado'); reload(); } } },
    list.length === 1 && { label: `Quitar el enlace con ${list[0].id}`, icon: 'x', run: () => unlink(list[0]) },
  ].filter(Boolean);
}

export function Tickets({ p, refId, about }) {
  const st = useLoad(() => p.api.get(`/refs/tickets?ref=${enc(refId)}`), [p.id, refId, p.version]);
  const list = st.data || [], live = list.filter((t) => t.category !== 'done').length;
  return html`<${Menu} icon="ticket" label=${live ? `Tickets · ${live}` : 'Tickets'} title=${list.length ? 'Los tickets que tratan de esto' : 'Crea un ticket sobre esto, o enlaza uno'} items=${ticketItems({ api: p.api, refId, about, list, reload: st.reload })} />`;
}

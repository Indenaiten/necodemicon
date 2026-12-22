// @ts-check
// El orden de las guías, aquí y en la página Ayuda del dashboard (src/help.js).
/** @type {import('@docusaurus/plugin-content-docs').SidebarsConfig} */
const sidebars = {
  guia: [
    'intro', 'instalacion', 'primeros-pasos', 'conceptos', 'guias/consola-web', 'problemas',
    { type: 'category', label: 'Planner y tickets', items: ['guias/planner', 'guias/ticket-pr', 'guias/sesiones-ia', 'guias/revision'] },
    { type: 'category', label: 'La IA', items: ['guias/asistentes', 'guias/agentes-prompts', 'guias/permisos', 'guias/actividad', 'guias/uso-coste', 'guias/evaluacion', 'guias/memoria', 'guias/mcp', 'guias/mcp-necodemicon'] },
    { type: 'category', label: 'Código', items: ['guias/workspace', 'guias/workspaces-repos', 'guias/catalogo', 'guias/plantillas-apps', 'guias/api', 'guias/terminal'] },
    { type: 'category', label: 'Conocimiento', items: ['guias/notebook', 'guias/documentacion', 'guias/decisiones', 'guias/pocket', 'guias/medios'] },
    { type: 'category', label: 'Operación', items: ['guias/servicios', 'guias/scripts', 'guias/secretos', 'guias/equipo', 'guias/config-sync'] },
    { type: 'category', label: 'Recursos y marketplace', items: ['guias/recursos', 'guias/plantillas-marketplace', 'guias/herramientas'] },
    { type: 'category', label: 'Referencia', items: ['referencia/cli', 'referencia/manifiesto', 'referencia/ficheros-generados', 'referencia/formato-recursos'] },
  ],
};

export default sidebars;

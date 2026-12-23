// @ts-check
// El orden de las guías, aquí y en la documentación que abre el dashboard (src/help.js), que usa customProps: su icono
// (web/js/icons.js) y de qué va cada apartado.
/** @type {import('@docusaurus/plugin-content-docs').SidebarsConfig} */
const sidebars = {
  guia: [
    { type: 'category', label: 'Empezar', customProps: { icon: 'wand', text: 'Instalarlo, crear el primer proyecto y entender las piezas.' }, items: ['intro', 'instalacion', 'primeros-pasos', 'conceptos', 'guias/consola-web', 'guias/otro-dispositivo'] },
    { type: 'category', label: 'Proyecto y equipo', customProps: { icon: 'users', text: 'Crear, compartir y recrear proyectos; las personas y lo que es solo tuyo.' }, items: ['guias/invocar', 'guias/config-sync', 'guias/workspaces-repos', 'guias/equipo', 'guias/perfil', 'guias/privado'] },
    { type: 'category', label: 'Planner y tickets', customProps: { icon: 'board', text: 'Del ticket a la pull request, con la IA trabajando en medio.' }, items: ['guias/planner', 'guias/ticket-pr', 'guias/sesiones-ia', 'guias/revision'] },
    { type: 'category', label: 'La IA', customProps: { icon: 'bot', text: 'Los asistentes, lo que saben del proyecto, lo que pueden hacer y lo que gastan.' }, items: ['guias/asistentes', 'guias/actividad', 'guias/agentes-prompts', 'guias/permisos', 'guias/memoria', 'guias/uso-coste', 'guias/evaluacion', 'guias/mcp', 'guias/mcp-necodemicon'] },
    { type: 'category', label: 'Código', customProps: { icon: 'code', text: 'Apps, repositorios, componentes, API y terminal, desde el mismo sitio.' }, items: ['guias/workspace', 'guias/git', 'guias/catalogo', 'guias/plantillas-apps', 'guias/api', 'guias/terminal'] },
    { type: 'category', label: 'Conocimiento', customProps: { icon: 'notebook', text: 'Notas, enlaces, documentación, decisiones, imágenes y diagramas.' }, items: ['guias/notebook', 'guias/pocket', 'guias/documentacion', 'guias/decisiones', 'guias/medios'] },
    { type: 'category', label: 'Operación', customProps: { icon: 'server', text: 'Servicios, tecnologías, scripts, secretos y que todo esté en forma.' }, items: ['guias/servicios', 'guias/tecnologias', 'guias/herramientas', 'guias/scripts', 'guias/secretos', 'guias/salud'] },
    { type: 'category', label: 'Recursos y marketplace', customProps: { icon: 'store', text: 'Skills, reglas, agentes y plantillas: usarlos, hacerlos y compartirlos.' }, items: ['guias/recursos', 'guias/plantillas-marketplace'] },
    { type: 'category', label: 'Referencia', customProps: { icon: 'file', text: 'Cada comando, cada campo del manifiesto y cada fichero.' }, items: ['referencia/cli', 'referencia/manifiesto', 'referencia/ficheros-generados', 'referencia/formato-recursos', 'problemas'] },
  ],
};

export default sidebars;

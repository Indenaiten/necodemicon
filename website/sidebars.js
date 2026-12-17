// @ts-check
/** @type {import('@docusaurus/plugin-content-docs').SidebarsConfig} */
const sidebars = {
  guia: [
    'intro',
    'instalacion',
    'primeros-pasos',
    'conceptos',
    {
      type: 'category',
      label: 'Guías',
      collapsed: false,
      items: [
        'guias/planner',
        'guias/sesiones-ia',
        'guias/agentes-prompts',
        'guias/componentes',
        'guias/plantillas-apps',
        'guias/asistentes',
        'guias/recursos',
        'guias/plantillas-marketplace',
        'guias/workspaces-repos',
        'guias/memoria',
        'guias/decisiones',
        'guias/documentacion',
        'guias/herramientas',
        'guias/mcp',
        'guias/consola-web',
        'guias/terminal',
        'guias/config-sync',
      ],
    },
    {
      type: 'category',
      label: 'Referencia',
      items: ['referencia/cli', 'referencia/manifiesto', 'referencia/ficheros-generados', 'referencia/formato-recursos'],
    },
    'problemas',
  ],
};

export default sidebars;

// @ts-check
import {themes as prismThemes} from 'prism-react-renderer';

/** @type {import('@docusaurus/types').Config} */
const config = {
  title: 'Necodemicon',
  tagline: 'Framework de desarrollo con IA: contexto para cinco asistentes, planner con sesiones enlazadas a tickets, componentes probados y dashboard',
  favicon: 'img/logo.svg',
  future: { v4: true },

  // Cambia url/baseUrl al publicar (p. ej. GitHub Pages: baseUrl '/<repo>/')
  url: 'https://necodemicon.example.com',
  baseUrl: '/',

  onBrokenLinks: 'throw',
  // .md = CommonMark (permite <nombre> y {{var}} sin escapar); .mdx = MDX
  markdown: { format: 'detect', hooks: { onBrokenMarkdownLinks: 'throw' } },

  i18n: { defaultLocale: 'es', locales: ['es'] },

  presets: [
    [
      'classic',
      /** @type {import('@docusaurus/preset-classic').Options} */
      ({
        docs: { sidebarPath: './sidebars.js' },
        blog: false,
        theme: { customCss: './src/css/custom.css' },
      }),
    ],
  ],

  themeConfig:
    /** @type {import('@docusaurus/preset-classic').ThemeConfig} */
    ({
      colorMode: { defaultMode: 'dark', respectPrefersColorScheme: true },
      docs: { sidebar: { hideable: true } },
      navbar: {
        title: 'Necodemicon',
        logo: { alt: 'necodemicon', src: 'img/logo.svg' },
        items: [
          { type: 'docSidebar', sidebarId: 'guia', position: 'left', label: 'Guía' },
          { to: '/docs/referencia/cli', label: 'Referencia CLI', position: 'left' },
          { to: '/docs/referencia/manifiesto', label: 'Manifiesto', position: 'left' },
        ],
      },
      footer: {
        style: 'dark',
        links: [
          {
            title: 'Empezar',
            items: [
              { label: 'Instalación', to: '/docs/instalacion' },
              { label: 'Primeros pasos', to: '/docs/primeros-pasos' },
            ],
          },
          {
            title: 'Funciones',
            items: [
              { label: 'Planner', to: '/docs/guias/planner' },
              { label: 'Sesiones de IA', to: '/docs/guias/sesiones-ia' },
              { label: 'Componentes', to: '/docs/guias/componentes' },
              { label: 'Dashboard', to: '/docs/guias/consola-web' },
              { label: 'Config sync', to: '/docs/guias/config-sync' },
            ],
          },
          {
            title: 'Referencia',
            items: [
              { label: 'CLI', to: '/docs/referencia/cli' },
              { label: 'Manifiesto', to: '/docs/referencia/manifiesto' },
              { label: 'Ficheros generados', to: '/docs/referencia/ficheros-generados' },
            ],
          },
        ],
        copyright: `Necodemicon · documentación generada con Docusaurus`,
      },
      prism: {
        theme: prismThemes.github,
        darkTheme: prismThemes.dracula,
        additionalLanguages: ['bash', 'powershell', 'yaml', 'toml', 'json'],
      },
    }),
};

export default config;

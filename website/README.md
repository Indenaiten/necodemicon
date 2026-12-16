# Documentación de necodemicon

Sitio [Docusaurus](https://docusaurus.io/) con la guía de uso de necodemicon, en español.

```bash
cd website
npm install
npm start          # servidor de desarrollo con recarga en http://localhost:3000
npm run build      # genera el sitio estático en build/ (falla si hay enlaces rotos)
npm run serve      # sirve build/
```

- Las páginas están en `docs/`; el orden del menú lateral, en `sidebars.js`.
- Los `.md` se procesan como CommonMark (se puede escribir `<nombre>` o `{{var}}` sin escapar); los `.mdx`, como MDX (componentes como `Tabs`).
- Avisos: `:::tip[Título]` … `:::` (la sintaxis con el título separado por un espacio no funciona con `future.v4`).
- Para publicar, ajusta `url` y `baseUrl` en `docusaurus.config.js`.

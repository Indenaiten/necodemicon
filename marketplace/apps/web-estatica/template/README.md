# {{neco.nombre}}

Web estática sin compilación: lo que hay en `public/` es lo que se publica.

```bash
npm run dev     # http://localhost:{{neco.puerto}} (recarga al guardar)
npm test
```

- `public/index.html`, `public/css/`, `public/js/`: la página.
- `scripts/dev.mjs`: servidor de desarrollo, sin dependencias.

# {{neco.nombre}}

API HTTP en Node.js, sin dependencias.

```bash
npm run dev     # http://localhost:{{neco.puerto}} (se reinicia al guardar)
npm test
```

| Variable | Por defecto | Para qué |
| --- | --- | --- |
| `PORT` | `{{neco.puerto}}` | Puerto |

- `src/app.js`: las rutas y la lógica. Se prueba sin abrir ningún puerto.
- `src/server.js`: abre el puerto y lo cierra con calma al parar.
- `openapi.yaml`: la especificación. `neco api check` la valida.

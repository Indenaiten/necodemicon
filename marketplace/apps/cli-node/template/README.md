# {{neco.nombre}}

{{neco.descripcion}}

```bash
node bin/cli.js --help
node bin/cli.js saluda Ana --json
npm link        # para usarlo como «{{neco.nombre|slug}}»
npm test
```

Cada comando está en `src/comandos.js`: su descripción, sus opciones y una función que devuelve el resultado.

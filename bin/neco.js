#!/usr/bin/env node
import { speak } from '../src/i18n.js';

speak(); // en el idioma de este ordenador: lo demás se carga después, ya traducido
const [{ main }, { NecoError }] = await Promise.all([import('../src/cli.js'), import('../src/util.js')]);
main(process.argv.slice(2)).catch((e) => {
  if (e instanceof NecoError) console.error(`\x1b[31m✖\x1b[0m ${e.message}`);
  else if (e?.name === 'YAMLParseError') console.error(`\x1b[31m✖\x1b[0m YAML inválido en ${e.file || 'el manifiesto'} (¿conflicto de sync sin resolver o un error de sintaxis?): ${e.message.split('\n')[0]}`);
  else console.error(e);
  process.exit(1);
});

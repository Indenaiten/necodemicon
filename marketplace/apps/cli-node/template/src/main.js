import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { comandos } from './comandos.js';

const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

export const ayuda = () => [
  `${pkg.name} ${pkg.version} — ${pkg.description}`, '', `Uso: ${pkg.name} <comando> [opciones]`, '',
  ...Object.values(comandos).map((c) => `  ${c.uso.padEnd(34)} ${c.descripcion}`), '',
  '  --json       Resultado en JSON', '  -h, --help   Esta ayuda', '  --version    Versión',
].join('\n');

/** Ejecuta el comando y devuelve el código de salida. */
export async function main(argv, { log = console.log, error = console.error } = {}) {
  const [nombre, ...resto] = argv;
  if (!nombre || nombre === '-h' || nombre === '--help') { log(ayuda()); return 0; }
  if (nombre === '--version') { log(pkg.version); return 0; }
  const comando = Object.hasOwn(comandos, nombre) ? comandos[nombre] : null;
  if (!comando) { error(`No existe el comando «${nombre}». Mira ${pkg.name} --help`); return 2; }
  try {
    const { values, positionals } = parseArgs({ args: resto, allowPositionals: true, options: { json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, ...comando.opciones } });
    if (values.help) { log(`${pkg.name} ${comando.uso}\n${comando.descripcion}`); return 0; }
    const { texto, datos } = await comando.run({ args: positionals, opts: values });
    log(values.json ? JSON.stringify(datos, null, 2) : texto);
    return 0;
  } catch (e) {
    error(e.message);
    return String(e.code).startsWith('ERR_PARSE_ARGS') ? 2 : 1;
  }
}

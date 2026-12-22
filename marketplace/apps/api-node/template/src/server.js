import http from 'node:http';
import { createApp } from './app.js';

const NOMBRE = "{{neco.nombre|json}}";
const MAX_BODY = 1024 * 1024;
const handle = createApp();

async function leerJson(req) {
  let size = 0;
  const trozos = [];
  for await (const t of req) {
    size += t.length;
    if (size > MAX_BODY) return { status: 413, error: 'Demasiado grande' };
    trozos.push(t);
  }
  if (!trozos.length) return { body: undefined };
  try { return { body: JSON.parse(Buffer.concat(trozos).toString('utf8')) }; } catch { return { status: 400, error: 'El cuerpo no es JSON válido' }; }
}

const server = http.createServer(async (req, res) => {
  const leido = await leerJson(req);
  const { status, body } = leido.error ? { status: leido.status, body: { error: leido.error } }
    : handle({ method: req.method, path: new URL(req.url, 'http://localhost').pathname, body: leido.body });
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff' });
  res.end(body === undefined ? undefined : JSON.stringify(body));
});

const port = Number(process.env.PORT) || {{neco.puerto}};
server.listen(port, () => console.log(`${NOMBRE} en http://localhost:${port}`));

// Al parar, termina las peticiones en curso.
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(1), 10000).unref(); });

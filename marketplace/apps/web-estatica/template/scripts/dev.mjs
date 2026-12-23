// Servidor de desarrollo sin dependencias: sirve public/ y recarga la página al guardar.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const NOMBRE = "{{neco.nombre|json}}";
const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const TIPOS = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
const RECARGA = "<script>new EventSource('/__recarga').onmessage = () => location.reload();</script>";
const clientes = new Set();

const server = http.createServer((req, res) => {
  const ruta = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  if (ruta === '/__recarga') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
    res.write(':\n\n');
    clientes.add(res);
    req.on('close', () => clientes.delete(res));
    return;
  }
  let fichero = path.join(raiz, ruta);
  if (fichero !== raiz && !fichero.startsWith(raiz + path.sep)) { res.writeHead(403).end(); return; }
  if (ruta.endsWith('/')) fichero = path.join(fichero, 'index.html');
  fs.readFile(fichero, (error, datos) => {
    if (error) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('No existe'); return; }
    const tipo = TIPOS[path.extname(fichero)] || 'application/octet-stream';
    res.writeHead(200, { 'content-type': /^text|json|svg/.test(tipo) ? `${tipo}; charset=utf-8` : tipo, 'cache-control': 'no-store' });
    res.end(tipo === 'text/html' ? datos.toString('utf8').replace('</body>', `${RECARGA}</body>`) : datos);
  });
});

let aviso;
fs.watch(raiz, { recursive: true }, () => { clearTimeout(aviso); aviso = setTimeout(() => clientes.forEach((c) => c.write('data: 1\n\n')), 80); });
const port = Number(process.env.PORT) || {{neco.puerto}};
server.listen(port, '127.0.0.1', () => console.log(`${NOMBRE} en http://localhost:${port}`));

// Las rutas de la API. `handle` recibe { method, path, body } y devuelve { status, body }: se prueba sin abrir un puerto.
import crypto from 'node:crypto';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function createApp() {
  const notas = new Map(); // En memoria: cámbialo por tu base de datos.

  const buscar = (id) => {
    const nota = notas.get(id);
    if (!nota) throw new HttpError(404, 'Esa nota no existe');
    return nota;
  };

  const rutas = [
    ['GET', /^\/health$/, () => ({ body: { ok: true } })],
    ['GET', /^\/notas$/, () => ({ body: [...notas.values()] })],
    ['POST', /^\/notas$/, ({ body }) => {
      const texto = typeof body?.texto === 'string' ? body.texto.trim() : '';
      if (!texto || texto.length > 500) throw new HttpError(400, 'texto: entre 1 y 500 caracteres');
      const nota = { id: crypto.randomUUID(), texto, creada: new Date().toISOString() };
      notas.set(nota.id, nota);
      return { status: 201, body: nota };
    }],
    ['GET', /^\/notas\/([^/]+)$/, ({ params }) => ({ body: buscar(params[0]) })],
    ['DELETE', /^\/notas\/([^/]+)$/, ({ params }) => { notas.delete(buscar(params[0]).id); return { status: 204 }; }],
  ];

  return function handle({ method, path, body }) {
    try {
      const conEsaRuta = rutas.filter(([, re]) => re.test(path));
      if (!conEsaRuta.length) throw new HttpError(404, 'No existe esa ruta');
      const ruta = conEsaRuta.find(([m]) => m === method);
      if (!ruta) throw new HttpError(405, 'Método no permitido');
      const params = ruta[1].exec(path).slice(1).map(decodeURIComponent);
      return { status: 200, ...ruta[2]({ params, body }) };
    } catch (e) {
      if (e instanceof HttpError) return { status: e.status, body: { error: e.message } };
      console.error(e);
      return { status: 500, body: { error: 'Error interno' } };
    }
  };
}

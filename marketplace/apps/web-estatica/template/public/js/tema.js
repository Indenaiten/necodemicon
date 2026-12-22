/** El tema elegido antes o, si no hay, el del sistema. */
export const temaInicial = (guardado, sistemaOscuro) => (['claro', 'oscuro'].includes(guardado) ? guardado : sistemaOscuro ? 'oscuro' : 'claro');
export const siguienteTema = (tema) => (tema === 'oscuro' ? 'claro' : 'oscuro');

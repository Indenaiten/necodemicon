// Los comandos. `run` recibe { args, opts } y devuelve { texto, datos }: el texto es para personas y los datos, para --json.
export const comandos = {
  saluda: {
    uso: 'saluda [nombre] [--mayusculas]',
    descripcion: 'Saluda a alguien',
    opciones: { mayusculas: { type: 'boolean', short: 'm' } },
    run({ args, opts }) {
      const saludo = `Hola, ${args[0] || 'mundo'}`;
      const texto = opts.mayusculas ? saludo.toUpperCase() : saludo;
      return { texto, datos: { saludo: texto } };
    },
  },
};

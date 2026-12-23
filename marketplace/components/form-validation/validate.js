// Validación declarativa: cada regla es (valor, datos) => mensaje de error | null.
const empty = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && !v.length);

export const rules = {
  required: (msg = 'Obligatorio') => (v) => (empty(v) ? msg : null),
  email: (msg = 'Email no válido') => (v) => (empty(v) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v)) ? null : msg),
  minLength: (n, msg = `Mínimo ${n} caracteres`) => (v) => (empty(v) || String(v).length >= n ? null : msg),
  maxLength: (n, msg = `Máximo ${n} caracteres`) => (v) => (empty(v) || String(v).length <= n ? null : msg),
  min: (n, msg = `Debe ser al menos ${n}`) => (v) => (empty(v) || Number(v) >= n ? null : msg),
  max: (n, msg = `Debe ser como mucho ${n}`) => (v) => (empty(v) || Number(v) <= n ? null : msg),
  pattern: (re, msg = 'Formato no válido') => (v) => (empty(v) || re.test(String(v)) ? null : msg),
  match: (field, msg = 'No coincide') => (v, data) => (v === data?.[field] ? null : msg),
  custom: (fn, msg = 'No válido') => (v, data) => (fn(v, data) ? null : msg),
};

/** Valida `data` con un esquema { campo: [reglas] }. Devuelve { valid, errors } con el primer error de cada campo. */
export function validate(data, schema) {
  const errors = {};
  for (const [field, list] of Object.entries(schema)) {
    for (const rule of [].concat(list)) {
      const msg = rule(data?.[field], data);
      if (msg) { errors[field] = msg; break; }
    }
  }
  return { valid: !Object.keys(errors).length, errors };
}

/**
 * Conecta un <form>: valida al enviar y al salir de cada campo, marca aria-invalid y escribe el error en
 * el elemento [data-error-for="campo"] (con role="alert"). onValid(datos) se llama si todo está bien.
 */
export function bindForm(form, schema, onValid) {
  const read = () => Object.fromEntries(new FormData(form).entries());
  const paint = (errors, only) => {
    for (const field of Object.keys(schema)) {
      if (only && field !== only) continue;
      const input = form.elements[field];
      const out = form.querySelector(`[data-error-for="${field}"]`);
      input?.setAttribute('aria-invalid', errors[field] ? 'true' : 'false');
      if (out) { out.textContent = errors[field] || ''; out.setAttribute('role', 'alert'); }
    }
  };
  form.addEventListener('focusout', (e) => { if (e.target.name in schema) paint(validate(read(), schema).errors, e.target.name); });
  form.addEventListener('submit', (e) => {
    const { valid, errors } = validate(read(), schema);
    paint(errors);
    if (!valid) { e.preventDefault(); form.elements[Object.keys(errors)[0]]?.focus?.(); return; }
    if (onValid) { e.preventDefault(); onValid(read()); }
  });
}

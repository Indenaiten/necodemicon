// Fechas legibles con Intl (sin dependencias).
const STYLES = {
  short: { dateStyle: 'short' },
  medium: { dateStyle: 'medium' },
  long: { dateStyle: 'long' },
  datetime: { dateStyle: 'medium', timeStyle: 'short' },
  time: { timeStyle: 'short' },
};

const toDate = (d) => (d instanceof Date ? d : new Date(d));

/** Fecha con un estilo (short, medium, long, datetime, time) u opciones de Intl.DateTimeFormat. */
export function formatDate(value, { locale = undefined, style = 'medium', timeZone, ...opts } = {}) {
  const d = toDate(value);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(locale, { ...(STYLES[style] || {}), ...(timeZone ? { timeZone } : {}), ...opts }).format(d);
}

const UNITS = [
  ['year', 365 * 24 * 3600], ['month', 30 * 24 * 3600], ['week', 7 * 24 * 3600],
  ['day', 24 * 3600], ['hour', 3600], ['minute', 60], ['second', 1],
];

/** Fecha relativa a `now`: «hace 5 minutos», «dentro de 2 días», «ayer». */
export function formatRelative(value, { locale = undefined, now = Date.now(), numeric = 'auto' } = {}) {
  const d = toDate(value);
  if (Number.isNaN(d.getTime())) return '';
  const diff = Math.round((d.getTime() - toDate(now).getTime()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric });
  for (const [unit, secs] of UNITS) {
    if (Math.abs(diff) >= secs || unit === 'second') return rtf.format(Math.round(diff / secs), unit);
  }
  return '';
}

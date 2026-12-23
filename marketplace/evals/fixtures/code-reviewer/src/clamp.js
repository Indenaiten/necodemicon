/** Limita un número al intervalo [min, max]. */
export function clamp(value, min, max) {
  if (min > max) throw new RangeError('min no puede ser mayor que max');
  return Math.min(max, Math.max(min, value));
}

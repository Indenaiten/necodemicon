import { fail } from './config.js'

export const formats = {
  text: 'Texto libre', single: 'Opción única', multiple: 'Varias opciones', yesno: 'Sí o no',
  rating: 'Valoración', number: 'Número', date: 'Fecha', order: 'Orden de preferencia',
} as const
export type Question = { format: keyof typeof formats; options?: string[]; max?: number }
export type Answer = { member: string; value: string[] }
export const usesOptions = (format: string) => ['single', 'multiple', 'order'].includes(format)

export function questionSpec(input: Question): Question {
  if (!input || !Object.hasOwn(formats, input.format)) return fail(400, 'Formato de pregunta desconocido.')
  if (usesOptions(input.format)) {
    if (!Array.isArray(input.options) || input.options.length < 2 || input.options.length > 100 ||
        input.options.some(v => typeof v !== 'string' || !v.trim() || v.length > 500))
      return fail(400, 'Introduce entre 2 y 100 opciones de respuesta.')
    const options = input.options.map(v => v.trim())
    if (new Set(options).size !== options.length) return fail(400, 'Las opciones deben ser distintas.')
    return { format: input.format, options }
  }
  if (input.format === 'rating') {
    const max = input.max ?? 5
    if (!Number.isInteger(max) || max < 2 || max > 100) return fail(400, 'La escala debe ir de 1 a un máximo entre 2 y 100.')
    return { format: 'rating', max }
  }
  return { format: input.format }
}

export function answerValue(spec: Question, input: unknown): string[] {
  if (!Array.isArray(input) || !input.length || input.length > 100 || input.some(v => typeof v !== 'string' || !v.trim() || v.length > 20000))
    return fail(400, 'Introduce una respuesta válida.')
  const values = input.map(v => v.trim())
  const [v] = values
  const options = spec.format === 'yesno' ? ['Sí', 'No'] : spec.options
  if (new Set(values).size !== values.length || (options && values.some(x => !options.includes(x))) ||
      (!['order','multiple'].includes(spec.format) && values.length !== 1) ||
      (spec.format === 'order' && values.length !== options?.length)) return fail(400, 'Selección no válida.')
  if (spec.format === 'number' && !Number.isFinite(Number(v))) return fail(400, 'Número no válido.')
  if (spec.format === 'rating' && !(Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= spec.max!))
    return fail(400, 'Valoración fuera de escala.')
  if (spec.format === 'date' && (!/^\d{4}-\d{2}-\d{2}$/.test(v) || !Number.isFinite(Date.parse(v)) || new Date(v).toISOString().slice(0,10) !== v))
    return fail(400, 'Fecha no válida.')
  return values
}

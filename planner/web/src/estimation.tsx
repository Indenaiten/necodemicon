import { useProject } from './state'

const sizes = 'XS=1, S=2, M=3, L=5, XL=8, XXL=13'
const time = '15 min=0.25, 30 min=0.5, 1 h=1, 2 h=2, 4 h=4, 1 día=8, 2 días=16, 1 semana=40'

export function useEstimates(sprint?: string) {
  const { config, sprints } = useProject()
  const scale = sprints.find(s => s.id === sprint)?.estimation || config.estimation || 'points'
  const spec = scale === 'sizes' ? sizes : scale === 'time' ? time : scale.startsWith('custom:') ? scale.slice(7) : ''
  const options = spec ? spec.split(',').flatMap(entry => {
    const [label, raw] = entry.split('=')
    const points = Number(raw)
    return label.trim() && raw?.trim() && Number.isFinite(points) && points >= 0 ? [{ label: label.trim(), value: String(points) }] : []
  }) : config.points.map(n => ({label: String(n), value: String(n)}))
  return {options, label: (n?: number) => options.find(o => o.value === String(n))?.label ?? n}
}

export function EstimateValue({ points, sprint }: { points?: number; sprint?: string }) {
  const scale = useEstimates(sprint)
  return <>{scale.label(points) ?? '–'}</>
}

export function EstimationField({value, change, inherit}: {value?: string; change: (value: string) => void; inherit?: boolean}) {
  const mode = value?.startsWith('custom:') ? 'custom' : value || (inherit ? '' : 'points')
  return <div className="span2"><label>Escala de estimación
    <select value={mode} onChange={e => change(e.target.value === 'custom' ? 'custom:Bajo=1, Medio=3, Alto=5' : e.target.value)}>
      {inherit && <option value="">Heredar del proyecto</option>}
      <option value="points">Puntos ágiles</option><option value="sizes">Tallas</option>
      <option value="time">Tiempo</option><option value="custom">Personalizada</option>
    </select></label>
    {mode === 'custom' && <label>Etiquetas y puntos equivalentes<input value={value?.slice(7) ?? ''} onChange={e => change('custom:' + e.target.value)} /></label>}
    {mode === 'sizes' && <small>{sizes}</small>}
    {mode === 'time' && <small>1 punto por hora · 8 horas por día · 5 días por semana</small>}
  </div>
}

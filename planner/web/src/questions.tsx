import { useState } from 'react'
import { formats, usesOptions, type Answer, type Question } from '../../src/questions'
import { api } from './api'
import { useProject } from './state'

export function QuestionFields({ spec, change }: {spec: Question; change: (q: Question) => void}) {
  return <fieldset><legend>Respuestas a la pregunta</legend>
    <label>Formato <select value={spec.format} onChange={e => change({format:e.target.value as Question['format']})}>
      {Object.entries(formats).map(([v,label]) => <option key={v} value={v}>{label}</option>)}
    </select></label>
    {usesOptions(spec.format) && <label>Opciones (una por línea)<textarea rows={4} value={(spec.options ?? []).join('\n')}
      onChange={e => change({...spec,options:e.target.value.split('\n')})} /></label>}
    {spec.format === 'rating' && <label>Nota máxima<input type="number" min={2} max={100} value={spec.max ?? 5}
      onChange={e => change({...spec,max:Number(e.target.value)})} /></label>}
  </fieldset>
}

export function Participation({id, spec, answers, reload}: {id:string; spec:Question; answers:Answer[]; reload:()=>Promise<void>}) {
  const P = useProject()
  const previous = answers.find(a => a.member === P.me)
  const [draft, setDraft] = useState<string[]>()
  const value = draft ?? previous?.value ?? []
  const options = spec.format === 'yesno' ? ['Sí','No'] : spec.options ?? []
  const multiple = spec.format === 'multiple'
  const order = spec.format === 'order'
  const ordered = order && !value.length ? options : value
  const save = async () => {
    if (await P.run(() => api('issues/' + id + '/answer','PUT',{value: ordered}), 'Respuesta guardada.')) {
      await reload()
      setDraft(undefined)
    }
  }
  return <section className="create-form"><form onSubmit={e => {e.preventDefault(); void save()}}>
    <fieldset><legend>Tu respuesta · {formats[spec.format]}</legend>
      {order ? <ol>{ordered.map((o,i) => <li key={o}>{o} <button type="button" className="btn" disabled={!i}
        aria-label={'Subir ' + o} onClick={() => { const next = [...ordered]; [next[i-1],next[i]] = [next[i],next[i-1]]; setDraft(next) }}>↑</button></li>)}</ol>
      : options.length ? options.map(o => <label key={o} className="check-label"><input name={'answer-' + id} type={multiple ? 'checkbox' : 'radio'}
        checked={value.includes(o)} onChange={e => setDraft(multiple ? e.target.checked ? [...value,o] : value.filter(x => x !== o) : [o])} />{o}</label>)
      : spec.format === 'text' ? <textarea aria-label="Tu respuesta" required value={value[0] ?? ''} onChange={e => setDraft([e.target.value])} />
      : <label>{spec.format === 'rating' ? 'Nota de 1 a ' + spec.max : formats[spec.format]}<input required
        type={spec.format === 'date' ? 'date' : 'number'} min={spec.format === 'rating' ? 1 : undefined} max={spec.max}
        step={spec.format === 'number' ? 'any' : undefined} value={value[0] ?? ''} onChange={e => setDraft([e.target.value])} /></label>}
    </fieldset>
    <button className="btn btn-primary" disabled={!ordered.some(x => x.trim())}>{previous ? 'Actualizar respuesta' : 'Enviar respuesta'}</button>
  </form>
  <h3>Resultados · {answers.length} participantes</h3>
  {options.length > 0 && !order && <ul>{options.map(o => <li key={o}>{o} · {answers.filter(a => a.value.includes(o)).length} votos</li>)}</ul>}
  {answers.length > 0 && spec.format === 'rating' && <p>Nota media: {(answers.reduce((s,a) => s + Number(a.value[0]),0) / answers.length).toLocaleString('es',{maximumFractionDigits:2})} / {spec.max}</p>}
  <ul>{answers.map(a => <li key={a.member} style={{overflowWrap:'anywhere'}}><strong>{P.config.members.find(m => m.id === a.member)?.name ?? a.member}</strong> · {a.value.join(order ? ' → ' : ', ')}</li>)}</ul>
  </section>
}

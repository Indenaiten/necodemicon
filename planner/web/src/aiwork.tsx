// «Trabajar con IA»: abre una sesión de un asistente sobre el ticket. Solo aparece cuando
// Necodemicon sirve el planner (GET /api/ai responde); la sesión queda registrada en el ticket.
import { useEffect, useState } from 'react'
import { api } from './api'
import { embedded, tellHost } from './embed'
import { I } from './icons'
import { useToast } from './state'
import { Modal } from './ui'

type Info = { assistants: { id: string; name: string; available: boolean }[]; agents: { name: string; description: string }[] }

const loadInfo = () => api<Info>('ai').catch(() => null)

export function AiWorkButton({ issue }: { issue: string }) {
  const [info, setInfo] = useState<Info | null>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    let live = true
    void loadInfo().then((i) => live && setInfo(i))
    return () => {
      live = false
    }
  }, [])
  if (!info) return null
  return (
    <>
      <button type="button" className="btn btn-sm" title="Abrir un asistente de IA sobre este ticket" onClick={() => setOpen(true)}>
        <I.bolt size={14} /> Trabajar con IA
      </button>
      {open && <AiWorkDialog issue={issue} info={info} onClose={() => setOpen(false)} />}
    </>
  )
}

function AiWorkDialog({ issue, info, onClose }: { issue: string; info: Info; onClose: () => void }) {
  const { toast } = useToast()
  const [assistant, setAssistant] = useState(() => {
    const saved = localStorage.getItem('neco-assistant')
    return info.assistants.find((x) => x.id === saved)?.id ?? (info.assistants.find((x) => x.available) ?? info.assistants[0])?.id ?? ''
  })
  const [agent, setAgent] = useState('')
  const [task, setTask] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    setBusy(true)
    try {
      localStorage.setItem('neco-assistant', assistant)
      const r = await api<{ terminal?: string }>('ai/work', 'POST', { issue, assistant, agent: agent || undefined, task: task.trim() || undefined })
      if (r.terminal) tellHost({ type: 'terminal', id: r.terminal })
      toast(embedded && r.terminal ? 'Sesión abierta en la terminal del panel. Al cerrarla se registrará en el ticket.' : 'Sesión abierta en una terminal nueva. Al cerrarla se registrará en el ticket.')
      onClose()
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }
  const missing = info.assistants.find((x) => x.id === assistant && !x.available)
  const blocked = !info.assistants.length ? 'No hay asistentes activos en el proyecto.' : missing ? `${missing.name} no está instalado en este ordenador: instálalo desde «Asistentes».` : ''
  return (
    <Modal
      title={`Trabajar en ${issue} con IA`}
      onClose={onClose}
      width={560}
      footer={
        <>
          <span className="grow" />
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn btn-primary" disabled={busy || !!blocked} onClick={submit}>
            Abrir sesión
          </button>
        </>
      }
    >
      <div className="ai-work">
        {blocked && <p className="ai-work-warn">{blocked}</p>}
        <label>
          Asistente
          <select value={assistant} onChange={(e) => setAssistant(e.target.value)}>
            {info.assistants.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
                {a.available ? '' : ' (no instalado)'}
              </option>
            ))}
          </select>
        </label>
        <label>
          Agente
          <select value={agent} onChange={(e) => setAgent(e.target.value)}>
            <option value="">Ninguno (el asistente principal)</option>
            {info.agents.map((a) => (
              <option key={a.name} value={a.name} title={a.description}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Indicación (opcional)
          <textarea rows={3} value={task} onChange={(e) => setTask(e.target.value)} placeholder="Empieza por los tests…" />
        </label>
        <p className="ai-work-note">
          El ticket pasa a «en curso» y recibe un comentario con la sesión. Al cerrar el asistente se registran el tiempo y los commits.
        </p>
      </div>
    </Modal>
  )
}

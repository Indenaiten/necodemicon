import { useEffect, useState } from 'react'
import { api, ApiError } from './api'
import { I } from './icons'
import { Modal } from './ui'
import { useToast } from './state'

/** Lo que pide el servidor cuando Git falla por autenticación. */
export type AuthNeed = { auth: 'https' | 'ssh'; host?: string; remote?: string; error?: string }
export type AuthInfo = { https?: { username: string }; ssh?: { key?: string; passphrase: boolean }; saved?: string }

export const authNeedOf = (e: unknown): AuthNeed | undefined =>
  e instanceof ApiError && e.status === 401 && (e.data?.auth === 'https' || e.data?.auth === 'ssh') ? (e.data as unknown as AuthNeed) : undefined

const tokenHelp = (host?: string) =>
  /github/i.test(host ?? '')
    ? { url: 'https://github.com/settings/tokens?type=beta', text: 'Crea un token en GitHub → Settings → Developer settings (con permiso «Contents: read and write» sobre el repositorio).' }
    : /gitlab/i.test(host ?? '')
      ? { url: 'https://gitlab.com/-/user_settings/personal_access_tokens', text: 'Crea un token de acceso personal en GitLab con los permisos read_repository y write_repository.' }
      : { url: '', text: 'Usa un token de acceso personal o tu contraseña del servidor Git.' }

/**
 * Pide las credenciales una sola vez (como IntelliJ): se comprueban contra el remoto y, si funcionan, quedan guardadas
 * cifradas en .neco/ de este ordenador. Nunca se suben al repositorio.
 */
export function GitAuthDialog({ need, onClose, onSaved }: { need: AuthNeed; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast()
  const [kind, setKind] = useState<'https' | 'ssh'>(need.auth)
  const [username, setUsername] = useState('')
  const [secret, setSecret] = useState('')
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    void api<AuthInfo>('git/auth')
      .then((i) => {
        if (i.https) setUsername(i.https.username)
        if (i.ssh?.key) setKey(i.ssh.key)
      })
      .catch(() => {})
  }, [])
  const help = tokenHelp(need.host)
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api('git/auth', 'PUT', kind === 'https' ? { https: { username, token: secret }, check: true } : { ssh: { passphrase: secret || undefined, key: key || undefined }, check: true })
      toast('Acceso guardado. No se volverá a pedir en este ordenador.')
      onSaved()
    } catch (err) {
      const n = authNeedOf(err)
      setError(n ? (kind === 'https' ? 'El remoto ha rechazado estas credenciales.' : 'No se ha podido abrir la clave o el remoto la rechaza.') + '\n' + (err as Error).message : (err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      title="Acceso al repositorio"
      onClose={onClose}
      width={520}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form="git-auth" className="btn btn-primary" disabled={busy || (kind === 'https' && !secret)}>
            {busy ? 'Comprobando…' : 'Guardar y reintentar'}
          </button>
        </>
      }
    >
      <form id="git-auth" className="git-auth" onSubmit={(e) => void save(e)}>
        <p>
          {need.host ? (
            <>
              <b>{need.host}</b> pide autenticación
            </>
          ) : (
            'El remoto pide autenticación'
          )}
          {need.remote && <span className="muted mono small block ellipsis">{need.remote}</span>}
        </p>
        <div className="segmented" role="tablist" aria-label="Tipo de acceso">
          {(
            [
              ['https', 'Token o contraseña (HTTPS)'],
              ['ssh', 'Clave SSH'],
            ] as const
          ).map(([k, t]) => (
            <button key={k} type="button" role="tab" aria-selected={kind === k} className={kind === k ? 'active' : ''} onClick={() => (setKind(k), setSecret(''), setError(''))}>
              {t}
            </button>
          ))}
        </div>
        {kind === 'https' ? (
          <>
            {need.auth === 'ssh' && <p className="muted small">El remoto es SSH: un token solo servirá si cambias la URL del remoto a https:// en Ajustes → Git.</p>}
            <label>
              Usuario
              <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" placeholder={/github/i.test(need.host ?? '') ? 'tu usuario de GitHub' : 'usuario'} />
            </label>
            <label>
              Token de acceso
              <input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="current-password" autoFocus required />
              <small className="muted">
                {help.text}{' '}
                {help.url && (
                  <a href={help.url} target="_blank" rel="noreferrer">
                    Crear token
                  </a>
                )}
              </small>
            </label>
          </>
        ) : (
          <>
            <label>
              Contraseña de la clave
              <input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="off" autoFocus />
              <small className="muted">La que pusiste al crear la clave (passphrase). Déjala vacía si la clave no tiene.</small>
            </label>
            <label>
              Clave a usar <span className="muted">(opcional)</span>
              <input className="mono" value={key} onChange={(e) => setKey(e.target.value)} placeholder="~/.ssh/id_ed25519" />
              <small className="muted">Ruta del archivo de la clave privada. Vacío: las que usa ssh por defecto.</small>
            </label>
          </>
        )}
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        <p className="muted small row">
          <I.lock size={14} /> Se guarda cifrado en <code>.neco/</code> de este ordenador y nunca se sube al repositorio.
        </p>
      </form>
    </Modal>
  )
}

/** Tarjeta de Ajustes → Git: ver, cambiar u olvidar el acceso guardado. */
export function GitAccess({ remote }: { remote?: string }) {
  const { toast } = useToast()
  const [info, setInfo] = useState<AuthInfo | null>(null)
  const [need, setNeed] = useState<AuthNeed | null>(null)
  const load = () => void api<AuthInfo>('git/auth').then(setInfo).catch(() => setInfo({}))
  useEffect(load, [])
  const forget = async () => {
    setInfo(await api<AuthInfo>('git/auth', 'DELETE'))
    toast('Acceso olvidado.')
  }
  const check = async () => {
    try {
      const r = await api<{ output: string }>('git', 'POST', { action: 'check' })
      toast(r.output)
    } catch (e) {
      const n = authNeedOf(e)
      if (n) setNeed(n)
      else toast((e as Error).message, 'error')
    }
  }
  if (!info) return null
  const host = /^https?:\/\/(?:[^@/]+@)?([^/:]+)/i.exec(remote ?? '')?.[1] ?? /^(?:ssh:\/\/)?(?:[^@]+@)?([^/:]+)/.exec(remote ?? '')?.[1]
  const what = [
    info.https && `token HTTPS de «${info.https.username}»`,
    info.ssh?.passphrase && 'contraseña de la clave SSH',
    info.ssh?.key && `clave ${info.ssh.key}`,
  ].filter(Boolean)
  return (
    <section className="git-access">
      <h3>
        <I.lock size={15} /> Acceso al remoto
      </h3>
      <p className="muted small">
        {what.length ? `Guardado en este ordenador: ${what.join(', ')}.` : 'No hay credenciales guardadas: se usan las de Git del sistema (agente SSH, gestor de credenciales…).'}{' '}
        Si el remoto pide clave, Necodemicon la pedirá una vez y la recordará cifrada en <code>.neco/</code>, fuera del repositorio.
      </p>
      <div className="row">
        {remote && (
          <button type="button" className="btn" onClick={() => void check()}>
            Probar acceso
          </button>
        )}
        {remote && (
          <button type="button" className="btn" onClick={() => setNeed({ auth: /^https?:/i.test(remote) ? 'https' : 'ssh', host, remote })}>
            {what.length ? 'Cambiar' : 'Introducir credenciales'}
          </button>
        )}
        {what.length > 0 && (
          <button type="button" className="btn btn-danger" onClick={() => void forget()}>
            Olvidar
          </button>
        )}
      </div>
      {need && (
        <GitAuthDialog
          need={need}
          onClose={() => setNeed(null)}
          onSaved={() => {
            setNeed(null)
            load()
          }}
        />
      )}
    </section>
  )
}

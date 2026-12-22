import { useState } from 'react'
import type { Appearance } from '../../src/types'
import { ACCENTS, COVERS, coverClass, coverStyle, Emblem, ProjectIcon, SKINS } from './appearance'
import { at } from './base'
import { I } from './icons'

const EMOJIS = ['🐙', '📚', '🔮', '🧙', '🎲', '🚀', '🛠️', '🌱', '🔥', '⚡', '🎯', '🧪', '🗺️', '🏰', '🐉', '🌙']

/** Recorta al centro y reduce una imagen antes de subirla (para no engordar el repositorio). */
export async function fitImage(file: File, w: number, h: number): Promise<Blob> {
  if (file.type === 'image/gif') return file
  const bmp = await createImageBitmap(file).catch(() => {
    throw new Error('No se pudo leer la imagen.')
  })
  const ratio = w / h
  let sw = bmp.width
  let sh = bmp.width / ratio
  if (sh > bmp.height) {
    sh = bmp.height
    sw = sh * ratio
  }
  const scale = Math.min(1, w / sw)
  const c = document.createElement('canvas')
  c.width = Math.round(sw * scale)
  c.height = Math.round(sh * scale)
  c.getContext('2d')!.drawImage(bmp, (bmp.width - sw) / 2, (bmp.height - sh) / 2, sw, sh, 0, 0, c.width, c.height)
  const webp = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/webp', 0.86))
  return webp && webp.type === 'image/webp' ? webp : await new Promise<Blob>((r, j) => c.toBlob((b) => (b ? r(b) : j(new Error('No se pudo convertir la imagen.'))), 'image/png'))
}

export function pickFile(accept = 'image/png,image/jpeg,image/webp,image/gif') {
  return new Promise<File | undefined>((resolve) => {
    const inp = document.createElement('input')
    inp.type = 'file'
    inp.accept = accept
    inp.onchange = () => resolve(inp.files?.[0])
    inp.click()
  })
}

/**
 * Controles de apariencia. `full` añade icono, portada y vista previa (proyectos); sin él, solo piel, modo,
 * acento y mascota (panel de proyectos).
 */
export function AppearanceFields({
  value,
  onChange,
  full,
  name = '',
  code,
  asset = (f) => f,
  onUpload,
}: {
  value: Appearance
  onChange: (a: Appearance) => void
  full?: boolean
  name?: string
  code?: string
  asset?: (file: string) => string
  onUpload?: (kind: 'icon' | 'cover') => Promise<void>
}) {
  const a = value
  const set = (p: Partial<Appearance>) => onChange({ ...a, ...p })
  const skin = a.skin ?? 'arcane'
  const mode = a.mode ?? (skin === 'arcane' ? 'dark' : 'auto')
  const [busy, setBusy] = useState('')
  const upload = async (k: 'icon' | 'cover') => {
    if (!onUpload) return
    setBusy(k)
    try {
      await onUpload(k)
    } finally {
      setBusy('')
    }
  }
  const icon = a.icon ?? 'initials'
  const cover = a.cover ?? 'none'
  return (
    <div className="look">
      {full && (
        <div className="look-preview">
          <div className={'look-cover' + coverClass(cover)} style={coverStyle(cover, asset)} />
          <div className="look-id">
            <ProjectIcon a={a} name={name} code={code} size={52} asset={asset} />
            <span>
              <strong>{name || 'Proyecto'}</strong>
              <small>Así se verá en el panel de proyectos y en la barra lateral</small>
            </span>
          </div>
        </div>
      )}

      <section>
        <h3>Piel</h3>
        <div className="look-skins">
          {SKINS.map((s) => (
            <button key={s.id} type="button" className={'look-skin skin-' + s.id} aria-pressed={skin === s.id} onClick={() => set({ skin: s.id, accent: undefined })}>
              <span className="look-skin-swatch">
                {s.id === 'arcane' ? <Emblem size={30} /> : <I.board size={22} />}
              </span>
              <strong>{s.name}</strong>
              <small>{s.hint}</small>
            </button>
          ))}
        </div>
      </section>

      <section>
        <h3>Modo</h3>
        <div className="seg" role="group" aria-label="Modo">
          {(
            [
              ['auto', 'Según el sistema'],
              ['light', 'Claro'],
              ['dark', 'Oscuro'],
            ] as const
          ).map(([k, n]) => (
            <button key={k} type="button" aria-pressed={mode === k} onClick={() => set({ mode: k })}>
              {n}
            </button>
          ))}
        </div>
      </section>

      <section>
        <h3>Color de acento</h3>
        <div className="look-swatches">
          <button type="button" className="look-swatch default" aria-pressed={!a.accent} onClick={() => set({ accent: undefined })} title="El de la piel">
            Auto
          </button>
          {ACCENTS.map((c) => (
            <button key={c} type="button" className="look-swatch" style={{ background: c }} aria-pressed={a.accent === c} onClick={() => set({ accent: c })} aria-label={'Acento ' + c} />
          ))}
          <label className="look-swatch custom" title="Otro color">
            <input type="color" value={a.accent ?? '#7c3aed'} onChange={(e) => set({ accent: e.target.value })} aria-label="Otro color" />
            <I.plus size={14} />
          </label>
        </div>
      </section>

      {full && (
        <section>
          <h3>Icono</h3>
          <div className="look-icons">
            <button type="button" className="look-icon" aria-pressed={icon === 'initials'} onClick={() => set({ icon: 'initials' })}>
              <ProjectIcon a={{ ...a, icon: 'initials' }} name={name} code={code} size={36} asset={asset} />
              <small>Iniciales</small>
            </button>
            <button type="button" className="look-icon" aria-pressed={icon === 'emblem'} onClick={() => set({ icon: 'emblem' })}>
              <ProjectIcon a={{ ...a, icon: 'emblem' }} name={name} size={36} asset={asset} />
              <small>Emblema</small>
            </button>
            <button type="button" className="look-icon" aria-pressed={icon.startsWith('img:')} onClick={() => void upload('icon')} disabled={busy === 'icon'}>
              {icon.startsWith('img:') ? (
                <ProjectIcon a={a} name={name} size={36} asset={asset} />
              ) : (
                <span className="look-upload">
                  <I.upload size={16} />
                </span>
              )}
              <small>{busy === 'icon' ? 'Subiendo…' : icon.startsWith('img:') ? 'Cambiar imagen' : 'Imagen'}</small>
            </button>
          </div>
          <div className="look-emojis">
            {EMOJIS.map((e) => (
              <button key={e} type="button" aria-pressed={icon === 'emoji:' + e} onClick={() => set({ icon: 'emoji:' + e })}>
                {e}
              </button>
            ))}
            <input
              className="look-emoji-input"
              placeholder="Otro emoji"
              maxLength={8}
              onChange={(ev) => ev.target.value.trim() && set({ icon: 'emoji:' + ev.target.value.trim() })}
              aria-label="Otro emoji"
            />
          </div>
        </section>
      )}

      {full && (
        <section>
          <h3>Portada</h3>
          <div className="look-covers">
            {COVERS.map((c) => (
              <button key={c.id} type="button" className="look-cover-opt" aria-pressed={cover === c.id} onClick={() => set({ cover: c.id })}>
                <span className={'look-cover-swatch' + coverClass(c.id)} style={coverStyle(c.id, asset)} />
                <small>{c.name}</small>
              </button>
            ))}
            <button type="button" className="look-cover-opt" aria-pressed={cover.startsWith('img:')} onClick={() => void upload('cover')} disabled={busy === 'cover'}>
              <span className="look-cover-swatch upload" style={cover.startsWith('img:') ? coverStyle(cover, asset) : undefined}>
                {!cover.startsWith('img:') && <I.upload size={16} />}
              </span>
              <small>{busy === 'cover' ? 'Subiendo…' : 'Imagen propia'}</small>
            </button>
          </div>
        </section>
      )}

      <section>
        <label className="look-check">
          <input type="checkbox" checked={a.mascot !== false} onChange={(e) => set({ mascot: e.target.checked })} />
          <img src={at('/brand/mago.png')} alt="" width={34} className="mascot" />
          <span>
            <strong>Mostrar al mago</strong>
            <small>Acompaña en las pantallas vacías{full ? '' : ' y en la cabecera del panel'}.</small>
          </span>
        </label>
      </section>
    </div>
  )
}

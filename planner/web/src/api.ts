import { at, NECO } from './base'

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public data?: Record<string, unknown>,
  ) {
    super(message)
  }
}

export async function api<T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const r = await fetch(at('/api/' + path), {
    method,
    headers: body !== undefined ? { ...NECO, 'Content-Type': 'application/json' } : NECO,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const text = await r.text()
  let data: unknown = undefined
  try {
    data = text ? JSON.parse(text) : undefined
  } catch {
    data = text
  }
  if (!r.ok) throw new ApiError(r.status, (data as { error?: string })?.error ?? 'Error ' + r.status, data && typeof data === 'object' ? (data as Record<string, unknown>) : undefined)
  return data as T
}

/** Sube un archivo como adjunto mostrando el progreso. */
export function upload(issue: string, file: File | Blob, name: string, onProgress?: (fraction: number) => void) {
  return new Promise<{ name: string }>((resolve, reject) => {
    const x = new XMLHttpRequest()
    x.open('PUT', attachmentUrl(issue, name))
    x.setRequestHeader('X-Neco', '1')
    x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total)
    x.onload = () => {
      let data: { name?: string; error?: string } = {}
      try {
        data = JSON.parse(x.responseText)
      } catch {}
      if (x.status >= 200 && x.status < 300) resolve(data as { name: string })
      else reject(new ApiError(x.status, data.error ?? 'Error al subir ' + name))
    }
    x.onerror = () => reject(new ApiError(0, 'Sin conexión con el servidor.'))
    x.send(file)
  })
}

export const attachmentUrl = (issue: string, name: string, download = false) =>
  at('/api/issues/' + encodeURIComponent(issue) + '/attachments/' + encodeURIComponent(name) + (download ? '?download' : ''))

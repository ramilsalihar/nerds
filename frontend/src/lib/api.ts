// Production sets VITE_API_URL. Locally, call the API on the same host the page
// was opened from, so a phone on the same Wi-Fi (http://192.168.x.x:5173) reaches
// the laptop's API instead of its own "localhost".
const API_URL = import.meta.env.VITE_API_URL ?? `${window.location.protocol}//${window.location.hostname}:3000`

export const UNAUTHORIZED_EVENT = 'auth:unauthorized'

// Error with the HTTP status, for callers that react to specific codes.
export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

interface ApiOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  token?: string | null
  headers?: Record<string, string>
}

// Public GETs kicked off at boot (see lib/preload.ts) so pages don't wait on a second round-trip.
// Entries live briefly: long enough for the first page render (and StrictMode's double effect), short
// enough that later navigations still get fresh data. Any write clears them.
const PREFETCH_TTL_MS = 5000
const prefetched = new Map<string, { promise: Promise<unknown>; at: number }>()

export function prefetch(path: string): Promise<unknown> {
  const promise = request(path, {})
  // Swallow here; the page's own api() call sees the rejection and shows its error state.
  promise.catch(() => {})
  prefetched.set(path, { promise, at: Date.now() })
  return promise
}

export function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const method = options.method ?? 'GET'
  if (method !== 'GET') {
    prefetched.clear()
  } else if (!options.token && !options.headers) {
    const hit = prefetched.get(path)
    if (hit && Date.now() - hit.at < PREFETCH_TTL_MS) return hit.promise as Promise<T>
    prefetched.delete(path)
  }
  return request<T>(path, options)
}

// fetch() rejects with an English "Failed to fetch" when the network is down; show our own text instead.
async function send(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(`${API_URL}${path}`, init)
  } catch {
    throw new Error('Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.')
  }
}

async function request<T>(path: string, { method = 'GET', body, token, headers }: ApiOptions): Promise<T> {
  const res = await send(path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

  const text = await res.text()
  const data = text ? JSON.parse(text) : undefined

  if (res.status === 401 && token) {
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
  }

  if (!res.ok) {
    const message = Array.isArray(data?.message) ? data.message.join(', ') : (data?.message ?? res.statusText)
    throw new ApiError(message, res.status)
  }

  return data as T
}

// Multipart upload: let the browser set the Content-Type boundary.
async function uploadFile(path: string, file: Blob, filename: string, token: string | null): Promise<{ url: string }> {
  const form = new FormData()
  form.append('file', file, filename)
  const res = await send(path, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  })
  const text = await res.text()
  const data = text ? JSON.parse(text) : undefined
  if (res.status === 401 && token) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
  if (!res.ok) throw new Error(data?.message ?? res.statusText)
  return data as { url: string }
}

export function uploadImage(file: Blob, token: string | null) {
  return uploadFile('/uploads/image', file, 'image.webp', token)
}

export function uploadDeck(file: Blob, token: string | null) {
  return uploadFile('/uploads/deck', file, 'deck.pdf', token)
}

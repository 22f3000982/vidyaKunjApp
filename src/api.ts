import { useCallback, useEffect, useState } from 'react'
import type { Errors } from '../shared/rules.ts'

export class ApiError extends Error { constructor(message: string, public status: number, public fields: Errors = {}) { super(message) } }
const OFFLINE = 'No internet. What you typed is still here|इंटरनेट नहीं है। आपका भरा हुआ यहीं है'

export async function api<T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const raw = body instanceof Blob
  let r: Response
  try { r = await fetch('/api' + path, { method, headers: method === 'GET' ? {} : { 'x-vk': '1', ...(body && !raw ? { 'content-type': 'application/json' } : {}) }, body: raw ? body : body === undefined ? undefined : JSON.stringify(body) }) }
  catch { throw new ApiError(OFFLINE, 0) }
  const j = await r.json().catch(() => ({})) as { error?: string; fields?: Errors }
  if (r.status === 401 && path !== '/login' && path !== '/me') { location.href = '/'; }
  if (!r.ok) throw new ApiError(j.error ?? 'Something went wrong|कुछ गड़बड़ हुई', r.status, j.fields)
  return j as T
}
/** Loads data for a page. `reload` fetches it again without blanking the page. */
export function useData<T>(path: string | null) {
  const [s, set] = useState<{ data?: T; error?: ApiError; path?: string | null }>({}), [n, again] = useState(0)
  useEffect(() => { if (!path) return; let live = true; api<T>(path).then(data => live && set({ data, path }), error => live && set(o => ({ ...o, error, path }))); return () => { live = false } }, [path, n])
  return { data: s.data, error: s.error, stale: s.path !== path, reload: useCallback(() => again(x => x + 1), []) }
}

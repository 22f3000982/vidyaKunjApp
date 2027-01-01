import { useCallback, useEffect, useState } from 'react'
import type { Errors } from '../shared/rules.ts'

export class ApiError extends Error { constructor(message: string, public status: number, public fields: Errors = {}) { super(message) } }
const OFFLINE = 'No internet. What you typed is still here|इंटरनेट नहीं है। आपका भरा हुआ यहीं है'

export async function api<T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const raw = body instanceof Blob
  let r: Response
  try { r = await fetch('/api' + path, { method, headers: method === 'GET' ? {} : { 'x-vk': '1', ...(body && !raw ? { 'content-type': 'application/json' } : {}) }, body: raw ? body : body === undefined ? undefined : JSON.stringify(body) }) }
  catch { throw new ApiError(OFFLINE, 0) }
  if (method !== 'GET') forget()
  const j = await r.json().catch(() => ({})) as { error?: string; fields?: Errors }
  if (r.status === 401 && !j.fields && path !== '/login' && path !== '/me') { location.href = '/'; }
  if (!r.ok) throw new ApiError(j.error ?? 'Something went wrong|कुछ गड़बड़ हुई', r.status, j.fields)
  return j as T
}
/* ---- faster pages ---- */
/** Lists that may show their last state for a moment while the new one loads. Pages where people edit, and tests with a clock, always wait for fresh data. */
const KEEP = /^\/(home|my|my\/(fees|results|coming)|notices|notes|incidents|timetable|batches|students|tests|fees\/dues)(\?.*)?$/
const shelf = new Map<string, unknown>(), early = new Map<string, Promise<unknown>>()
let turn = 0
/** After any change nothing old is shown again. */
const forget = () => { turn++; shelf.clear(); early.clear() }
export async function get<T>(path: string): Promise<T> {
  const t = turn, e = early.get(path); early.delete(path)
  const data = await (e ? e.catch(why => { if (why === 401 && path === '/me') throw new ApiError('', 401); return api<T>(path) }) : api<T>(path)) as T
  if (t === turn && KEEP.test(path)) { if (shelf.size > 60) shelf.clear(); shelf.set(path, data) }
  return data
}
/** Asks for data before the page that needs it is ready. */
export function warm(...paths: string[]) {
  for (const p of paths) { const r = fetch('/api' + p).then(r => r.ok ? r.json() : Promise.reject(r.status)); r.catch(() => {}); early.set(p, r) }
  setTimeout(() => { for (const p of paths) early.delete(p) }, 8000)
}
const open = new Set<() => void>()
/** Everything on the screen asks for its data again. Only for pages where nobody is typing. */
export const refresh = () => { forget(); for (const f of open) f() }
/** Loads data for a page. `reload` fetches it again without blanking the page. */
export function useData<T>(path: string | null) {
  const [s, set] = useState<{ data?: T; error?: ApiError; path?: string | null }>({}), [n, again] = useState(0), old = path && s.path !== path ? shelf.get(path) as T | undefined : undefined
  useEffect(() => { if (!path) return; let live = true; get<T>(path).then(data => live && set({ data, path }), error => live && set(o => ({ ...o, error, path }))); return () => { live = false } }, [path, n])
  useEffect(() => { const f = () => again(x => x + 1); open.add(f); return () => { open.delete(f) } }, [])
  return { data: old ?? s.data, error: old === undefined ? s.error : undefined, stale: old === undefined && s.path !== path, reload: useCallback(() => again(x => x + 1), []) }
}

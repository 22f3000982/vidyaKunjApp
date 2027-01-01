import { readdirSync, readFileSync } from 'node:fs'
import { getPlatformProxy } from 'wrangler'
import type { Env } from '../worker/env.ts'
import app from '../worker/index.ts'

export async function world() {
  const p = await getPlatformProxy<Env>({ persist: false, configPath: 'wrangler.jsonc' }), k = (n: number) => btoa(String.fromCharCode(...new Uint8Array(32).fill(n)))
  const env = { ...p.env, DATA_KEY: k(1), PEPPER: k(2), SETUP_KEY: 'open-sesame', OMR_KEY: 'test-omr-key-0123456789' } as Env
  for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort()) for (const s of readFileSync('migrations/' + f, 'utf8').split('--> statement-breakpoint')) await env.DB.prepare(s.replace(/^--.*$/gm, '').trim()).run()
  /** A browser with its own cookie. */
  const browser = (ip = '1.1.1.1') => {
    let cookie = ''
    const call = async (method: string, path: string, body?: unknown, extra: Record<string, string> = {}) => {
      const raw = body instanceof Uint8Array
      const r = await app.request('http://vk.test/api' + path, { method, headers: { ...(method === 'GET' ? {} : { 'x-vk': '1' }), ...(body && !raw ? { 'content-type': 'application/json' } : {}), 'cf-connecting-ip': ip, cookie, ...extra }, body: raw ? (body as BodyInit) : body ? JSON.stringify(body) : undefined }, env)
      const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0]
      const t = await r.clone().text(); let json: any = null; try { json = JSON.parse(t) } catch {}
      return { status: r.status, json, headers: r.headers, text: t }
    }
    return { get: (p: string) => call('GET', p), post: (p: string, b: unknown = {}, h = {}) => call('POST', p, b, h), patch: (p: string, b: unknown) => call('PATCH', p, b), put: (p: string, b: Uint8Array) => call('PUT', p, b), call }
  }
  return { env, browser, stop: () => p.dispose() }
}
/** Test keys stand in for stretched passwords. */
export const key = (s: string) => btoa(s.padEnd(32, '.').slice(0, 32))
export const jpg = (n = 2000) => { const b = new Uint8Array(n); b.set([0xff, 0xd8, 0xff, 0xe0]); return b }
export const pdf = (n = 2000) => { const b = new Uint8Array(n); b.set([...'%PDF-1.4'].map(c => c.charCodeAt(0))); return b }

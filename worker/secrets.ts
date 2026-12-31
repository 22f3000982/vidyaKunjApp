import type { Env } from './env.ts'

const te = new TextEncoder()
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b)))
const un64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))

export const random = (n = 32) => b64(crypto.getRandomValues(new Uint8Array(n))).replace(/[+/=]/g, c => ({ '+': '-', '/': '_', '=': '' })[c]!)
export const sha = async (v: string) => b64(await crypto.subtle.digest('SHA-256', te.encode(v)))

/** Keyed hash: useless to anyone who has the database but not PEPPER. `use` keeps different purposes apart. */
export async function keyed(env: Env, use: string, v: string) {
  const k = await crypto.subtle.importKey('raw', un64(env.PEPPER), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return b64(await crypto.subtle.sign('HMAC', k, te.encode(use + '\0' + v)))
}
export function same(a: string, b: string) {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}
const dataKey = (env: Env) => crypto.subtle.importKey('raw', un64(env.DATA_KEY), 'AES-GCM', false, ['encrypt', 'decrypt'])
export async function seal(env: Env, v: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  return b64(iv) + '.' + b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await dataKey(env), te.encode(v)))
}
export async function open(env: Env, v: string) {
  const [iv, d] = v.split('.')
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(iv) }, await dataKey(env), un64(d)))
}
export const passHash = (env: Env, salt: string, key: string) => keyed(env, 'password', salt + '\0' + key)

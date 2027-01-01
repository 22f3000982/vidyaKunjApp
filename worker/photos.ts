// Where photos and papers are kept: R2 if it is on in Cloudflare, otherwise KV, which is free and needs no card.
import type { Env } from './env.ts'

export const hasPlace = (env: Env) => !!(env.FILES ?? env.PHOTOS)
export async function savePhoto(env: Env, key: string, b: Uint8Array<ArrayBuffer>, mime: string) {
  if (env.FILES) await env.FILES.put(key, b, { httpMetadata: { contentType: mime } })
  else await env.PHOTOS!.put(key, b.buffer)
}
/** Looks in both, because R2 may have been switched on later. */
export const readPhoto = async (env: Env, key: string): Promise<BodyInit | null> => (await env.FILES?.get(key))?.body ?? await env.PHOTOS?.get(key, 'stream') ?? null
export const dropPhoto = (env: Env, key: string) => Promise.all([env.FILES?.delete(key), env.PHOTOS?.delete(key)])

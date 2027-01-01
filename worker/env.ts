import { drizzle } from 'drizzle-orm/d1'
import type { Context } from 'hono'
import * as schema from './schema.ts'

export type Env = { DB: D1Database; /** Photos and papers. The app also runs without it: only adding files is off. */ FILES?: R2Bucket; PHOTOS?: KVNamespace; DATA_KEY: string; PEPPER: string; SETUP_KEY: string; /** Shared with the OMR app's server. Without it, nothing can be sent in. */ OMR_KEY?: string }
export type Role = 'owner' | 'admin' | 'teacher' | 'student'
export type User = { role: Role; id: number; name: string; mustChange: boolean; active: boolean }
export type App = { Bindings: Env; Variables: { user: User } }
export type Ctx = Context<App>

export const db = (c: { env: Env }) => drizzle(c.env.DB, { schema })

/** Work that is done once a month. What is already done is remembered, so most requests need not ask the database. */
const done = new WeakMap<D1Database, Record<string, string>>()
export const doneUpTo = (c: { env: Env }, key: string) => done.get(c.env.DB)?.[key] ?? ''
export const setDone = (c: { env: Env }, key: string, month: string) => { done.set(c.env.DB, { ...done.get(c.env.DB), [key]: month }) }

/** A problem the person can fix. `message` is "English|Hindi"; `fields` points at form boxes. */
export class Problem extends Error {
  constructor(public status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 503, message: string, public fields?: Record<string, string>) { super(message) }
}
export const notFound = () => new Problem(404, 'Not found|नहीं मिला')

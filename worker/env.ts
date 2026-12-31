import { drizzle } from 'drizzle-orm/d1'
import type { Context } from 'hono'
import * as schema from './schema.ts'

export type Env = { DB: D1Database; FILES: R2Bucket; DATA_KEY: string; PEPPER: string; SETUP_KEY: string }
export type Role = 'owner' | 'admin' | 'teacher' | 'student'
export type User = { role: Role; id: number; name: string; mustChange: boolean; active: boolean }
export type App = { Bindings: Env; Variables: { user: User } }
export type Ctx = Context<App>

export const db = (c: { env: Env }) => drizzle(c.env.DB, { schema })

/** A problem the person can fix. `message` is "English|Hindi"; `fields` points at form boxes. */
export class Problem extends Error {
  constructor(public status: 400 | 401 | 403 | 404 | 409 | 413 | 429, message: string, public fields?: Record<string, string>) { super(message) }
}
export const notFound = () => new Problem(404, 'Not found|नहीं मिला')

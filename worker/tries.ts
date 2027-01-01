// Counting of wrong tries.
import { sql } from 'drizzle-orm'
import { type Ctx, db, Problem } from './env.ts'
import { loginTries } from './schema.ts'

const LOCK = 15 * 60_000
export const DAY = 86400_000
const locked = (wait: number) => new Problem(429, wait > LOCK ? 'Too many wrong tries today. Ask the office, or try tomorrow|आज कई बार गलत हुआ। कार्यालय से कहें, या कल कोशिश करें' : 'Too many wrong tries. Wait 15 minutes|कई बार गलत हुआ। 15 मिनट रुकें')
/** Counts the try before checking it, so many tries sent together cannot slip through. */
export async function countTry(c: Ctx, key: string, max: number, wait = LOCK) {
  const now = Date.now()
  const r = await db(c).insert(loginTries).values({ key, count: 1, resetAt: now + wait }).onConflictDoUpdate({
    target: loginTries.key, set: { count: sql`case when ${loginTries.resetAt} < ${now} then 1 else ${loginTries.count} + 1 end`, resetAt: sql`case when ${loginTries.resetAt} < ${now} then ${now + wait} else ${loginTries.resetAt} end` },
  }).returning().get()
  if (r.count > max) throw locked(wait)
}

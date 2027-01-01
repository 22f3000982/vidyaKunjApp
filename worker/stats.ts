// What only the owner sees: how the coaching is growing, and how full the free plan is.
import { like, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { addMonth, months, today } from '../shared/rules.ts'
import { only } from './auth.ts'
import { type App, type Ctx, db } from './env.ts'
import { hasPlace } from './photos.ts'
import { files, settings } from './schema.ts'

/** Cloudflare's free plan. */
const FREE = { db: 500e6, files: 10e9, kv: 1e9, hits: 100_000 }, EVERY = 20
/** Cloudflare counts a day from 5:30 in the morning in India. */
const utcDay = (ago = 0) => new Date(Date.now() - ago * 86400_000).toISOString().slice(0, 10)
/** Counts about one request in twenty, and adds twenty for it, so that counting costs next to nothing. */
export function countHit(c: Ctx) {
  if (Math.random() * EVERY >= 1) return
  try { c.executionCtx.waitUntil(db(c).insert(settings).values({ key: 'hits:' + utcDay(), value: String(EVERY) }).onConflictDoUpdate({ target: settings.key, set: { value: sql`cast(value as integer) + ${EVERY}` } }).run().catch(() => {})) } catch { /* no worker around it, as in tests */ }
}
const dbBytes = async (c: Ctx) => Number((await c.env.DB.prepare('select 1').all()).meta.size_after) || 0
async function space(c: Ctx) {
  const [size, f, hits] = await Promise.all([dbBytes(c), db(c).select({ n: sql<number>`count(*)`, b: sql<number>`coalesce(sum(bytes), 0)` }).from(files).get(), db(c).select().from(settings).where(like(settings.key, 'hits:%'))])
  const on = (d: string) => Number(hits.find(h => h.key === 'hits:' + d)?.value ?? 0)
  return { db: { used: size, free: FREE.db }, files: { used: f!.b, free: c.env.FILES ? FREE.files : FREE.kv, count: f!.n, on: hasPlace(c.env) }, hits: { today: on(utcDay()), most: Math.max(0, ...Array.from({ length: 7 }, (_, i) => on(utcDay(i)))), free: FREE.hits } }
}
/** Names what has passed 70% of the free plan, for the home page. */
export async function fullSoon(c: Ctx) { const s = await space(c); return ([['db', s.db.used / s.db.free], ['files', s.files.used / s.files.free], ['hits', s.hits.most / s.hits.free]] as const).filter(x => x[1] >= 0.7).map(([what, part]) => ({ what, pct: Math.round(part * 100) })) }

export const statsRoutes = new Hono<App>()
statsRoutes.use(only('owner'))
statsRoutes.get('/', async c => {
  const q = db(c), t = today(), now = t.slice(0, 7), from = addMonth(now, -11), day1 = from + '-01', back30 = new Date(Date.parse(t) - 30 * 86400_000).toISOString().slice(0, 10), key = 'size:' + now
  const s = await space(c)
  await q.insert(settings).values({ key, value: String(s.db.used) + '@' + t }).onConflictDoNothing()
  const [people, joins, leaves, money, out, batches, staff, phones, rows, sizes] = await Promise.all([
    q.all<{ active: number; gone: number; fresh: number }>(sql`select coalesce(sum(active), 0) active, coalesce(sum(active = 0), 0) gone, coalesce(sum((select min(e.start_on) from enrolments e where e.student_id = students.id) >= ${back30}), 0) fresh from students`),
    q.all<{ m: string; n: number }>(sql`select substr(d, 1, 7) m, count(*) n from (select min(start_on) d from enrolments group by student_id) where d >= ${day1} group by 1`),
    q.all<{ m: string; n: number }>(sql`select substr(left_on, 1, 7) m, count(*) n from students where active = 0 and left_on >= ${day1} group by 1`),
    q.all<{ m: string; n: number }>(sql`select substr(paid_on, 1, 7) m, sum(amount) n from payments where cancelled_at is null and paid_on >= ${day1} group by 1`),
    q.all<{ m: string; n: number }>(sql`select substr(spent_on, 1, 7) m, sum(amount) n from spends where cancelled_at is null and spent_on >= ${day1} group by 1`),
    q.all(sql`select b.id, b.code, b.seats, count(s.id) students, coalesce(sum(o.due), 0) due, coalesce(sum(o.due > 0), 0) owing, (select round(100.0 * sum(x.average) / sum(x.out_of)) from tests x join test_batches y on y.test_id = x.id where y.batch_id = b.id and x.published_at is not null and x.average is not null) score
      from batches b left join enrolments e on e.batch_id = b.id and e.end_on is null left join students s on s.id = e.student_id and s.active = 1 left join (select student_id, sum(amount - waived - paid) due from charges where amount > waived + paid and due_on <= ${t} group by student_id) o on o.student_id = s.id where b.active = 1 group by b.id order by b.code`),
    q.all(sql`select p.id, p.name, p.role, p.must_change waiting, (select max(a.at) from audit a where a.actor like p.role || ':' || p.id || ' %') last, (select count(*) from audit a where a.actor like p.role || ':' || p.id || ' %' and a.at >= ${back30} and a.action not like 'login%') work from staff p where p.active = 1 and p.role <> 'owner' order by p.role, p.name`),
    q.all<{ n: number }>(sql`select count(distinct l.student_id) n from logins l join students s on s.id = l.student_id and s.active = 1`),
    q.all<Record<string, number>>(sql`select (select count(*) from students) students, (select count(*) from payments) payments, (select count(*) from tests) tests, (select count(*) from marks) marks, (select count(*) from audit) log`),
    q.select().from(settings).where(like(settings.key, 'size:%')).orderBy(settings.key),
    q.delete(settings).where(sql`key like 'hits:%' and key < ${'hits:' + utcDay(40)}`),
  ])
  const at = (l: { m: string; n: number }[], m: string) => l.find(x => x.m === m)?.n ?? 0
  // How long the space lasts at the speed since the first time this page was opened. Needs a month to say anything.
  const [b0, d0] = (sizes[0]?.value ?? '0@' + t).split('@'), days = (Date.parse(t) - Date.parse(d0)) / 86400_000, grow = days >= 30 ? Math.max(0, (s.db.used - +b0) / days) : null
  return c.json({ people: { ...people[0], phones: phones[0].n }, months: months(from, now).map(m => ({ month: m, joined: at(joins, m), left: at(leaves, m), in: at(money, m), out: at(out, m) })), batches, staff, rows: rows[0], space: { ...s, daysLeft: grow ? Math.round((s.db.free - s.db.used) / grow) : null } })
})


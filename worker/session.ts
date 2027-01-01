// The new school year: planned at leisure, then done in one step on or after its first day.
import { and, asc, eq, isNull, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { sessionPlan, splitParts, today } from '../shared/rules.ts'
import { note, only } from './auth.ts'
import { type App, type Ctx, db, notFound, Problem } from './env.ts'
import { monthCharges, upToDate } from './fees.ts'
import { academicSessions, batches, batchSubjects, charges, enrolments, feePlans, lessons, settings, students } from './schema.ts'

const KEY = 'nextSession'
const after = (d: string, n: number) => new Date(Date.parse(d) + n * 86400_000).toISOString().slice(0, 10)
async function years(c: Ctx) {
  const now = await db(c).select().from(academicSessions).where(eq(academicSessions.current, true)).get()
  if (!now) throw notFound()
  const startsOn = after(now.endsOn, 1), y = +startsOn.slice(0, 4)
  return { now, next: { name: `${y}–${String(y + 1).slice(2)}`, startsOn, endsOn: after(`${y + 1}${startsOn.slice(4)}`, -1) } }
}
/** The name of the next session, from a month before it starts. */
export async function planSoon(c: Ctx) { const { next } = await years(c).catch(() => ({ next: null })); return next && today() >= after(next.startsOn, -31) ? next.name : null }
const saved = async (c: Ctx) => { const v = (await db(c).select().from(settings).where(eq(settings.key, KEY)).get())?.value; const p = v ? sessionPlan.safeParse(JSON.parse(v)) : null; return p?.success ? p.data : null }
const list = (c: Ctx, session: number) => db(c).select({ id: batches.id, code: batches.code, className: batches.className, seats: batches.seats, students: sql<number>`(select count(*) from enrolments e join students s on s.id = e.student_id where e.batch_id = batches.id and e.end_on is null and s.active = 1)`.as('n_students') }).from(batches).where(and(eq(batches.sessionId, session), eq(batches.active, true))).orderBy(batches.code)

export const sessionRoutes = new Hono<App>()
sessionRoutes.use(only('admin'))
sessionRoutes.get('/', async c => {
  const { now, next } = await years(c), plan = await saved(c)
  return c.json({ now: now.name, next, ready: today() >= next.startsOn, plan, batches: await list(c, now.id) })
})
/** Students of one batch, to mark those who are not coming. */
sessionRoutes.get('/batch/:id', async c => {
  const id = Number(c.req.param('id')); if (!Number.isInteger(id) || id < 1) throw notFound()
  await upToDate(c)
  return c.json(await db(c).select({ id: students.id, no: students.roll, name: students.name, father: students.father, due: sql<number>`(select coalesce(sum(x.amount - x.waived - x.paid), 0) from charges x where x.student_id = students.id and x.due_on <= ${today()})`.as('n_due') }).from(students).innerJoin(enrolments, eq(enrolments.studentId, students.id)).where(and(eq(enrolments.batchId, id), isNull(enrolments.endOn), eq(students.active, true))).orderBy(asc(students.name)))
})
sessionRoutes.put('/', async c => {
  const v = sessionPlan.parse(await c.req.json()), value = JSON.stringify(v)
  await db(c).insert(settings).values({ key: KEY, value }).onConflictDoUpdate({ target: settings.key, set: { value } })
  return c.json({ ok: true })
})
sessionRoutes.post('/start', async c => {
  await upToDate(c) // the old year's last months first
  const { now, next } = await years(c), plan = await saved(c), olds = await list(c, now.id), q = db(c)
  // A second tap comes here after the year has already changed.
  if ((await c.req.json<{ next?: string }>()).next !== next.name) throw new Problem(409, 'The new session has already started|नया सत्र शुरू हो चुका है')
  if (today() < next.startsOn) throw new Problem(409, 'The new session has not come yet|नया सत्र अभी नहीं आया')
  const rows = olds.map(b => ({ b, r: plan?.rows.find(r => r.batchId === b.id) })), open = rows.filter(x => !x.r?.mode && x.b.students)
  if (!plan || open.length) throw new Problem(409, `Choose what happens to ${open.map(x => x.b.code).join(', ') || 'each batch'}|${open.map(x => x.b.code).join(', ') || 'हर बैच'} का क्या होगा, चुनें`)
  // [old batch, new code, class, fee or null, test fee, 1 for the first batch with this code, seats]. Two old batches may join into one.
  const seen = new Map<string, number>()
  // Where batches join, the one with a class name, then the biggest, gives the spelling and the timetable.
  const J = [...rows].sort((a, b) => +!a.r?.className - +!b.r?.className || b.b.students - a.b.students).flatMap(({ b, r }) => { if (r?.mode !== 'next') return []; const k = r.code.toLowerCase(), first = seen.has(k) ? 0 : 1; seen.set(k, (seen.get(k) ?? 0) + b.seats); return [[b.id, r.code, r.className, r.fee, r.test, first, 0] as (string | number | null)[]] })
  for (const x of J) x[6] = Math.min(500, seen.get(String(x[1]).toLowerCase())!)
  const j = sql`(select json_extract(value, '$[0]') old, json_extract(value, '$[1]') code, json_extract(value, '$[2]') cls, json_extract(value, '$[3]') fee, json_extract(value, '$[4]') test, json_extract(value, '$[5]') first, json_extract(value, '$[6]') seats, key pos from json_each(${JSON.stringify(J)}))`
  const S = sql<number>`(select id from academic_sessions where name = ${next.name})`, skip = sql`(select value from json_each(${JSON.stringify(plan.skip)}))`, start = next.startsOn, month = start.slice(0, 7)
  /** Everyone who goes on, with the batch that decides the fee: the one they have been in longest. */
  const going = sql`(select e.student_id, min(e.id) eid from enrolments e join ${j} m on m.old = e.batch_id join students s on s.id = e.student_id where e.end_on is null and s.active = 1 and s.id not in ${skip} group by e.student_id)`
  const last = sql`(select max(p.id) from fee_plans p where p.student_id = g.student_id)`
  const yearly = await q.all<{ id: number; amount: number; n: number }>(sql`select g.student_id id, p.amount, max(1, (select count(*) from charges x where x.student_id = p.student_id and x.session_id = p.session_id and x.kind = 'part')) n from ${going} g join fee_plans p on p.id = ${last} where p.type = 'year' and p.amount > 0`)
  const parts = yearly.flatMap(y => splitParts(y.amount, Math.min(12, y.n), start, next.endsOn).map(p => [y.id, p.dueOn, p.amount]))
  await q.batch([
    q.insert(academicSessions).values({ ...next, current: false }), // fails if two people press together, and then nothing below happens
    q.update(academicSessions).set({ current: sql`name = ${next.name}` }),
    q.insert(batches).select(sql`select null, ${S}, m.code, m.cls, m.seats, 1 from ${j} m where m.first = 1`),
    q.insert(batchSubjects).select(sql`select b.id, x.subject, case when (select t.active from staff t where t.id = x.teacher_id) = 1 then x.teacher_id end from ${j} m join batches b on b.session_id = ${S} and b.code = (select f.code from ${j} f where lower(f.code) = lower(m.code) and f.first = 1) join batch_subjects x on x.batch_id = m.old where true order by m.pos`).onConflictDoNothing(),
    ...(plan.lessons ? [q.insert(lessons).select(sql`select null, b.id, l.day, l.starts_at, l.ends_at, l.subject, l.room from ${j} m join batches b on b.session_id = ${S} and b.code = m.code join lessons l on l.batch_id = m.old where m.first = 1`)] : []),
    q.insert(feePlans).select(sql`select null, g.student_id, ${S}, coalesce(p.type, 'month'), coalesce(case when p.type = 'year' then null else m.fee end, (select h.amount from fee_changes h where h.plan_id = p.id and p.type = 'month' order by h.from_month desc limit 1), p.amount), 0, 0, m.test, ${start}, ${month}
      from ${going} g join enrolments e on e.id = g.eid join ${j} m on m.old = e.batch_id left join fee_plans p on p.id = ${last} where coalesce(p.amount, m.fee) is not null`),
    q.update(feePlans).set({ firstMonth: sql`amount` }).where(and(sql`${feePlans.sessionId} = ${S}`, eq(feePlans.type, 'month'))),
    q.insert(enrolments).select(sql`select null, e.student_id, b.id, ${start}, null from enrolments e join ${j} m on m.old = e.batch_id join students s on s.id = e.student_id join batches b on b.session_id = ${S} and lower(b.code) = lower(m.code) where e.end_on is null and s.active = 1 and s.id not in ${skip} group by e.student_id, b.id`),
    q.update(students).set({ active: false, leftOn: start }).where(and(eq(students.active, true), sql`students.id in (select e.student_id from enrolments e join batches b on b.id = e.batch_id where b.session_id = ${now.id} and e.end_on is null)`, sql`students.id not in (select e.student_id from enrolments e join batches b on b.id = e.batch_id where b.session_id = ${S})`)),
    q.update(enrolments).set({ endOn: sql`max(start_on, ${start})` }).where(and(isNull(enrolments.endOn), sql`${enrolments.batchId} in (select id from batches where session_id = ${now.id})`)),
    q.insert(charges).select(sql`select null, p.student_id, p.session_id, 'test', null, '', ${start}, p.test, 0, 0, '' from fee_plans p where p.session_id = ${S} and p.test > 0`),
    q.insert(charges).select(sql`select null, json_extract(value, '$[0]'), ${S}, 'part', null, '', json_extract(value, '$[1]'), json_extract(value, '$[2]'), 0, 0, '' from json_each(${JSON.stringify(parts)}) where true`),
    monthCharges(c, null, month, today().slice(0, 7)),
    q.delete(settings).where(eq(settings.key, KEY)), note(c, 'session.start', 'session', null, `${now.name} → ${next.name}: ${rows.filter(x => x.r).map(x => `${x.b.code} → ${x.r!.mode === 'next' ? x.r!.code : 'finished'}`).join(', ')}`),
  ] as unknown as Parameters<typeof q.batch>[0])
  return c.json({ ok: true })
})

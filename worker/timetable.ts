import { and, asc, eq, gt, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { lessonForm } from '../shared/rules.ts'
import { note, only } from './auth.ts'
import { type App, type Ctx, db, notFound, Problem } from './env.ts'
import { academicSessions, batches, batchSubjects, enrolments, lessons, staff } from './schema.ts'

const num = (v: string | undefined) => { const n = Number(v); if (!Number.isInteger(n) || n < 1) throw notFound(); return n }
const clock = (v: string) => `${+v.slice(0, 2) % 12 || 12}:${v.slice(3)} ${+v.slice(0, 2) < 12 ? 'am' : 'pm'}`
const DAYS = ['', 'Monday|सोमवार', 'Tuesday|मंगलवार', 'Wednesday|बुधवार', 'Thursday|गुरुवार', 'Friday|शुक्रवार', 'Saturday|शनिवार', 'Sunday|रविवार'].map(d => d.split('|'))
/** Lessons of open batches, with the teacher who has that subject in the batch. */
const all = (c: Ctx) => db(c).select({ id: lessons.id, batchId: lessons.batchId, code: batches.code, day: lessons.day, startsAt: lessons.startsAt, endsAt: lessons.endsAt, subject: lessons.subject, room: lessons.room, teacherId: batchSubjects.teacherId, teacher: staff.name }).from(lessons)
  .innerJoin(batches, eq(batches.id, lessons.batchId)).innerJoin(academicSessions, eq(academicSessions.id, batches.sessionId)).leftJoin(batchSubjects, and(eq(batchSubjects.batchId, lessons.batchId), sql`lower(${batchSubjects.subject}) = lower(${lessons.subject})`)).leftJoin(staff, eq(staff.id, batchSubjects.teacherId)).$dynamic()
const current = and(eq(batches.active, true), eq(academicSessions.current, true))

export const lessonRoutes = new Hono<App>()
/** The office sees every class, a teacher own classes, a student the classes of own batches. */
lessonRoutes.get('/', only('admin', 'teacher', 'student'), async c => {
  const u = c.var.user
  if (!u.active) return c.json([])
  const mine = u.role === 'teacher' ? eq(batchSubjects.teacherId, u.id) : u.role === 'student' ? inArray(lessons.batchId, db(c).select({ id: enrolments.batchId }).from(enrolments).where(and(eq(enrolments.studentId, u.id), isNull(enrolments.endOn)))) : undefined
  return c.json(await all(c).where(and(current, mine)).orderBy(asc(lessons.day), asc(lessons.startsAt), asc(batches.code)))
})

async function save(c: Ctx, id?: number) {
  const v = lessonForm.parse(await c.req.json()), b = await db(c).select({ code: batches.code }).from(batches).where(and(eq(batches.id, v.batchId), eq(batches.active, true))).get()
  if (!b || (id && (v.days.length !== 1 || !(await db(c).select({ id: lessons.id }).from(lessons).where(eq(lessons.id, id)).get())))) throw notFound()
  const days = [...new Set(v.days)], who = (await db(c).select({ id: batchSubjects.teacherId }).from(batchSubjects).where(and(eq(batchSubjects.batchId, v.batchId), sql`lower(${batchSubjects.subject}) = ${v.subject.toLowerCase()}`)).get())?.id
  const hit = await all(c).where(and(current, inArray(lessons.day, days), lt(lessons.startsAt, v.endsAt), gt(lessons.endsAt, v.startsAt), ...(id ? [ne(lessons.id, id)] : []), or(eq(lessons.batchId, v.batchId), ...(who ? [eq(batchSubjects.teacherId, who)] : []), ...(v.room ? [sql`lower(${lessons.room}) = ${v.room.toLowerCase()}`] : [])))).limit(1).get()
  if (hit) {
    const same = hit.batchId === v.batchId, busy = !same && !!who && hit.teacherId === who, at = `${clock(hit.startsAt)}–${clock(hit.endsAt)}`, [en, hi] = DAYS[hit.day]
    const text = same ? `${hit.code} already has ${hit.subject} on ${en}, ${at}|${hi} ${at} में ${hit.code} की ${hit.subject} की क्लास पहले से है` : busy ? `${hit.teacher} is with ${hit.code} on ${en}, ${at}|${hi} ${at} में ${hit.teacher} ${hit.code} में हैं` : `Room ${hit.room} has ${hit.code} on ${en}, ${at}|${hi} ${at} में कमरा ${hit.room} में ${hit.code} है`
    throw new Problem(409, 'Two classes come together|दो क्लास टकरा रही हैं', { [same ? 'startsAt' : busy ? 'subject' : 'room']: text })
  }
  const row = { batchId: v.batchId, startsAt: v.startsAt, endsAt: v.endsAt, subject: v.subject, room: v.room }, log = note(c, id ? 'class.edit' : 'class.add', 'batch', v.batchId, `${b.code}, ${v.subject}, ${days.map(d => DAYS[d][0].slice(0, 3)).join(' ')}, ${v.startsAt}–${v.endsAt}${v.room ? `, room ${v.room}` : ''}`)
  if (id) await db(c).batch([db(c).update(lessons).set({ ...row, day: days[0] }).where(eq(lessons.id, id)), log])
  else await db(c).batch([log, ...days.map(day => db(c).insert(lessons).values({ ...row, day }))])
  return c.json({ ok: true }, id ? 200 : 201)
}
lessonRoutes.post('/', only('admin'), c => save(c))
lessonRoutes.put('/:id', only('admin'), c => save(c, num(c.req.param('id'))))
lessonRoutes.delete('/:id', only('admin'), async c => {
  const id = num(c.req.param('id')), l = await db(c).select().from(lessons).where(eq(lessons.id, id)).get()
  if (!l) throw notFound()
  await db(c).batch([db(c).delete(lessons).where(eq(lessons.id, id)), note(c, 'class.remove', 'batch', l.batchId, `${l.subject}, ${DAYS[l.day][0]}, ${l.startsAt}–${l.endsAt}`)])
  return c.json({ ok: true })
})

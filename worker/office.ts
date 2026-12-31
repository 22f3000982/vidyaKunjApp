import { and, desc, eq, inArray, isNull, lt, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { batchForm, newKey, staffEdit, staffNew } from '../shared/rules.ts'
import { note, only } from './auth.ts'
import { moneyNow } from './fees.ts'
import { type App, type Ctx, db, notFound, Problem } from './env.ts'
import { academicSessions, audit, batches, batchSubjects, logins, staff, students } from './schema.ts'
import { passHash, random } from './secrets.ts'

const num = (v: string | undefined) => { const n = Number(v); if (!Number.isInteger(n) || n < 1) throw notFound(); return n }
const count = sql<number>`(select count(*) from enrolments e join students s on s.id = e.student_id where e.batch_id = batches.id and e.end_on is null and s.active = 1)`

export const batchRoutes = new Hono<App>()
batchRoutes.get('/', only('admin', 'teacher'), async c => {
  const mine = c.var.user.role === 'teacher' ? [inArray(batches.id, db(c).select({ id: batchSubjects.batchId }).from(batchSubjects).where(eq(batchSubjects.teacherId, c.var.user.id)))] : []
  const rows = await db(c).select({ id: batches.id, code: batches.code, className: batches.className, seats: batches.seats, active: batches.active, session: academicSessions.name, students: count }).from(batches)
    .innerJoin(academicSessions, eq(academicSessions.id, batches.sessionId)).where(and(eq(academicSessions.current, true), ...mine)).orderBy(desc(batches.active), batches.code)
  const subs = rows.length ? await db(c).select({ batchId: batchSubjects.batchId, subject: batchSubjects.subject, teacherId: batchSubjects.teacherId, teacher: staff.name }).from(batchSubjects).leftJoin(staff, eq(staff.id, batchSubjects.teacherId)).where(inArray(batchSubjects.batchId, rows.map(r => r.id))) : []
  return c.json(rows.map(r => ({ ...r, subjects: subs.filter(s => s.batchId === r.id).map(({ batchId: _, ...s }) => s) })))
})
async function saveBatch(c: Ctx, id?: number) {
  const v = batchForm.parse(await c.req.json()), ses = await db(c).select().from(academicSessions).where(eq(academicSessions.current, true)).get()
  const old = id ? await db(c).select().from(batches).where(eq(batches.id, id)).get() : undefined
  if (!ses || (id && !old)) throw notFound()
  const sessionId = old?.sessionId ?? ses.id, twin = await db(c).select({ id: batches.id }).from(batches).where(and(eq(batches.sessionId, sessionId), sql`lower(${batches.code}) = ${v.code.toLowerCase()}`)).get()
  if (twin && twin.id !== id) throw new Problem(409, 'Check the marked boxes|निशान वाले खाने जाँचें', { code: 'This batch already exists|यह बैच पहले से है' })
  const ids = [...new Set(v.subjects.flatMap(s => s.teacherId ?? []))]
  if (ids.length && (await db(c).select({ id: staff.id }).from(staff).where(and(inArray(staff.id, ids), eq(staff.role, 'teacher')))).length !== ids.length) throw notFound()
  const { subjects, ...b } = v, target = id ?? sql<number>`(select max(id) from batches)`, detail = `${v.code}: ${subjects.map(s => s.subject).join(', ')}`
  const rest = [...(id ? [db(c).delete(batchSubjects).where(eq(batchSubjects.batchId, id))] : []), ...subjects.map(s => db(c).insert(batchSubjects).values({ batchId: target, ...s })), note(c, id ? 'batch.edit' : 'batch.add', 'batch', id ?? null, detail)]
  const [[r]] = await db(c).batch([id ? db(c).update(batches).set(b).where(eq(batches.id, id)).returning({ id: batches.id }) : db(c).insert(batches).values({ ...b, sessionId }).returning({ id: batches.id }), ...rest])
  return c.json({ id: r.id }, id ? 200 : 201)
}
batchRoutes.post('/', only('admin'), c => saveBatch(c))
batchRoutes.patch('/:id', only('admin'), c => saveBatch(c, num(c.req.param('id'))))
batchRoutes.post('/:id/active', only('admin'), async c => {
  const id = num(c.req.param('id')), { active } = await c.req.json<{ active: boolean }>(), b = await db(c).select({ code: batches.code, n: count }).from(batches).where(eq(batches.id, id)).get()
  if (!b) throw notFound()
  if (!active && b.n) throw new Problem(409, `${b.n} students are still in this batch. Move them first|इस बैच में ${b.n} छात्र हैं। पहले उन्हें दूसरे बैच में भेजें`)
  await db(c).batch([db(c).update(batches).set({ active: !!active }).where(eq(batches.id, id)), note(c, active ? 'batch.open' : 'batch.close', 'batch', id, b.code)])
  return c.json({ ok: true })
})

/** Admins look after teachers. Only the owner sees or touches admins, and nobody sees the owner. */
export const staffRoutes = new Hono<App>()
staffRoutes.use(only('admin'))
const mayManage = (c: Ctx, role: string) => role === 'teacher' || (role === 'admin' && c.var.user.role === 'owner')
async function person(c: Ctx) {
  const p = await db(c).select().from(staff).where(eq(staff.id, num(c.req.param('id')))).get()
  if (!p || !mayManage(c, p.role)) throw notFound()
  return p
}
const shown = { id: staff.id, role: staff.role, name: staff.name, email: staff.email, mobile: staff.mobile, subjects: staff.subjects, payType: staff.payType, payAmount: staff.payAmount, active: staff.active, mustChange: staff.mustChange, createdAt: staff.createdAt }
staffRoutes.get('/', async c => {
  const role = c.req.query('role') === 'admin' ? 'admin' : 'teacher'
  if (!mayManage(c, role)) throw new Problem(403, 'You cannot open this|आप यह नहीं खोल सकते')
  const rows = await db(c).select(shown).from(staff).where(eq(staff.role, role)).orderBy(desc(staff.active), staff.name)
  const subs = await db(c).select({ teacherId: batchSubjects.teacherId, subject: batchSubjects.subject, batchId: batches.id, code: batches.code }).from(batchSubjects).innerJoin(batches, eq(batches.id, batchSubjects.batchId)).where(eq(batches.active, true))
  return c.json(rows.map(r => ({ ...r, batches: subs.filter(s => s.teacherId === r.id).map(({ teacherId: _, ...s }) => s) })))
})
const usedEmail = { email: 'This email already has an account|इस ईमेल का खाता पहले से है' }
staffRoutes.post('/', async c => {
  const v = staffNew.parse(await c.req.json())
  if (!mayManage(c, v.role)) throw new Problem(403, 'You cannot open this|आप यह नहीं खोल सकते')
  if (await db(c).select({ id: staff.id }).from(staff).where(eq(staff.email, v.email)).get()) throw new Problem(409, 'Check the marked boxes|निशान वाले खाने जाँचें', usedEmail)
  const { key, ...p } = v, salt = random(16)
  const [[r]] = await db(c).batch([db(c).insert(staff).values({ ...p, salt, passHash: await passHash(c.env, salt, key) }).returning({ id: staff.id }), note(c, `${v.role}.add`, 'staff', null, `${v.name}, ${v.email}`)])
  return c.json({ id: r.id }, 201)
})
staffRoutes.patch('/:id', async c => {
  const p = await person(c), v = staffEdit.parse(await c.req.json()), ch = (Object.keys(v) as (keyof typeof v)[]).filter(k => v[k] !== p[k])
  if (ch.length) await db(c).batch([db(c).update(staff).set(v).where(eq(staff.id, p.id)), note(c, `${p.role}.edit`, 'staff', p.id, ch.map(k => `${k}: ${p[k] || '–'} → ${v[k] || '–'}`).join('; '))])
  return c.json({ ok: true })
})
staffRoutes.post('/:id/active', async c => {
  const p = await person(c), { active } = await c.req.json<{ active: boolean }>()
  await db(c).batch([db(c).update(staff).set({ active: !!active }).where(eq(staff.id, p.id)), db(c).delete(logins).where(eq(logins.staffId, p.id)), note(c, `${p.role}.${active ? 'open' : 'close'}`, 'staff', p.id, p.name)])
  return c.json({ ok: true })
})
staffRoutes.post('/:id/password', async c => {
  const p = await person(c), { key } = newKey.parse(await c.req.json()), salt = random(16)
  await db(c).batch([db(c).update(staff).set({ salt, passHash: await passHash(c.env, salt, key), mustChange: true }).where(eq(staff.id, p.id)), db(c).delete(logins).where(eq(logins.staffId, p.id)), note(c, `${p.role}.newPassword`, 'staff', p.id, p.name)])
  return c.json({ ok: true })
})

export const homeRoutes = new Hono<App>()
homeRoutes.get('/home', only('admin'), async c => {
  const n = <T,>(q: T) => q, month = new Date(Date.now() - 30 * 86400_000).toISOString()
  const [[s], [b], [t], [noBatch]] = await db(c).batch([
    db(c).select({ active: n(sql<number>`coalesce(sum(active = 1), 0)`), fresh: sql<number>`coalesce(sum(active = 1 and created_at >= ${month}), 0)`,
      incomplete: sql<number>`coalesce(sum(active = 1 and (mother = '' or address = '' or school = '' or email is null or not exists(select 1 from files f where f.student_id = students.id and f.kind = 'photo'))), 0)` }).from(students),
    db(c).select({ n: sql<number>`count(*)` }).from(batches).innerJoin(academicSessions, eq(academicSessions.id, batches.sessionId)).where(and(eq(batches.active, true), eq(academicSessions.current, true))),
    db(c).select({ n: sql<number>`count(*)` }).from(staff).where(and(eq(staff.role, 'teacher'), eq(staff.active, true))),
    db(c).select({ n: sql<number>`count(*)` }).from(batchSubjects).innerJoin(batches, eq(batches.id, batchSubjects.batchId)).where(and(isNull(batchSubjects.teacherId), eq(batches.active, true))),
  ])
  return c.json({ students: s.active, fresh: s.fresh, incomplete: s.incomplete, batches: b.n, teachers: t.n, noTeacher: noBatch.n, ...(await moneyNow(c)) })
})
homeRoutes.get('/log', only('owner'), async c => {
  const before = Number(c.req.query('before')) || 0
  return c.json(await db(c).select().from(audit).where(before ? lt(audit.id, before) : undefined).orderBy(desc(audit.id)).limit(50))
})

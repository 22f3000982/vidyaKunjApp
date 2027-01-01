// Notes, notices and discipline: what the office and teachers put up for students.
import { and, desc, eq, exists, inArray, isNull, notExists, or, type SQL, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { incidentClose, incidentForm, materialForm, noticeForm } from '../shared/rules.ts'
import { note, only } from './auth.ts'
import { type App, type Ctx, db, notFound, Problem } from './env.ts'
import { nameFor } from './fees.ts'
import { academicSessions, batches, enrolments, incidents, materialBatches, materials, noticeBatches, notices, staff, students } from './schema.ts'
import { inMyBatch, teaches } from './students.ts'

const num = (v: string | undefined) => { const n = Number(v); if (!Number.isInteger(n) || n < 1) throw notFound(); return n }
/** The batches a teacher teaches in, or a student is in. */
const ofMine = (c: Ctx) => c.var.user.role === 'teacher' ? teaches(c) : db(c).select({ id: enrolments.batchId }).from(enrolments).where(and(eq(enrolments.studentId, c.var.user.id), isNull(enrolments.endOn)))
const office = (c: Ctx) => c.var.user.role === 'owner' || c.var.user.role === 'admin'
/** Checks that the batches are open, of this session, and a teacher's own. */
async function chosen(c: Ctx, ids: number[]) {
  const found = await db(c).select({ id: batches.id, code: batches.code }).from(batches).innerJoin(academicSessions, eq(academicSessions.id, batches.sessionId)).where(and(eq(batches.active, true), eq(academicSessions.current, true), inArray(batches.id, ids), ...(office(c) ? [] : [inArray(batches.id, teaches(c))])))
  if (found.length !== ids.length) throw new Problem(400, 'Check the marked boxes|निशान वाले खाने जाँचें', { batchIds: 'Choose a batch|बैच चुनें' })
  return found.map(b => b.code).join(' + ')
}
const page = (c: Ctx) => Math.max(1, Math.min(1000, Number(c.req.query('page')) || 1)), PAGE = 25

/* ---- notes ---- */
export const materialRoutes = new Hono<App>()
materialRoutes.use(only('admin', 'teacher', 'student'))
materialRoutes.get('/', async c => {
  if (!c.var.user.active) return c.json({ total: 0, page: 1, size: PAGE, rows: [], subjects: [] })
  const p = page(c), { batch = '', subject = '', q = '' } = c.req.query(), inBatch = (x: SQL) => exists(db(c).select({ x: sql`1` }).from(materialBatches).where(and(eq(materialBatches.materialId, materials.id), x)))
  const mine = office(c) ? [inBatch(sql`${materialBatches.batchId} in (select b.id from batches b join academic_sessions a on a.id = b.session_id where a.current = 1)`)] : [inBatch(inArray(materialBatches.batchId, ofMine(c)))]
  const w: SQL[] = [...mine], term = q.trim().slice(0, 60).replace(/[%_\\]/g, '')
  if (batch) w.push(inBatch(eq(materialBatches.batchId, num(batch)))); if (subject) w.push(sql`lower(${materials.subject}) = ${subject.slice(0, 40).toLowerCase()}`); if (term) w.push(sql`${materials.title} like ${`%${term}%`}`)
  const [rows, [{ n }], subs] = await db(c).batch([
    db(c).select({ id: materials.id, title: materials.title, subject: materials.subject, url: materials.url, createdAt: materials.createdAt, staffId: materials.staffId, by: staff.name, role: staff.role, codes: sql<string>`(select group_concat(b.code, ' + ') from material_batches x join batches b on b.id = x.batch_id where x.material_id = materials.id)`.as('codes') }).from(materials).innerJoin(staff, eq(staff.id, materials.staffId)).where(and(...w)).orderBy(desc(materials.id)).limit(PAGE).offset((p - 1) * PAGE),
    db(c).select({ n: sql<number>`count(*)` }).from(materials).where(and(...w)), db(c).selectDistinct({ subject: materials.subject }).from(materials).where(and(...mine)).orderBy(materials.subject).limit(40),
  ])
  return c.json({ total: n, page: p, size: PAGE, subjects: subs.map(s => s.subject), rows: rows.map(({ staffId, role, by, ...r }) => ({ ...r, by: nameFor(c, role, by), mine: office(c) || (c.var.user.role === 'teacher' && staffId === c.var.user.id) })) })
})
materialRoutes.post('/', only('admin', 'teacher'), async c => {
  const v = materialForm.parse(await c.req.json()), ids = [...new Set(v.batchIds)], codes = await chosen(c, ids), last = sql<number>`(select max(id) from materials)`
  const [[r]] = await db(c).batch([db(c).insert(materials).values({ title: v.title, subject: v.subject, url: v.url, staffId: c.var.user.id }).returning({ id: materials.id }), db(c).insert(materialBatches).select(sql`select ${last}, value from json_each(${JSON.stringify(ids)}) where true`), note(c, 'note.add', 'note', last, `${v.title}, ${v.subject}, ${codes}`)])
  return c.json({ id: r.id }, 201)
})
materialRoutes.delete('/:id', only('admin', 'teacher'), async c => {
  const id = num(c.req.param('id')), m = await db(c).select().from(materials).where(eq(materials.id, id)).get()
  if (!m || (!office(c) && m.staffId !== c.var.user.id)) throw notFound()
  await db(c).batch([db(c).delete(materialBatches).where(eq(materialBatches.materialId, id)), db(c).delete(materials).where(eq(materials.id, id)), note(c, 'note.remove', 'note', id, `${m.title}, ${m.subject}`)])
  return c.json({ ok: true })
})

/* ---- notices ---- */
export const noticeRoutes = new Hono<App>()
noticeRoutes.use(only('admin', 'teacher', 'student'))
noticeRoutes.get('/', async c => {
  if (!c.var.user.active) return c.json({ total: 0, page: 1, size: PAGE, rows: [] })
  const p = page(c), rowsOf = db(c).select({ x: sql`1` }).from(noticeBatches).where(eq(noticeBatches.noticeId, notices.id))
  // Those who came later do not get the old notices of their batch, but they do see the general ones.
  const w = office(c) ? undefined : or(notExists(rowsOf), exists(db(c).select({ x: sql`1` }).from(noticeBatches).where(and(eq(noticeBatches.noticeId, notices.id), inArray(noticeBatches.batchId, ofMine(c))))))
  const [rows, [{ n }]] = await db(c).batch([
    db(c).select({ id: notices.id, title: notices.title, body: notices.body, createdAt: notices.createdAt, by: staff.name, role: staff.role, codes: sql<string | null>`(select group_concat(b.code, ' + ') from notice_batches x join batches b on b.id = x.batch_id where x.notice_id = notices.id)`.as('codes') }).from(notices).innerJoin(staff, eq(staff.id, notices.staffId)).where(w).orderBy(desc(notices.id)).limit(PAGE).offset((p - 1) * PAGE),
    db(c).select({ n: sql<number>`count(*)` }).from(notices).where(w),
  ])
  return c.json({ total: n, page: p, size: PAGE, rows: rows.map(({ role, by, ...r }) => ({ ...r, by: c.var.user.role === 'teacher' ? null : nameFor(c, role, by) })) })
})
noticeRoutes.post('/', only('admin'), async c => {
  const v = noticeForm.parse(await c.req.json()), ids = [...new Set(v.batchIds)], codes = ids.length ? await chosen(c, ids) : 'everyone', last = sql<number>`(select max(id) from notices)`
  const [[r]] = await db(c).batch([db(c).insert(notices).values({ title: v.title, body: v.body, staffId: c.var.user.id }).returning({ id: notices.id }), db(c).insert(noticeBatches).select(sql`select ${last}, value from json_each(${JSON.stringify(ids)}) where true`), note(c, 'notice.add', 'notice', last, `${v.title}, ${codes}`)])
  return c.json({ id: r.id }, 201)
})
noticeRoutes.delete('/:id', only('admin'), async c => {
  const id = num(c.req.param('id')), m = await db(c).select().from(notices).where(eq(notices.id, id)).get()
  if (!m) throw notFound()
  await db(c).batch([db(c).delete(noticeBatches).where(eq(noticeBatches.noticeId, id)), db(c).delete(notices).where(eq(notices.id, id)), note(c, 'notice.remove', 'notice', id, `${m.title}: ${m.body.slice(0, 200)}`)])
  return c.json({ ok: true })
})

/* ---- discipline ---- */
export const incidentRoutes = new Hono<App>()
incidentRoutes.use(only('admin', 'teacher', 'student'))
incidentRoutes.get('/', async c => {
  const u = c.var.user, p = page(c), { student = '', show = '', q = '' } = c.req.query(), w: SQL[] = [], term = q.trim().slice(0, 60).replace(/[%_\\]/g, '')
  if (u.role === 'student') w.push(eq(incidents.studentId, u.id), sql`${incidents.state} <> 'wrong'`)
  else { if (u.role === 'teacher') w.push(or(inMyBatch(c), eq(incidents.staffId, u.id))!); if (student) w.push(eq(incidents.studentId, num(student))); if (show === 'open') w.push(eq(incidents.state, 'open')); if (term) w.push(sql`(${students.name} like ${`%${term}%`} or ${students.roll} = ${Number(term) || 0})`) }
  const [rows, [{ n }]] = await db(c).batch([
    db(c).select({ id: incidents.id, studentId: incidents.studentId, who: students.name, no: students.roll, happenedOn: incidents.happenedOn, category: incidents.category, body: incidents.body, action: incidents.action, state: incidents.state, closeNote: incidents.closeNote, by: sql<string>`staff.name`.as('by_name'), role: staff.role, codes: sql<string | null>`(select group_concat(b.code, ' + ') from enrolments e join batches b on b.id = e.batch_id where e.student_id = students.id and e.end_on is null)`.as('codes') })
      .from(incidents).innerJoin(students, eq(students.id, incidents.studentId)).innerJoin(staff, eq(staff.id, incidents.staffId)).where(and(...w)).orderBy(desc(incidents.happenedOn), desc(incidents.id)).limit(PAGE).offset((p - 1) * PAGE),
    db(c).select({ n: sql<number>`count(*)` }).from(incidents).innerJoin(students, eq(students.id, incidents.studentId)).where(and(...w)),
  ])
  return c.json({ total: n, page: p, size: PAGE, rows: rows.map(({ role, by, ...r }) => ({ ...r, by: nameFor(c, role, by) })) })
})
incidentRoutes.post('/', only('admin', 'teacher'), async c => {
  const v = incidentForm.parse(await c.req.json()), s = await db(c).select({ id: students.id, name: students.name }).from(students).where(and(eq(students.id, v.studentId), ...(office(c) ? [] : [eq(students.active, true), inMyBatch(c)]))).get()
  if (!s) throw notFound()
  const [[r]] = await db(c).batch([db(c).insert(incidents).values({ ...v, staffId: c.var.user.id }).returning({ id: incidents.id }), note(c, 'incident.add', 'student', s.id, `${v.category}, ${v.happenedOn}`)])
  return c.json({ id: r.id }, 201)
})
incidentRoutes.post('/:id/close', only('admin'), async c => {
  const id = num(c.req.param('id')), v = incidentClose.parse(await c.req.json()), x = await db(c).select().from(incidents).where(eq(incidents.id, id)).get()
  if (!x) throw notFound()
  if (x.state !== 'open') throw new Problem(409, 'This is already closed|यह पहले से बंद है')
  await db(c).batch([db(c).update(incidents).set({ state: v.state, closeNote: v.note, closedAt: new Date().toISOString(), closedBy: c.var.user.id }).where(eq(incidents.id, id)), note(c, v.state === 'wrong' ? 'incident.wrong' : 'incident.settle', 'student', x.studentId, `${x.category}, ${x.happenedOn}${v.note ? `: ${v.note}` : ''}`)])
  return c.json({ ok: true })
})

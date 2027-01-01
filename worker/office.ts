import { and, gte, desc, eq, inArray, isNull, lt, lte, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { addMonth, batchForm, batchNext, newKey, splitParts, staffEdit, staffMail, staffNew, today, yearEnd } from '../shared/rules.ts'
import { note, only } from './auth.ts'
import { keepSalaries, lastSalary, unchecked } from './money.ts'
import { type App, type Ctx, db, notFound, Problem } from './env.ts'
import { dropCharges, moneyNow, monthCharges, upToDate } from './fees.ts'
import { unsafe } from './backup.ts'
import { fullSoon } from './stats.ts'
import { academicSessions, audit, batches, batchSubjects, charges, enrolments, feeChanges, feePlans, incidents, logins, staff, students, tests } from './schema.ts'
import { hasPhoto, incomplete, joined, monthAgo } from './students.ts'
import { comingTests } from './tests.ts'
import { passHash, random } from './secrets.ts'

const num = (v: string | undefined) => { const n = Number(v); if (!Number.isInteger(n) || n < 1) throw notFound(); return n }
const count = sql<number>`(select count(*) from enrolments e join students s on s.id = e.student_id where e.batch_id = batches.id and e.end_on is null and s.active = 1)`

export const batchRoutes = new Hono<App>()
batchRoutes.get('/', only('admin', 'teacher'), async c => {
  const mine = c.var.user.role === 'teacher' ? [inArray(batches.id, db(c).select({ id: batchSubjects.batchId }).from(batchSubjects).where(eq(batchSubjects.teacherId, c.var.user.id)))] : []
  const rows = await db(c).select({ id: batches.id, code: batches.code, className: batches.className, seats: batches.seats, active: batches.active, finishedOn: batches.finishedOn, students: count }).from(batches)
    .innerJoin(academicSessions, eq(academicSessions.id, batches.sessionId)).where(and(eq(academicSessions.current, true), ...mine)).orderBy(desc(batches.active), desc(batches.finishedOn), batches.code)
  const subs = rows.length ? await db(c).select({ batchId: batchSubjects.batchId, subject: batchSubjects.subject, teacherId: batchSubjects.teacherId, teacher: staff.name }).from(batchSubjects).leftJoin(staff, eq(staff.id, batchSubjects.teacherId)).where(inArray(batchSubjects.batchId, rows.map(r => r.id))) : []
  return c.json(rows.map(r => ({ ...r, subjects: subs.filter(s => s.batchId === r.id).map(({ batchId: _, ...s }) => s) })))
})
async function saveBatch(c: Ctx, id?: number) {
  const v = batchForm.parse(await c.req.json()), ses = await db(c).select().from(academicSessions).where(eq(academicSessions.current, true)).get()
  const old = id ? await db(c).select().from(batches).where(eq(batches.id, id)).get() : undefined
  if (!ses || (id && !old)) throw notFound()
  const sessionId = old?.sessionId ?? ses.id, twin = await db(c).select({ id: batches.id }).from(batches).where(and(eq(batches.sessionId, sessionId), eq(batches.active, true), sql`lower(${batches.code}) = ${v.code.toLowerCase()}`)).get()
  if (twin && twin.id !== id && old?.active !== false) throw new Problem(409, 'Check the marked boxes|निशान वाले खाने जाँचें', { code: 'This batch already exists|यह बैच पहले से है' })
  const ids = [...new Set(v.subjects.flatMap(s => s.teacherId ?? []))]
  if (ids.length && (await db(c).select({ id: staff.id }).from(staff).where(and(inArray(staff.id, ids), eq(staff.role, 'teacher')))).length !== ids.length) throw notFound()
  const { subjects, ...b } = v, target = id ?? sql<number>`(select max(id) from batches)`, detail = `${v.code}: ${subjects.map(s => s.subject).join(', ')}`
  const rest = [...(id ? [db(c).delete(batchSubjects).where(eq(batchSubjects.batchId, id))] : []), ...subjects.map(s => db(c).insert(batchSubjects).values({ batchId: target, ...s })), note(c, id ? 'batch.edit' : 'batch.add', 'batch', id ?? null, detail)]
  const [[r]] = await db(c).batch([id ? db(c).update(batches).set(b).where(eq(batches.id, id)).returning({ id: batches.id }) : db(c).insert(batches).values({ ...b, sessionId }).returning({ id: batches.id }), ...rest])
  return c.json({ id: r.id }, id ? 200 : 201)
}
batchRoutes.post('/', only('admin'), c => saveBatch(c))
batchRoutes.patch('/:id', only('admin'), c => saveBatch(c, num(c.req.param('id'))))
const one = (c: Ctx) => db(c).select().from(batches).where(eq(batches.id, num(c.req.param('id')))).get()
const many = (ids: number[]) => sql`(select value from json_each(${JSON.stringify(ids)}))`
/** Everyone in this batch now. `main`: their fee belongs to this batch, because it is the one they joined first. */
const inside = (c: Ctx, id: number) => db(c).all<{ id: number; no: number; name: string; father: string; main: number; others: number; type: string | null; due: number }>(sql`select s.id, s.roll no, s.name, s.father, (select min(x.id) from enrolments x join batches b on b.id = x.batch_id and b.active = 1 where x.student_id = s.id and x.end_on is null) = e.id main,
  (select count(*) from enrolments x join batches b on b.id = x.batch_id and b.active = 1 where x.student_id = s.id and x.end_on is null and x.batch_id <> e.batch_id) others, (select p.type from fee_plans p where p.student_id = s.id order by p.id desc limit 1) type,
  (select coalesce(sum(h.amount - h.waived - h.paid), 0) from charges h where h.student_id = s.id and h.due_on <= ${today()}) due from enrolments e join students s on s.id = e.student_id where e.batch_id = ${id} and e.end_on is null and s.active = 1 order by s.name`)
batchRoutes.get('/:id/students', only('admin'), async c => { await upToDate(c); return c.json(await inside(c, num(c.req.param('id')))) })

/** Open again, or close an empty one. `back` brings its students back too, for a batch finished by mistake. */
batchRoutes.post('/:id/active', only('admin'), async c => {
  const { active, back } = await c.req.json<{ active: boolean; back?: boolean }>(), b = await one(c), q = db(c), month = today().slice(0, 7)
  if (!b) throw notFound()
  if (!active && (await inside(c, b.id)).length) throw new Problem(409, 'Students are still in this batch. Use "Batch finished"|इस बैच में अभी छात्र हैं। "बैच पूरा हुआ" चुनें')
  if (active && await q.select({ id: batches.id }).from(batches).where(and(eq(batches.active, true), sql`lower(${batches.code}) = ${b.code.toLowerCase()}`, sql`${batches.id} <> ${b.id}`)).get()) throw new Problem(409, `Another batch is called ${b.code} now. Change its name first|अभी दूसरे बैच का नाम ${b.code} है। पहले उसका नाम बदलें`)
  await upToDate(c)
  const here = sql`students.id in (select e.student_id from enrolments e where e.batch_id = ${b.id} and e.end_on is null)`
  await q.batch([q.update(batches).set({ active: !!active, finishedOn: active ? null : today() }).where(eq(batches.id, b.id)),
    ...(active && back && b.finishedOn ? [q.update(students).set({ active: true, leftOn: null }).where(and(eq(students.active, false), eq(students.leftOn, b.finishedOn), here)), monthCharges(c, null, month, month)] : []), note(c, active ? 'batch.open' : 'batch.close', 'batch', b.id, b.code)])
  return c.json({ ok: true })
})
/** The course is over: every student of this batch becomes inactive, except those who also study in another one. */
batchRoutes.post('/:id/finish', only('admin'), async c => {
  const { monthFee } = await c.req.json<{ monthFee?: 'keep' | 'none' }>(), b = await one(c), q = db(c)
  if (!b) throw notFound()
  if (!b.active) return c.json({ ok: true, again: true })
  await upToDate(c)
  const l = await inside(c, b.id), go = l.filter(x => !x.others).map(x => x.id), stay = l.filter(x => x.others).map(x => x.id)
  await q.batch([q.update(batches).set({ active: false, finishedOn: today() }).where(eq(batches.id, b.id)),
    ...(go.length ? [q.update(students).set({ active: false, leftOn: today() }).where(sql`students.id in ${many(go)}`), ...(monthFee === 'none' ? dropCharges(c, and(sql`charges.student_id in ${many(go)}`, eq(charges.kind, 'month'), gte(charges.month, today().slice(0, 7))), 'Left') : [])] : []),
    ...(stay.length ? [q.update(enrolments).set({ endOn: sql`max(start_on, ${today()})` }).where(and(eq(enrolments.batchId, b.id), isNull(enrolments.endOn), sql`enrolments.student_id in ${many(stay)}`))] : []),
    note(c, 'batch.finish', 'batch', b.id, `${b.code}: ${go.length} students`)])
  return c.json({ ok: true, left: go.length })
})
/** EM-16 becomes EM-17: same students, new name and class, and a new fee if there is one. */
batchRoutes.post('/:id/next', only('admin'), async c => {
  const v = batchNext.parse(await c.req.json()), b = await one(c), q = db(c), now = today().slice(0, 7)
  if (!b || !b.active) throw notFound()
  if (v.from < now || v.from > addMonth(now, 11)) throw new Problem(400, 'Check the marked boxes|निशान वाले खाने जाँचें', { from: 'Old months cannot be changed|पुराने महीने नहीं बदल सकते' })
  if (await q.select({ id: batches.id }).from(batches).where(and(eq(batches.active, true), sql`lower(${batches.code}) = ${v.code.toLowerCase()}`, sql`${batches.id} <> ${b.id}`)).get()) throw new Problem(409, 'Check the marked boxes|निशान वाले खाने जाँचें', { code: 'This batch already exists|यह बैच पहले से है' })
  await upToDate(c)
  const l = await inside(c, b.id), out = l.filter(x => v.leaving.includes(x.id)), stay = l.filter(x => !v.leaving.includes(x.id) && x.main), go = out.filter(x => !x.others).map(x => x.id), part = out.filter(x => x.others).map(x => x.id), monthly = stay.filter(x => x.type === 'month').map(x => x.id), yearly = stay.filter(x => x.type === 'year').map(x => x.id)
  const plan = sql`(select max(p.id) from fee_plans p where p.student_id = s.value)`, mine = sql`charges.student_id in ${many(monthly)}`
  const years = v.yearly && yearly.length ? await q.all<{ id: number; amount: number; n: number; ses: number }>(sql`select p.student_id id, p.amount, p.session_id ses, min(12, max(1, (select count(*) from charges x where x.student_id = p.student_id and x.kind = 'part' and x.due_on >= p.start_on))) n from ${many(yearly)} s join fee_plans p on p.id = ${plan} where p.amount > 0`) : []
  const parts = years.flatMap(y => splitParts(y.amount, y.n, today(), yearEnd(today())).map(p => [y.id, y.ses, p.dueOn, p.amount]))
  await q.batch([q.update(batches).set({ code: v.code, className: v.className }).where(eq(batches.id, b.id)),
    ...(v.mode !== 'same' && monthly.length ? [
      // Free students (fee 0) stay free.
      q.insert(feeChanges).select(sql`select p.id, ${v.from}, case when ${v.mode} = 'add' then w.fee + ${v.amount} else ${v.amount} end from (select ${plan} pid from ${many(monthly)} s) k join fee_plans p on p.id = k.pid join (select f.id, coalesce((select h.amount from fee_changes h where h.plan_id = f.id and h.from_month <= ${v.from} order by h.from_month desc limit 1), f.amount) fee from fee_plans f) w on w.id = p.id where w.fee > 0`).onConflictDoUpdate({ target: [feeChanges.planId, feeChanges.fromMonth], set: { amount: sql`excluded.amount` } }),
      q.delete(feeChanges).where(sql`from_month > ${v.from} and plan_id in (select ${plan} from ${many(monthly)} s)`),
      q.update(charges).set({ amount: sql`(select h.amount from fee_changes h join fee_plans p on p.id = h.plan_id where p.student_id = charges.student_id and h.from_month = ${v.from} order by p.id desc limit 1)`, waived: 0, reason: '' }).where(and(mine, eq(charges.kind, 'month'), gte(charges.month, v.from), eq(charges.paid, 0), sql`exists (select 1 from fee_changes h join fee_plans p on p.id = h.plan_id where p.student_id = charges.student_id and h.from_month = ${v.from})`)),
    ] : []),
    ...(v.test && stay.length ? [q.insert(charges).select(sql`select null, s.value, (select p.session_id from fee_plans p where p.id = ${plan}), 'test', null, '', ${v.from === now ? today() : v.from + '-01'}, ${v.test}, 0, 0, '' from ${many(stay.filter(x => x.type).map(x => x.id))} s where true`)] : []),
    ...(parts.length ? [q.update(feePlans).set({ startOn: today() }).where(sql`fee_plans.id in (select ${plan} from ${many(years.map(y => y.id))} s)`), q.insert(charges).select(sql`select null, json_extract(value, '$[0]'), json_extract(value, '$[1]'), 'part', null, '', json_extract(value, '$[2]'), json_extract(value, '$[3]'), 0, 0, '' from json_each(${JSON.stringify(parts)}) where true`)] : []),
    ...(go.length ? [q.update(students).set({ active: false, leftOn: today() }).where(sql`students.id in ${many(go)}`), ...dropCharges(c, and(sql`charges.student_id in ${many(go)}`, eq(charges.kind, 'month'), gte(charges.month, v.from)), 'Left')] : []),
    ...(part.length ? [q.update(enrolments).set({ endOn: sql`max(start_on, ${today()})` }).where(and(eq(enrolments.batchId, b.id), isNull(enrolments.endOn), sql`enrolments.student_id in ${many(part)}`))] : []),
    note(c, 'batch.next', 'batch', b.id, `${b.code} → ${v.code}${v.mode === 'same' ? '' : `, fee ${v.mode === 'add' ? '+' : ''}₹${v.amount} from ${v.from}`}${out.length ? `, ${out.length} left` : ''}`)])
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
  if (p.role === 'teacher') await keepSalaries(c) // finished months keep the old salary
  if (ch.length) await db(c).batch([db(c).update(staff).set(v).where(eq(staff.id, p.id)), note(c, `${p.role}.edit`, 'staff', p.id, ch.map(k => `${k}: ${p[k] || '–'} → ${v[k] || '–'}`).join('; '))])
  return c.json({ ok: true })
})
/** A new login email, with a new first password, because the old password was mixed with the old email. */
staffRoutes.post('/:id/email', async c => {
  const p = await person(c), v = staffMail.parse(await c.req.json()), salt = random(16)
  if (await db(c).select({ id: staff.id }).from(staff).where(eq(staff.email, v.email)).get()) throw new Problem(409, 'Check the marked boxes|निशान वाले खाने जाँचें', usedEmail)
  await db(c).batch([db(c).update(staff).set({ email: v.email, salt, passHash: await passHash(c.env, salt, v.key), mustChange: true }).where(eq(staff.id, p.id)), db(c).delete(logins).where(eq(logins.staffId, p.id)), note(c, `${p.role}.email`, 'staff', p.id, `${p.name}: ${p.email} → ${v.email}`)])
  return c.json({ ok: true })
})
staffRoutes.post('/:id/active', async c => {
  const p = await person(c), { active } = await c.req.json<{ active: boolean }>()
  if (p.role === 'teacher') { await keepSalaries(c); if (!active && p.active && p.payAmount) await lastSalary(c, p) }
  await db(c).batch([db(c).update(staff).set({ active: !!active }).where(eq(staff.id, p.id)), db(c).delete(logins).where(eq(logins.staffId, p.id)), note(c, `${p.role}.${active ? 'open' : 'close'}`, 'staff', p.id, p.name)])
  return c.json({ ok: true })
})
staffRoutes.post('/:id/password', async c => {
  const p = await person(c), { key } = newKey.parse(await c.req.json()), salt = random(16)
  await db(c).batch([db(c).update(staff).set({ salt, passHash: await passHash(c.env, salt, key), mustChange: true }).where(eq(staff.id, p.id)), db(c).delete(logins).where(eq(logins.staffId, p.id)), note(c, `${p.role}.newPassword`, 'staff', p.id, p.name)])
  return c.json({ ok: true })
})

export const homeRoutes = new Hono<App>()
/** What an admin may see of the log on the home page. Nothing here may hint at the owner or at admin accounts. */
const FEED = ['student.add', 'student.leave', 'student.return', 'student.move', 'fee.pay', 'fee.cancel', 'fee.refund', 'fee.waive', 'test.add', 'test.publish', 'batch.add', 'notice.add', 'incident.add', 'batch.next', 'batch.finish', 'fee.back', 'cash.count', 'spend.add', 'spend.cancel', 'salary.pay', 'salary.cancel']
homeRoutes.get('/home', only('admin'), async c => {
  const owner = c.var.user.role === 'owner', month = today().slice(0, 8) + '01'
  const [[[s], [b], [t], [noBatch], [draft], feed, coming, [wrong]], money, scores, mine] = await Promise.all([db(c).batch([
    db(c).select({ active: sql<number>`count(*)`, fresh: sql<number>`coalesce(sum(${joined} >= ${monthAgo()}), 0)`, incomplete: sql<number>`coalesce(sum(${incomplete}), 0)`, photo: sql<number>`coalesce(sum(not ${hasPhoto}), 0)`,
      mother: sql<number>`coalesce(sum(mother = ''), 0)`, address: sql<number>`coalesce(sum(address = ''), 0)`, school: sql<number>`coalesce(sum(school = ''), 0)`, email: sql<number>`coalesce(sum(email is null), 0)` }).from(students).where(eq(students.active, true)),
    db(c).select({ n: sql<number>`count(*)` }).from(batches).innerJoin(academicSessions, eq(academicSessions.id, batches.sessionId)).where(and(eq(batches.active, true), eq(academicSessions.current, true))),
    db(c).select({ n: sql<number>`count(*)` }).from(staff).where(and(eq(staff.role, 'teacher'), eq(staff.active, true))),
    db(c).select({ n: sql<number>`count(*)` }).from(batchSubjects).innerJoin(batches, eq(batches.id, batchSubjects.batchId)).where(and(isNull(batchSubjects.teacherId), eq(batches.active, true))),
    db(c).select({ n: sql<number>`count(*)` }).from(tests).where(and(isNull(tests.publishedAt), lte(tests.heldOn, today()))),
    db(c).select({ id: audit.id, at: audit.at, actor: audit.actor, action: audit.action, entity: audit.entity, entityId: audit.entityId, detail: audit.detail, who: students.name }).from(audit).leftJoin(students, and(eq(audit.entity, 'student'), eq(students.id, audit.entityId))).where(inArray(audit.action, FEED)).orderBy(desc(audit.id)).limit(8),
    comingTests(c), db(c).select({ n: sql<number>`count(*)` }).from(incidents).where(eq(incidents.state, 'open')),
  ]), moneyNow(c), db(c).all(sql`select b.id, b.code, t.id testId, t.name, t.held_on heldOn, t.average, t.out_of outOf, (select group_concat(s.name, ', ') from results r join students s on s.id = r.student_id where r.test_id = t.id and r.rank = 1) top,
    (select count(*) from tests x join test_batches y on y.test_id = x.id where y.batch_id = b.id and x.held_on >= ${month} and x.held_on <= ${today()}) month
    from batches b join academic_sessions a on a.id = b.session_id join tests t on t.id = (select x.id from tests x join test_batches y on y.test_id = x.id where y.batch_id = b.id and x.published_at is not null order by x.held_on desc, x.id desc limit 1) where b.active = 1 and a.current = 1 order by 1.0 * t.average / t.out_of desc`),
    owner ? Promise.all([unchecked(c), fullSoon(c), unsafe(c.env)]).then(([unchecked, full, unsafe]) => ({ unchecked, full, unsafe })) : {}])
  const { active, fresh, incomplete: unfinished, ...missing } = s
  return c.json({ students: active, fresh, incomplete: unfinished, missing, batches: b.n, teachers: t.n, noTeacher: noBatch.n, drafts: draft.n, incidents: wrong.n, ...mine, coming, scores, ...money,
    feed: feed.map(({ actor, ...f }) => ({ ...f, by: actor.startsWith('owner:') && !owner ? 'Office' : actor.replace(/^\S+ /, '') })) })
})
homeRoutes.get('/log', only('owner'), async c => {
  const before = Number(c.req.query('before')) || 0
  return c.json(await db(c).select({ id: audit.id, at: audit.at, actor: audit.actor, action: audit.action, entity: audit.entity, entityId: audit.entityId, detail: audit.detail, who: students.name, no: students.roll }).from(audit).leftJoin(students, and(eq(audit.entity, 'student'), eq(students.id, audit.entityId))).where(before ? lt(audit.id, before) : undefined).orderBy(desc(audit.id)).limit(50))
})

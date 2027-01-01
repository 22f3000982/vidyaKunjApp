import { and, desc, eq, exists, gt, gte, inArray, isNull, like, or, type SQL, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { batchMove, digits, type FileKind, LIMITS, mySelf, profileMissing, studentEdit, leaveForm, returnForm, studentNew, today, yearName } from '../shared/rules.ts'
import { note, only, unlock } from './auth.ts'
import { alike, roman, soundOf, twinOf } from '../shared/names.ts'
import { fillSounds, soundsLike } from './find.ts'
import { dropPhoto, hasPlace, readPhoto, savePhoto } from './photos.ts'
import { account, dropCharges, firstCharges, monthCharges, upToDate } from './fees.ts'
import { type App, type Ctx, db, notFound, Problem } from './env.ts'
import { batches, batchSubjects, charges, enrolments, feeChanges, feePlans, files, logins, loginTries, students } from './schema.ts'
import { comingTests, myResult, report } from './tests.ts'
import { keyed, open, random, seal } from './secrets.ts'

const PAGE = 25
const num = (v: string | undefined) => { const n = Number(v); if (!Number.isInteger(n) || n < 1) throw notFound(); return n }
/** Batches where this teacher teaches something. */
export const teaches = (c: Ctx) => db(c).select({ id: batchSubjects.batchId }).from(batchSubjects).where(eq(batchSubjects.teacherId, c.var.user.id))
export const inMyBatch = (c: Ctx) => exists(db(c).select({ x: sql`1` }).from(enrolments).where(and(eq(enrolments.studentId, students.id), isNull(enrolments.endOn), inArray(enrolments.batchId, teaches(c)))))

const openBatches = async (c: Ctx, ids: number[]) => ids.length ? db(c).select({ studentId: enrolments.studentId, id: batches.id, code: batches.code }).from(enrolments).innerJoin(batches, eq(batches.id, enrolments.batchId)).where(and(inArray(enrolments.studentId, ids), isNull(enrolments.endOn))) : []

/** Turns "this Aadhaar is already used" into a message that names the student. */
async function clash(c: Ctx, v: { aadhaar: string; email: string; booklet: string; roll?: number | null }, self = 0) {
  const hash = v.aadhaar ? await keyed(c.env, 'aadhaar', v.aadhaar) : null, or_: SQL[] = []
  if (hash) or_.push(eq(students.aadhaarHash, hash)); if (v.email) or_.push(eq(students.email, v.email)); if (v.booklet) or_.push(eq(students.booklet, v.booklet)); if (v.roll) or_.push(eq(students.roll, v.roll))
  const rows = or_.length ? await db(c).select().from(students).where(or(...or_)) : [], f: Record<string, string> = {}, staffSide = c.var.user.role !== 'student'
  for (const r of rows) if (r.id !== self) {
    const who = staffSide ? [`${r.name}, roll no. ${r.roll}`, `${r.name}, रोल नंबर ${r.roll}`] : ['someone else', 'किसी और']
    const m = (en: string, hi: string) => `${en} already belongs to ${who[0]}|${hi} पहले से ${who[1]} का है`
    if (hash && r.aadhaarHash === hash) f.aadhaar = m('This Aadhaar', 'यह आधार')
    if (v.email && r.email === v.email) f.email = m('This email', 'यह ईमेल')
    if (v.roll && r.roll === v.roll) f.roll = m('This roll number', 'यह रोल नंबर')
    if (v.booklet && r.booklet === v.booklet) f.booklet = m('This number', 'यह नंबर')
  }
  if (Object.keys(f).length) throw new Problem(409, 'Check the marked boxes|निशान वाले खाने जाँचें', f)
  return hash
}

// Column names are written out here: inside a select list Drizzle would drop the table name and match the wrong table.
export const hasPhoto = sql<number>`exists(select 1 from files where files.student_id = students.id and files.kind = 'photo')`
/** The day of admission is the first day in any batch, not the day the office typed it in. */
export const joined = sql`(select min(e.start_on) from enrolments e where e.student_id = students.id)`
export const monthAgo = () => new Date(Date.now() + 5.5 * 3600_000 - 30 * 86400_000).toISOString().slice(0, 10)
export const incomplete = sql`(students.mother = '' or students.address = '' or students.school = '' or students.email is null or not ${hasPhoto})`

async function profile(c: Ctx, id: number) {
  const s = await db(c).select().from(students).where(eq(students.id, id)).get()
  if (!s) throw notFound()
  const [hist, docs, plan] = await db(c).batch([
    // In a batch, D1 loses columns that share a name, so no two columns here may be called the same.
    db(c).select({ id: enrolments.id, batchId: enrolments.batchId, code: batches.code, className: batches.className, startOn: enrolments.startOn, endOn: enrolments.endOn }).from(enrolments)
      .innerJoin(batches, eq(batches.id, enrolments.batchId)).where(eq(enrolments.studentId, id)).orderBy(desc(enrolments.id)),
    db(c).select({ id: files.id, kind: files.kind, mime: files.mime, bytes: files.bytes }).from(files).where(eq(files.studentId, id)),
    db(c).select().from(feePlans).where(eq(feePlans.studentId, id)).orderBy(desc(feePlans.id)).limit(1),
  ])
  const photo = docs.find(d => d.kind === 'photo')?.id ?? null
  const { aadhaarEnc, aadhaarHash: _h, ...rest } = s
  return { s: { ...rest, email: s.email ?? '', booklet: s.booklet ?? '', no: s.roll, photo, missing: profileMissing({ ...s, photo }) }, aadhaarEnc, hist, docs, plan: plan[0] ?? null }
}

export const studentRoutes = new Hono<App>()
const admin = only('admin')

/** What the boxes above the list say. `loose` looks by sound. */
async function wanted(c: Ctx, loose = false) {
  const { q = '', batch, show = '' } = c.req.query(), t = c.var.user.role === 'teacher', w: (SQL | undefined)[] = !t && show === 'all' ? [] : [eq(students.active, t || show !== 'left')]
  if (t) w.push(inMyBatch(c))
  const term = q.trim().slice(0, 60)
  if (term && loose) w.push(soundsLike(term, t) ?? sql`0`)
  else if (term) {
    const l = `%${term.replace(/[%_\\]/g, '')}%`, d = digits(term), n = Number(d)
    w.push(!t && /^[\d\s-]+$/.test(term) && d.length === 12 ? eq(students.aadhaarHash, await keyed(c.env, 'aadhaar', d)) : or(like(students.name, l), ...(t ? [] : [like(students.father, l), like(students.booklet, l)]), ...(d.length >= 4 ? [like(students.mobile, `%${d}%`)] : []), ...(d === term && n > 0 ? [eq(students.roll, n)] : [])))
  }
  if (batch) w.push(exists(db(c).select({ x: sql`1` }).from(enrolments).where(and(eq(enrolments.studentId, students.id), eq(enrolments.batchId, num(batch)), isNull(enrolments.endOn)))))
  if (!t && show === 'incomplete') w.push(incomplete)
  if (!t && show === 'new') w.push(sql`${joined} >= ${monthAgo()}`)
  return and(...w)
}
studentRoutes.get('/', only('admin', 'teacher'), async c => {
  const { q = '', page = '1', due = '' } = c.req.query(), t = c.var.user.role === 'teacher', term = q.trim().slice(0, 60), p = Math.max(1, Math.min(1000, Number(page) || 1))
  const owes = due && !t ? sql<number>`(select coalesce(sum(amount - waived - paid), 0) from charges where charges.student_id = students.id and due_on <= ${today()})` : sql<number>`0`
  const find = (where: SQL | undefined) => db(c).batch([
    db(c).select({ id: students.id, no: students.roll, name: students.name, father: students.father, mobile: students.mobile, booklet: students.booklet, active: students.active,
      photo: sql<number | null>`(select id from files where files.student_id = students.id and files.kind = 'photo')`, incomplete: sql<number>`${incomplete}`, due: owes.as('owes') }).from(students).where(where).orderBy(students.name, students.id).limit(PAGE).offset((p - 1) * PAGE),
    db(c).select({ n: sql<number>`count(*)` }).from(students).where(where),
  ])
  let [rows, [{ n }]] = await find(await wanted(c)), near = false
  if (!n && /\p{L}/u.test(term)) {
    await fillSounds(c); [rows, [{ n }]] = await find(await wanted(c, true)); near = n > 0
    const name = roman(term), like_ = new Map(rows.map(r => [r.id, Math.max(alike(name, r.name), t ? 0 : alike(name, r.father) * 0.9)])); rows.sort((a, b) => like_.get(b.id)! - like_.get(a.id)!)
  }
  const b = await openBatches(c, rows.map(r => r.id))
  return c.json({ total: n, page: p, size: PAGE, near, rows: rows.map(r => {
    const x = { id: r.id, no: r.no, name: r.name, mobile: r.mobile, photo: r.photo, active: r.active, batches: b.filter(e => e.studentId === r.id).map(({ id, code }) => ({ id, code })) }
    return t ? x : { ...x, father: r.father, booklet: r.booklet, incomplete: !!r.incomplete, ...(due ? { due: r.due } : {}) }
  }) })
})

/** The same list for an Excel file, 500 at a time. Aadhaar numbers are left out. */
studentRoutes.get('/export', admin, async c => {
  const at = Math.max(0, Math.min(20_000, Number(c.req.query('at')) || 0)), q = (c.req.query('q') ?? '').trim(), make = (where: SQL | undefined) => db(c).select({ no: students.roll, booklet: students.booklet, name: students.name, father: students.father, mother: students.mother, dob: students.dob, mobile: students.mobile, mobile2: students.mobile2, email: students.email, school: students.school, address: students.address, active: students.active, leftOn: students.leftOn, joined: sql<string | null>`${joined}`.as('joined'),
    codes: sql<string | null>`(select group_concat(b.code, ' + ') from enrolments e join batches b on b.id = e.batch_id where e.student_id = students.id and e.end_on is null)`.as('codes'), due: sql<number>`(select coalesce(sum(amount - waived - paid), 0) from charges where charges.student_id = students.id and due_on <= ${today()})`.as('owes') }).from(students).where(where).orderBy(students.name, students.id).limit(500).offset(at)
  await upToDate(c)
  let rows = await make(await wanted(c))
  if (!rows.length && !at && /\p{L}/u.test(q)) { await fillSounds(c); rows = await make(await wanted(c, true)) }
  if (!at) await note(c, 'student.excel', 'student', null)
  return c.json({ rows, next: rows.length === 500 ? at + 500 : null })
})

/** One more than the highest number so far. To continue an old register, write its next number once. */
const nextRoll = sql<number>`(select coalesce(max(roll), 100) + 1 from students)`
studentRoutes.get('/next-roll', admin, async c => c.json({ roll: (await db(c).select({ n: sql<number>`coalesce(max(roll), 100) + 1` }).from(students).get())!.n }))
studentRoutes.post('/', admin, async c => {
  const v = studentNew.parse(await c.req.json()), b = await db(c).select().from(batches).where(and(eq(batches.id, v.batchId), eq(batches.active, true))).get()
  if (!b) throw new Problem(400, 'Choose a batch|बैच चुनें', { batchId: 'Choose a batch|बैच चुनें' })
  await upToDate(c)
  const hash = await clash(c, v)
  if (!v.sure) {
    const l = await db(c).select({ id: students.id, no: students.roll, name: students.name, father: students.father, dob: students.dob, mobile: students.mobile, aadhaarHash: students.aadhaarHash }).from(students).where(or(eq(students.mobile, v.mobile), eq(students.dob, v.dob))).limit(200), s = l.find(s => !(hash && s.aadhaarHash) && twinOf(v, s))
    if (s) throw new Problem(409, 'This student may already be here|यह छात्र शायद पहले से है', { twin: `${s.name}, roll no. ${s.no}, father ${s.father}, is already in the app|${s.name}, रोल नं. ${s.no}, पिता ${s.father}, पहले से ऐप में हैं`, twinId: String(s.id) })
  }
  const aadhaarHash = hash, feeFrom = v.feeFrom || v.startOn.slice(0, 7), last = sql<number>`(select max(id) from students)`
  // One transaction: either the student, batch, fee and log line are all saved, or none is.
  const [[s]] = await db(c).batch([
    db(c).insert(students).values({ roll: v.roll ?? nextRoll, sound: soundOf(v.name, v.father), name: v.name, father: v.father, mother: v.mother, dob: v.dob, mobile: v.mobile, mobile2: v.mobile2, email: v.email || null, booklet: v.booklet || null, address: v.address, school: v.school,
      aadhaarHash, aadhaarEnc: v.aadhaar ? await seal(c.env, v.aadhaar) : null }).returning({ id: students.id, no: students.roll }),
    db(c).insert(enrolments).values({ studentId: last, batchId: b.id, startOn: v.startOn }),
    db(c).insert(feePlans).values({ studentId: last, sessionId: b.sessionId, type: v.feeType, amount: v.feeAmount, firstMonth: v.firstMonthFee, admission: v.admissionFee, test: v.testFee, startOn: v.startOn, feeFrom }),
    ...firstCharges(c, last, b.sessionId, v), ...(v.feeType === 'month' ? [monthCharges(c, last, feeFrom, today().slice(0, 7))] : []),
    note(c, 'student.add', 'student', last, `${v.name}, ${b.code}, fee ${v.feeAmount}/${v.feeType}, admission ${v.admissionFee}, test ${v.testFee}${v.oldDue ? `, old dues ${v.oldDue}` : ''}`),
  ])
  return c.json(s, 201)
})

/** What is printed on ID cards, for a whole batch or one student. */
const cardRow = { id: students.id, no: students.roll, name: students.name, father: students.father, mobile: students.mobile, address: students.address, photo: sql<number | null>`(select id from files where files.student_id = students.id and files.kind = 'photo')`.as('photo'), codes: sql<string | null>`(select group_concat(b.code, ' + ') from enrolments e join batches b on b.id = e.batch_id where e.student_id = students.id and e.end_on is null)`.as('codes'),
  className: sql<string | null>`(select b.class_name from enrolments e join batches b on b.id = e.batch_id where e.student_id = students.id and e.end_on is null order by e.id limit 1)`.as('class_name') }
const cardsOf = <T extends object>(l: T[]) => l.map(x => ({ ...x, session: yearName(today()) }))
studentRoutes.get('/cards', admin, async c => {
  const { batch, student } = c.req.query()
  return c.json(cardsOf(await db(c).select(cardRow).from(students).where(student ? eq(students.id, num(student)) : and(eq(students.active, true), exists(db(c).select({ x: sql`1` }).from(enrolments).where(and(eq(enrolments.studentId, students.id), eq(enrolments.batchId, num(batch)), isNull(enrolments.endOn)))))).orderBy(students.name).limit(600)))
})

studentRoutes.get('/:id', only('admin', 'teacher'), async c => {
  const id = num(c.req.param('id'))
  if (c.var.user.role === 'teacher' && !(await db(c).select({ id: students.id }).from(students).where(and(eq(students.id, id), eq(students.active, true), inMyBatch(c))).get())) throw notFound()
  const p = await profile(c, id)
  if (c.var.user.role === 'teacher') return c.json({ student: { id, no: p.s.no, name: p.s.name, mobile: p.s.mobile, photo: p.s.photo, active: true }, batches: p.hist.filter(h => !h.endOn) })
  return c.json({ student: { ...p.s, aadhaar: p.aadhaarEnc ? await open(c.env, p.aadhaarEnc) : '' }, batches: p.hist, docs: p.docs, plan: p.plan })
})

studentRoutes.patch('/:id', admin, async c => {
  const id = num(c.req.param('id')), v = studentEdit.parse(await c.req.json()), old = await db(c).select().from(students).where(eq(students.id, id)).get()
  if (!old) throw notFound()
  const aadhaarHash = await clash(c, v, id), same = aadhaarHash === old.aadhaarHash
  const next = { roll: v.roll ?? old.roll, name: v.name, father: v.father, mother: v.mother, dob: v.dob, mobile: v.mobile, mobile2: v.mobile2, email: v.email || null, booklet: v.booklet || null, address: v.address, school: v.school }
  const changed: string[] = (Object.keys(next) as (keyof typeof next)[]).filter(k => next[k] !== old[k]).map(k => `${k}: ${old[k] ?? '–'} → ${next[k] || '–'}`)
  if (!same) changed.push('aadhaar changed')
  if (changed.length) await db(c).batch([
    db(c).update(students).set({ ...next, sound: soundOf(v.name, v.father), ...(same ? {} : { aadhaarHash, aadhaarEnc: v.aadhaar ? await seal(c.env, v.aadhaar) : null }) }).where(eq(students.id, id)), note(c, 'student.edit', 'student', id, changed.join('; '))])
  return c.json({ ok: true })
})

/** Leaving: nothing is charged after that month. Coming back: the months away stay free, and the fee starts again from the day of return. */
studentRoutes.post('/:id/active', admin, async c => {
  const id = num(c.req.param('id')), v = z.discriminatedUnion('active', [leaveForm, returnForm]).parse(await c.req.json()), s = await db(c).select().from(students).where(eq(students.id, id)).get()
  if (!s) throw notFound()
  if (s.active === v.active) return c.json({ ok: true, again: true }) // the same tap, sent twice
  await upToDate(c)
  const q = db(c), mine = eq(charges.studentId, id), m = v.on.slice(0, 7), field = (k: string, t: string) => new Problem(400, 'Check the marked boxes|निशान वाले खाने जाँचें', { [k]: t }), run = (l: unknown[]) => q.batch(l as unknown as Parameters<typeof q.batch>[0])
  const open = await q.select({ eid: enrolments.id, startOn: enrolments.startOn, batchId: batches.id, code: batches.code, active: batches.active }).from(enrolments).innerJoin(batches, eq(batches.id, enrolments.batchId)).where(and(eq(enrolments.studentId, id), isNull(enrolments.endOn))).orderBy(enrolments.id)
  if (!v.active) {
    if (open.length && open.every(o => v.on < o.startOn)) throw field('on', 'This is before the student joined|यह प्रवेश से पहले की तारीख है')
    await run([q.update(students).set({ active: false, leftOn: v.on }).where(eq(students.id, id)), ...dropCharges(c, and(mine, eq(charges.kind, 'month'), gt(charges.month, m)), LEFT),
      ...(v.monthFee === null ? [] : [q.update(charges).set({ waived: sql`max(0, min(amount - paid, amount - ${v.monthFee}))`, reason: LEFT }).where(and(mine, eq(charges.kind, 'month'), eq(charges.month, m)))]),
      ...(v.rest === 'drop' ? dropCharges(c, and(mine, eq(charges.kind, 'part'), gt(charges.dueOn, v.on)), LEFT) : []), note(c, 'student.leave', 'student', id, `${s.name}, ${v.on}${v.monthFee === null ? '' : `, ₹${v.monthFee} for ${m}`}`)])
    return c.json({ ok: true })
  }
  if (s.leftOn && v.on < s.leftOn) throw field('on', 'This is before the student left|यह छोड़ने से पहले की तारीख है')
  const old = open.filter(o => o.active), b = v.batchId && !old.some(o => o.batchId === v.batchId) ? await q.select().from(batches).where(and(eq(batches.id, v.batchId), eq(batches.active, true))).get() : undefined
  if (v.batchId ? !b && !old.some(o => o.batchId === v.batchId) : !old.length) throw field('batchId', 'Choose a batch|बैच चुनें')
  const plan = await q.select().from(feePlans).where(eq(feePlans.studentId, id)).orderBy(desc(feePlans.id)).limit(1).get(), monthly = plan?.type === 'month', now = today().slice(0, 7), was = plan ? await lastFee(c, plan) : 0
  const shut = open.filter(o => b || !o.active).map(o => o.eid), month = (w: SQL) => and(mine, eq(charges.kind, 'month'), w)
  await run([q.update(students).set({ active: true, leftOn: null }).where(eq(students.id, id)),
    ...(shut.length ? [q.update(enrolments).set({ endOn: sql`max(start_on, ${s.leftOn ?? v.on})` }).where(inArray(enrolments.id, shut))] : []), ...(b ? [q.insert(enrolments).values({ studentId: id, batchId: b.id, startOn: v.on })] : []),
    ...(monthly ? [
      ...(v.fee !== null && v.fee !== was ? [q.delete(feeChanges).where(and(eq(feeChanges.planId, plan.id), gte(feeChanges.fromMonth, m))), q.insert(feeChanges).values({ planId: plan.id, fromMonth: m, amount: v.fee })] : []), monthCharges(c, id, m, now),
      ...(v.first !== null ? [q.update(charges).set({ amount: sql`max(paid, ${v.first})`, waived: 0, reason: '' }).where(month(eq(charges.month, m)))] : [q.update(charges).set({ waived: 0, reason: '' }).where(month(and(eq(charges.month, m), eq(charges.reason, LEFT))!))]),
    ] : plan && v.first ? [q.insert(charges).values({ studentId: id, sessionId: plan.sessionId, kind: 'part', dueOn: v.on, amount: v.first })] : []),
    note(c, 'student.return', 'student', id, `${s.name}, ${v.on}, ${b?.code ?? old.map(o => o.code).join(' + ')}${v.first === null ? '' : `, ₹${v.first} for ${m}`}${v.fee === null || v.fee === was ? '' : `, then ₹${v.fee}`}`)])
  return c.json({ ok: true })
})
const LEFT = 'Left'

const lastFee = async (c: Ctx, p: typeof feePlans.$inferSelect) => (p.type === 'month' ? await db(c).select({ a: feeChanges.amount }).from(feeChanges).where(eq(feeChanges.planId, p.id)).orderBy(desc(feeChanges.fromMonth)).limit(1).get() : undefined)?.a ?? p.amount
studentRoutes.post('/:id/batch', admin, async c => {
  const id = num(c.req.param('id')), v = batchMove.parse(await c.req.json()), b = await db(c).select().from(batches).where(and(eq(batches.id, v.batchId), eq(batches.active, true))).get(), now = await openBatches(c, [id])
  const s = await db(c).select({ active: students.active }).from(students).where(eq(students.id, id)).get()
  if (!b || !s) throw notFound()
  if (!s.active) throw new Problem(409, 'Make the student active first|पहले छात्र को active करें')
  if (now.some(x => x.id === b.id)) throw new Problem(409, 'The student is already in this batch|छात्र पहले से इसी बैच में है', { batchId: 'The student is already in this batch|छात्र पहले से इसी बैच में है' })
  const add = db(c).insert(enrolments).values({ studentId: id, batchId: b.id, startOn: today() }), log = note(c, v.mode === 'move' ? 'student.move' : 'student.addBatch', 'student', id, `${now.map(x => x.code).join(' + ') || '–'} → ${v.mode === 'add' ? [...now.map(x => x.code), b.code].join(' + ') : b.code}`)
  if (v.mode === 'move') await db(c).batch([db(c).update(enrolments).set({ endOn: today() }).where(and(eq(enrolments.studentId, id), isNull(enrolments.endOn))), add, log])
  else await db(c).batch([add, log])
  return c.json({ ok: true })
})

/* ---- photo and papers ---- */
async function store(c: Ctx, id: number, kind: string) {
  if (!['photo', 'aadhaar', 'marksheet'].includes(kind)) throw notFound()
  const k = kind as FileKind, tooBig = (n: number) => new Problem(413, `Keep the file under ${n / 1000} KB|फ़ाइल ${n / 1000} KB से छोटी रखें`)
  if (Number(c.req.header('content-length') ?? 0) > LIMITS.pdf) throw tooBig(LIMITS.pdf)
  const buf = new Uint8Array(await c.req.arrayBuffer())
  // Trust the bytes, not the name or type the browser sent.
  const jpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff, pdf = String.fromCharCode(...buf.slice(0, 5)) === '%PDF-'
  if (!jpg && !(pdf && k !== 'photo')) throw new Problem(400, k === 'photo' ? 'Choose a picture|तस्वीर चुनें' : 'Choose a picture or a PDF|तस्वीर या PDF चुनें')
  const max = pdf ? LIMITS.pdf : LIMITS[k]
  if (buf.length > max) throw tooBig(max)
  if (!(await db(c).select({ id: students.id }).from(students).where(eq(students.id, id)).get())) throw notFound()
  const old = await db(c).select().from(files).where(and(eq(files.studentId, id), eq(files.kind, k))).get(), key = `${k}/${id}-${random(12)}`, mime = pdf ? 'application/pdf' : 'image/jpeg'
  if (!hasPlace(c.env)) throw new Problem(409, 'Adding photos is not switched on yet|फ़ोटो जोड़ना अभी चालू नहीं हुआ है')
  await savePhoto(c.env, key, buf, mime).catch(e => { console.error(e); throw new Problem(503, 'The file was not saved. Try again in a little while|फ़ाइल सेव नहीं हुई। थोड़ी देर बाद फिर कोशिश करें') })
  // The row is removed and made again so that its id, and so its address, is always new.
  const [, [f]] = await db(c).batch([db(c).delete(files).where(and(eq(files.studentId, id), eq(files.kind, k))), db(c).insert(files).values({ studentId: id, kind: k, key, mime, bytes: buf.length }).returning({ id: files.id }), note(c, 'file.save', 'student', id, k)])
  if (old) await dropPhoto(c.env, old.key).catch(console.error) // the new one is already in use
  return c.json({ id: f.id })
}
studentRoutes.put('/:id/files/:kind', admin, c => store(c, num(c.req.param('id')), c.req.param('kind')))

export const fileRoutes = new Hono<App>()
fileRoutes.get('/:id', only('admin', 'teacher', 'student'), async c => {
  const f = await db(c).select().from(files).where(eq(files.id, num(c.req.param('id')))).get(), u = c.var.user
  const ok = f && (u.role === 'student' ? f.studentId === u.id && f.kind === 'photo' : u.role !== 'teacher' || (f.kind === 'photo' && !!(await db(c).select({ id: students.id }).from(students).where(and(eq(students.id, f.studentId), inMyBatch(c))).get())))
  const o = ok ? await readPhoto(c.env, f.key) : null
  if (!f || !o) throw notFound()
  return new Response(o, { headers: { 'content-type': f.mime, 'cache-control': 'private, max-age=86400', 'content-disposition': `inline; filename="${f.kind}.${f.mime === 'image/jpeg' ? 'jpg' : 'pdf'}"`, 'content-security-policy': "default-src 'none'; sandbox" } })
})

/* ---- the student's own side ---- */
export const myRoutes = new Hono<App>()
myRoutes.use(only('student'))
myRoutes.get('/fees', async c => c.json(await account(c, c.var.user.id)))
myRoutes.get('/coming', async c => c.json(c.var.user.active ? await comingTests(c) : []))
myRoutes.get('/card', async c => { stillHere(c); return c.json(cardsOf(await db(c).select(cardRow).from(students).where(eq(students.id, c.var.user.id)))) })
myRoutes.get('/results', async c => c.json(await report(c, eq(students.id, c.var.user.id))))
myRoutes.get('/results/:id', async c => c.json(await myResult(c, num(c.req.param('id')))))
myRoutes.get('/', async c => {
  const p = await profile(c, c.var.user.id), a = p.aadhaarEnc ? await open(c.env, p.aadhaarEnc) : ''
  return c.json({ student: { ...p.s, aadhaar: a && 'XXXX XXXX ' + a.slice(8) }, batches: p.hist, plan: p.plan && { type: p.plan.type, amount: p.plan.amount } })
})
const stillHere = (c: Ctx) => { if (!c.var.user.active) throw new Problem(403, 'Contact the office to change this|इसे बदलने के लिए कार्यालय से मिलें') }
myRoutes.patch('/', async c => {
  stillHere(c)
  const v = mySelf.parse(await c.req.json()), id = c.var.user.id, old = (await db(c).select().from(students).where(eq(students.id, id)).get())!
  if (!v.email && !old.aadhaarHash) throw new Problem(400, 'You need this email to log in|लॉगिन के लिए यह ईमेल ज़रूरी है', { email: 'You need this email to log in|लॉगिन के लिए यह ईमेल ज़रूरी है' })
  await clash(c, { aadhaar: '', email: v.email, booklet: '' }, id)
  const next = { ...v, email: v.email || null }, ch = (Object.keys(next) as (keyof typeof next)[]).filter(k => next[k] !== old[k])
  if (ch.length) await db(c).batch([db(c).update(students).set(next).where(eq(students.id, id)), note(c, 'student.self', 'student', id, ch.map(k => `${k}: ${old[k] || '–'} → ${next[k] || '–'}`).join('; '))])
  return c.json({ ok: true })
})
myRoutes.put('/photo', c => { stillHere(c); return store(c, c.var.user.id, 'photo') })

/** Signs a student out everywhere, for example when a phone is lost. */
studentRoutes.post('/:id/signout', admin, async c => {
  const id = num(c.req.param('id')), s = await db(c).select({ a: students.aadhaarEnc, email: students.email }).from(students).where(eq(students.id, id)).get()
  if (!s) throw notFound()
  const keys = await unlock(c.env, [...(s.a ? [await open(c.env, s.a)] : []), ...(s.email ? [s.email] : [])])
  await db(c).batch([db(c).delete(logins).where(eq(logins.studentId, id)), db(c).delete(loginTries).where(inArray(loginTries.key, keys)), note(c, 'student.signout', 'student', id)])
  return c.json({ ok: true })
})

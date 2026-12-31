import { and, desc, eq, exists, inArray, isNull, like, or, type SQL, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { batchMove, digits, type FileKind, LIMITS, mySelf, profileMissing, studentEdit, studentNew, today } from '../shared/rules.ts'
import { note, only } from './auth.ts'
import { account, firstCharges, monthCharges, upToDate } from './fees.ts'
import { type App, type Ctx, db, notFound, Problem } from './env.ts'
import { academicSessions, batches, batchSubjects, enrolments, feePlans, files, logins, students } from './schema.ts'
import { keyed, open, random, seal } from './secrets.ts'

const PAGE = 25
const num = (v: string | undefined) => { const n = Number(v); if (!Number.isInteger(n) || n < 1) throw notFound(); return n }
/** Batches where this teacher teaches something. */
const teaches = (c: Ctx) => db(c).select({ id: batchSubjects.batchId }).from(batchSubjects).where(eq(batchSubjects.teacherId, c.var.user.id))
const inMyBatch = (c: Ctx) => exists(db(c).select({ x: sql`1` }).from(enrolments).where(and(eq(enrolments.studentId, students.id), isNull(enrolments.endOn), inArray(enrolments.batchId, teaches(c)))))

const openBatches = async (c: Ctx, ids: number[]) => ids.length ? db(c).select({ studentId: enrolments.studentId, id: batches.id, code: batches.code }).from(enrolments).innerJoin(batches, eq(batches.id, enrolments.batchId)).where(and(inArray(enrolments.studentId, ids), isNull(enrolments.endOn))) : []

/** Turns "this Aadhaar is already used" into a message that names the student. */
async function clash(c: Ctx, v: { aadhaar: string; email: string; booklet: string }, self = 0) {
  const hash = v.aadhaar ? await keyed(c.env, 'aadhaar', v.aadhaar) : null, or_: SQL[] = []
  if (hash) or_.push(eq(students.aadhaarHash, hash)); if (v.email) or_.push(eq(students.email, v.email)); if (v.booklet) or_.push(eq(students.booklet, v.booklet))
  const rows = or_.length ? await db(c).select().from(students).where(or(...or_)) : [], f: Record<string, string> = {}, staffSide = c.var.user.role !== 'student'
  for (const r of rows) if (r.id !== self) {
    const who = staffSide ? [`${r.name}, no. ${100 + r.id}`, `${r.name}, नंबर ${100 + r.id}`] : ['someone else', 'किसी और']
    const m = (en: string, hi: string) => `${en} already belongs to ${who[0]}|${hi} पहले से ${who[1]} का है`
    if (hash && r.aadhaarHash === hash) f.aadhaar = m('This Aadhaar', 'यह आधार')
    if (v.email && r.email === v.email) f.email = m('This email', 'यह ईमेल')
    if (v.booklet && r.booklet === v.booklet) f.booklet = m('This number', 'यह नंबर')
  }
  if (Object.keys(f).length) throw new Problem(409, 'Check the marked boxes|निशान वाले खाने जाँचें', f)
  return hash
}

// Column names are written out here: inside a select list Drizzle would drop the table name and match the wrong table.
const hasPhoto = sql<number>`exists(select 1 from files where files.student_id = students.id and files.kind = 'photo')`
const incomplete = sql`(students.mother = '' or students.address = '' or students.school = '' or students.email is null or not ${hasPhoto})`

async function profile(c: Ctx, id: number) {
  const s = await db(c).select().from(students).where(eq(students.id, id)).get()
  if (!s) throw notFound()
  const [hist, docs, plan] = await db(c).batch([
    // In a batch, D1 loses columns that share a name, so no two columns here may be called the same.
    db(c).select({ id: enrolments.id, batchId: enrolments.batchId, code: batches.code, className: batches.className, session: academicSessions.name, startOn: enrolments.startOn, endOn: enrolments.endOn }).from(enrolments)
      .innerJoin(batches, eq(batches.id, enrolments.batchId)).innerJoin(academicSessions, eq(academicSessions.id, batches.sessionId)).where(eq(enrolments.studentId, id)).orderBy(desc(enrolments.id)),
    db(c).select({ id: files.id, kind: files.kind, mime: files.mime, bytes: files.bytes }).from(files).where(eq(files.studentId, id)),
    db(c).select().from(feePlans).where(eq(feePlans.studentId, id)).orderBy(desc(feePlans.id)).limit(1),
  ])
  const photo = docs.find(d => d.kind === 'photo')?.id ?? null
  const { aadhaarEnc, aadhaarHash: _h, ...rest } = s
  return { s: { ...rest, email: s.email ?? '', booklet: s.booklet ?? '', no: 100 + s.id, photo, missing: profileMissing({ ...s, photo }) }, aadhaarEnc, hist, docs, plan: plan[0] ?? null }
}

export const studentRoutes = new Hono<App>()
const admin = only('admin')

studentRoutes.get('/', only('admin', 'teacher'), async c => {
  const { q = '', batch, show = '', page = '1' } = c.req.query(), t = c.var.user.role === 'teacher', w: (SQL | undefined)[] = [eq(students.active, t || show !== 'left')]
  if (t) w.push(inMyBatch(c))
  const term = q.trim().slice(0, 60)
  if (term) {
    const l = `%${term.replace(/[%_\\]/g, '')}%`, d = digits(term), n = Number(d) - 100
    w.push(or(like(students.name, l), ...(t ? [] : [like(students.father, l), like(students.booklet, l)]), ...(d.length >= 4 ? [like(students.mobile, `%${d}%`)] : []), ...(d === term && n > 0 ? [eq(students.id, n)] : [])))
  }
  if (batch) w.push(exists(db(c).select({ x: sql`1` }).from(enrolments).where(and(eq(enrolments.studentId, students.id), eq(enrolments.batchId, num(batch)), isNull(enrolments.endOn)))))
  if (!t && show === 'incomplete') w.push(incomplete)
  if (!t && show === 'new') w.push(sql`${students.createdAt} >= ${new Date(Date.now() - 30 * 86400_000).toISOString()}`)
  const p = Math.max(1, Math.min(1000, Number(page) || 1)), where = and(...w)
  const [rows, [{ n }]] = await db(c).batch([
    db(c).select({ id: students.id, name: students.name, father: students.father, mobile: students.mobile, booklet: students.booklet, active: students.active,
      photo: sql<number | null>`(select id from files where files.student_id = students.id and files.kind = 'photo')`, incomplete: sql<number>`${incomplete}` }).from(students).where(where).orderBy(students.name, students.id).limit(PAGE).offset((p - 1) * PAGE),
    db(c).select({ n: sql<number>`count(*)` }).from(students).where(where),
  ])
  const b = await openBatches(c, rows.map(r => r.id))
  return c.json({ total: n, page: p, size: PAGE, rows: rows.map(r => {
    const x = { id: r.id, no: 100 + r.id, name: r.name, mobile: r.mobile, photo: r.photo, active: r.active, batches: b.filter(e => e.studentId === r.id).map(({ id, code }) => ({ id, code })) }
    return t ? x : { ...x, father: r.father, booklet: r.booklet, incomplete: !!r.incomplete }
  }) })
})

studentRoutes.post('/', admin, async c => {
  const v = studentNew.parse(await c.req.json()), b = await db(c).select().from(batches).where(and(eq(batches.id, v.batchId), eq(batches.active, true))).get()
  if (!b) throw new Problem(400, 'Choose a batch|बैच चुनें', { batchId: 'Choose a batch|बैच चुनें' })
  await upToDate(c)
  const aadhaarHash = await clash(c, v), feeFrom = v.feeFrom || v.startOn.slice(0, 7), last = sql<number>`(select max(id) from students)`
  // One transaction: either the student, batch, fee and log line are all saved, or none is.
  const [[s]] = await db(c).batch([
    db(c).insert(students).values({ name: v.name, father: v.father, mother: v.mother, dob: v.dob, mobile: v.mobile, mobile2: v.mobile2, email: v.email || null, booklet: v.booklet || null, address: v.address, school: v.school,
      aadhaarHash, aadhaarEnc: v.aadhaar ? await seal(c.env, v.aadhaar) : null }).returning({ id: students.id }),
    db(c).insert(enrolments).values({ studentId: last, batchId: b.id, startOn: v.startOn }),
    db(c).insert(feePlans).values({ studentId: last, sessionId: b.sessionId, type: v.feeType, amount: v.feeAmount, firstMonth: v.firstMonthFee, admission: v.admissionFee, test: v.testFee, startOn: v.startOn, feeFrom }),
    ...firstCharges(c, last, b.sessionId, v), ...(v.feeType === 'month' ? [monthCharges(c, last, feeFrom, today().slice(0, 7))] : []),
    note(c, 'student.add', 'student', null, `${v.name}, ${b.code}, fee ${v.feeAmount}/${v.feeType}, admission ${v.admissionFee}, test ${v.testFee}${v.oldDue ? `, old dues ${v.oldDue}` : ''}`),
  ])
  return c.json({ id: s.id, no: 100 + s.id }, 201)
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
  const next = { name: v.name, father: v.father, mother: v.mother, dob: v.dob, mobile: v.mobile, mobile2: v.mobile2, email: v.email || null, booklet: v.booklet || null, address: v.address, school: v.school }
  const changed: string[] = (Object.keys(next) as (keyof typeof next)[]).filter(k => next[k] !== old[k]).map(k => `${k}: ${old[k] ?? '–'} → ${next[k] || '–'}`)
  if (!same) changed.push('aadhaar changed')
  if (changed.length) await db(c).batch([
    db(c).update(students).set({ ...next, ...(same ? {} : { aadhaarHash, aadhaarEnc: v.aadhaar ? await seal(c.env, v.aadhaar) : null }) }).where(eq(students.id, id)), note(c, 'student.edit', 'student', id, changed.join('; '))])
  return c.json({ ok: true })
})

studentRoutes.post('/:id/active', admin, async c => {
  const id = num(c.req.param('id')), { active } = await c.req.json<{ active: boolean }>(), s = await db(c).select().from(students).where(eq(students.id, id)).get()
  if (!s) throw notFound()
  const month = today().slice(0, 7)
  await upToDate(c)
  // Months away are not charged; the month of coming back is.
  await db(c).batch([db(c).update(students).set({ active: !!active, leftOn: active ? null : today() }).where(eq(students.id, id)), ...(active ? [monthCharges(c, id, month, month)] : []), note(c, active ? 'student.return' : 'student.leave', 'student', id, s.name)])
  return c.json({ ok: true })
})

studentRoutes.post('/:id/batch', admin, async c => {
  const id = num(c.req.param('id')), v = batchMove.parse(await c.req.json()), b = await db(c).select().from(batches).where(and(eq(batches.id, v.batchId), eq(batches.active, true))).get(), now = await openBatches(c, [id])
  if (!b || !(await db(c).select({ id: students.id }).from(students).where(eq(students.id, id)).get())) throw notFound()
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
  await c.env.FILES.put(key, buf, { httpMetadata: { contentType: mime } })
  // The row is removed and made again so that its id, and so its address, is always new.
  const [, [f]] = await db(c).batch([db(c).delete(files).where(and(eq(files.studentId, id), eq(files.kind, k))), db(c).insert(files).values({ studentId: id, kind: k, key, mime, bytes: buf.length }).returning({ id: files.id }), note(c, 'file.save', 'student', id, k)])
  if (old) await c.env.FILES.delete(old.key)
  return c.json({ id: f.id })
}
studentRoutes.put('/:id/files/:kind', admin, c => store(c, num(c.req.param('id')), c.req.param('kind')))

export const fileRoutes = new Hono<App>()
fileRoutes.get('/:id', only('admin', 'teacher', 'student'), async c => {
  const f = await db(c).select().from(files).where(eq(files.id, num(c.req.param('id')))).get(), u = c.var.user
  const ok = f && (u.role === 'student' ? f.studentId === u.id && f.kind === 'photo' : u.role !== 'teacher' || (f.kind === 'photo' && !!(await db(c).select({ id: students.id }).from(students).where(and(eq(students.id, f.studentId), inMyBatch(c))).get())))
  const o = ok ? await c.env.FILES.get(f.key) : null
  if (!f || !o) throw notFound()
  return new Response(o.body, { headers: { 'content-type': f.mime, 'cache-control': 'private, max-age=86400', 'content-disposition': `inline; filename="${f.kind}.${f.mime === 'image/jpeg' ? 'jpg' : 'pdf'}"`, 'content-security-policy': "default-src 'none'; sandbox" } })
})

/* ---- the student's own side ---- */
export const myRoutes = new Hono<App>()
myRoutes.use(only('student'))
myRoutes.get('/fees', async c => c.json(await account(c, c.var.user.id)))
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
studentRoutes.post('/:id/signout', admin, async c => { const id = num(c.req.param('id')); await db(c).batch([db(c).delete(logins).where(eq(logins.studentId, id)), note(c, 'student.signout', 'student', id)]); return c.json({ ok: true }) })

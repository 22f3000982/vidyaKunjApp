import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, type SQL, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { addMonth, cancelForm, chargeForm, DUE_DAY, feePlanForm, isDate, months, payForm, refundForm, sumOff, today, waiveForm, yearEnd, yearName } from '../shared/rules.ts'
import { note, only } from './auth.ts'
import { fillSounds, soundsLike } from './find.ts'
import { type App, type Ctx, db, notFound, Problem, doneUpTo, setDone } from './env.ts'
import { batches, charges, enrolments, feeChanges, feePlans, paymentLines, payments, settings, staff, students } from './schema.ts'

const num = (v: string | undefined) => { const n = Number(v); if (!Number.isInteger(n) || n < 1) throw notFound(); return n }
const thisMonth = () => today().slice(0, 7)
const bad = (field: string, message: string, status: 400 | 409 = 400) => new Problem(status, 'Check the marked boxes|निशान वाले खाने जाँचें', { [field]: message })
const money = (n: number) => '₹' + n

/* ---- making the fee rows ---- */
/** Adds the monthly fee for each month in the range, for one student or for all who are still here. Safe to run twice. */
export const monthCharges = (c: Ctx, student: number | SQL | null, from: string, to: string) => db(c).insert(charges).select(sql`
  with recursive m(x) as (select ${from} where ${from} <= ${to} union all select strftime('%Y-%m', x || '-01', '+1 month') from m where x < ${to})
  select null, p.student_id, p.session_id, 'month', m.x, '', max(p.start_on, m.x || ${'-' + DUE_DAY}),
    case when m.x = substr(p.start_on, 1, 7) then p.first_month else coalesce((select h.amount from fee_changes h where h.plan_id = p.id and h.from_month <= m.x order by h.from_month desc limit 1), p.amount) end, 0, 0, ''
  from fee_plans p join students s on s.id = p.student_id join m on m.x >= p.fee_from
  where p.type = 'month' and ${student === null ? sql`s.active = 1` : sql`s.id = ${student}`}`).onConflictDoNothing()

/** Takes away unpaid fees. A row that once had a cancelled payment cannot be removed, so it is waived instead. */
export const dropCharges = (c: Ctx, w: SQL | undefined, reason: string) => { const q = db(c), open = and(w, eq(charges.paid, 0)); return [q.delete(charges).where(and(open, sql`not exists (select 1 from payment_lines l where l.charge_id = charges.id)`)), q.update(charges).set({ waived: sql`amount`, reason }).where(open)] as const }
/** How far ahead a fee can be paid or planned: eleven months after this one. */
const FAR = () => addMonth(thisMonth(), 11)

/** Adds new months the first time anyone opens a fee page in that month, so no timer has to run. */
export async function upToDate(c: Ctx) {
  const now = thisMonth()
  if (doneUpTo(c, 'fees') >= now) return
  const done = (await db(c).select().from(settings).where(eq(settings.key, 'feesUpTo')).get())?.value
  if (done && done >= now) return setDone(c, 'fees', done)
  const from = done ? addMonth(done) : (await db(c).select({ m: sql<string | null>`min(fee_from)` }).from(feePlans).get())?.m ?? now
  await db(c).batch([monthCharges(c, null, from, now), db(c).insert(settings).values({ key: 'feesUpTo', value: now }).onConflictDoUpdate({ target: settings.key, set: { value: now } })])
}

type Start = { startOn: string; feeType: string; feeAmount: number; admissionFee: number; testFee: number; oldDue: number; parts: { dueOn: string; amount: number }[] }
/** Everything except the monthly fee, for a new student. */
export function firstCharges(c: Ctx, studentId: SQL<number>, sessionId: number, v: Start) {
  const l: { kind: 'part' | 'admission' | 'test' | 'old'; dueOn: string; amount: number }[] = []
  if (v.oldDue) l.push({ kind: 'old', dueOn: today() < v.startOn ? today() : v.startOn, amount: v.oldDue })
  if (v.admissionFee) l.push({ kind: 'admission', dueOn: v.startOn, amount: v.admissionFee })
  if (v.testFee) l.push({ kind: 'test', dueOn: v.startOn, amount: v.testFee })
  if (v.feeType === 'year') for (const p of v.parts.length ? v.parts : v.feeAmount ? [{ dueOn: v.startOn, amount: v.feeAmount }] : []) l.push({ kind: 'part', ...p })
  return l.map(x => db(c).insert(charges).values({ studentId, sessionId, ...x }))
}

/* ---- reading ---- */
/** Nobody but the owner may learn that an owner exists. */
export const nameFor = (c: Ctx, role: string | null, name: string | null) => c.var.user.role === 'student' ? null : role === 'owner' && c.var.user.role !== 'owner' ? 'Office' : name

/** A student's whole fee account. The student and the office read the same numbers. */
export async function account(c: Ctx, id: number) {
  await upToDate(c)
  const [[s], list, pays, lines, [plan], codes, changes] = await db(c).batch([
    db(c).select({ id: students.id, no: students.roll, name: students.name, father: students.father, mobile: students.mobile, booklet: students.booklet, active: students.active, photo: sql<number | null>`(select id from files where files.student_id = students.id and files.kind = 'photo')`.as('photo') }).from(students).where(eq(students.id, id)),
    db(c).select().from(charges).where(eq(charges.studentId, id)).orderBy(asc(charges.dueOn), asc(charges.id)),
    db(c).select({ id: payments.id, paidOn: payments.paidOn, method: payments.method, amount: payments.amount, receipt: payments.receipt, book: payments.book, batch: payments.batch, note: payments.note, refundOf: payments.refundOf, cancelledAt: payments.cancelledAt, cancelReason: payments.cancelReason, by: staff.name, role: staff.role })
      .from(payments).innerJoin(staff, eq(staff.id, payments.staffId)).where(eq(payments.studentId, id)).orderBy(desc(payments.paidOn), desc(payments.id)),
    db(c).select({ paymentId: paymentLines.paymentId, chargeId: paymentLines.chargeId, sum: paymentLines.amount }).from(paymentLines).innerJoin(payments, eq(payments.id, paymentLines.paymentId)).where(eq(payments.studentId, id)),
    db(c).select({ planId: feePlans.id, type: feePlans.type, amount: feePlans.amount, first: feePlans.firstMonth, startOn: feePlans.startOn, feeFrom: feePlans.feeFrom, sessionId: feePlans.sessionId }).from(feePlans).where(eq(feePlans.studentId, id)).orderBy(desc(feePlans.id)).limit(1),
    db(c).select({ code: batches.code, className: batches.className, subjects: sql<string | null>`(select group_concat(x.subject, ', ') from batch_subjects x where x.batch_id = batches.id)`.as('subjects') }).from(enrolments).innerJoin(batches, eq(batches.id, enrolments.batchId)).where(and(eq(enrolments.studentId, id), isNull(enrolments.endOn))),
    db(c).select().from(feeChanges).where(sql`${feeChanges.planId} = (select max(p.id) from fee_plans p where p.student_id = ${id})`).orderBy(desc(feeChanges.fromMonth)),
  ])
  if (!s) throw notFound()
  const feeIn = (m: string) => plan && m === plan.startOn.slice(0, 7) ? plan.first : changes.find(h => h.fromMonth <= m)?.amount ?? plan?.amount ?? 0
  const have = new Set(list.map(x => x.month)), now = thisMonth(), last = FAR()
  // Months that are not due yet, but can be paid early.
  const ahead = plan?.type === 'month' && s.active ? months(plan.feeFrom > now ? plan.feeFrom : addMonth(now), last).filter(m => !have.has(m) && feeIn(m) > 0).map(month => ({ month, amount: feeIn(month), dueOn: `${month}-${DUE_DAY}` })) : []
  const office = c.var.user.role !== 'student', t = today()
  return {
    student: { ...s, booklet: s.booklet ?? '', batches: codes.map(b => b.code).join(' + '), className: codes.map(b => b.className).filter(Boolean).join(' + '), subjects: [...new Set(codes.flatMap(b => b.subjects?.split(', ') ?? []))].join(', ') },
    plan: plan ? { type: plan.type, amount: plan.type === 'month' ? feeIn(now < plan.feeFrom ? plan.feeFrom : now === plan.startOn.slice(0, 7) ? addMonth(now) : now) : plan.amount, session: yearName(today()), endsOn: yearEnd(today()), startOn: plan.startOn, next: plan.type === 'month' ? changes.findLast(h => h.fromMonth > now) ?? null : null } : null,
    due: list.reduce((n, x) => n + (x.dueOn <= t ? x.amount - x.waived - x.paid : 0), 0), paid: pays.reduce((n, p) => n + (p.cancelledAt ? 0 : p.amount), 0),
    charges: list.map(({ studentId: _s, sessionId: _y, reason, ...x }) => office ? { ...x, reason } : x), ahead,
    payments: pays.map(({ by, role, note, cancelReason, ...p }) => ({ ...p, by: nameFor(c, role, by), ...(office ? { note, cancelReason } : {}), lines: lines.filter(l => l.paymentId === p.id).map(l => ({ chargeId: l.chargeId, amount: l.sum })) })),
  }
}

export async function moneyNow(c: Ctx) {
  await upToDate(c)
  const t = today(), [[d], [m]] = await Promise.all([
    db(c).all<{ due: number; people: number }>(sql`select coalesce(sum(o.due), 0) due, count(*) people from (select student_id, sum(amount - waived - paid) due from charges indexed by charge_open where amount > waived + paid and due_on <= ${t} group by student_id) o join students s on s.id = o.student_id where s.active = 1`),
    db(c).select({ month: sql<number>`coalesce(sum(amount), 0)`, day: sql<number>`coalesce(sum(case when paid_on = ${t} then amount end), 0)` }).from(payments).where(and(gte(payments.paidOn, t.slice(0, 7) + '-01'), lte(payments.paidOn, t), isNull(payments.cancelledAt))),
  ])
  return { due: d.due, dueStudents: d.people, today: m.day, month: m.month }
}

export const feeRoutes = new Hono<App>()
feeRoutes.use(only('admin'))

/** The next receipt number, from the book this person used last. */
async function nextReceipt(c: Ctx) {
  const last = (mine: boolean) => db(c).select({ book: payments.book }).from(payments).where(and(isNotNull(payments.book), eq(payments.imported, false), ...(mine ? [eq(payments.staffId, c.var.user.id)] : []))).orderBy(desc(payments.id)).limit(1).get()
  const book = (await last(true) ?? await last(false))?.book
  return book ? { book, receipt: await after(c, book) } : null
}
const after = async (c: Ctx, book: string) => ((await db(c).select({ n: sql<number | null>`max(receipt)` }).from(payments).where(eq(payments.book, book)).get())?.n ?? 0) + 1

feeRoutes.get('/next', async c => { const book = (c.req.query('book') ?? '').trim().toUpperCase().slice(0, 10); return c.json(book ? { book, receipt: await after(c, book) } : await nextReceipt(c)) })
/** Tells the Excel import whether a row was already sent. */
feeRoutes.get('/sent/:token', async c => c.json({ sent: !!(await byToken(c, c.req.param('token'))) }))
feeRoutes.get('/students/:id', async c => c.json(await account(c, num(c.req.param('id')))))

const PAGE = 25
/** Who has to pay, who has paid. `all=1` gives every row, for Excel. */
feeRoutes.get('/dues', async c => {
  await upToDate(c)
  const { q = '', batch = '', show = 'due', months: m = '', kind = '', page = '1', all } = c.req.query(), term = q.trim().slice(0, 60).replace(/[%_\\]/g, ''), clear = show === 'clear', p = Math.max(1, Math.min(1000, Number(page) || 1))
  const look = async (loose = false) => {
  const w = [sql`s.active = ${show === 'left' ? 0 : 1}`, clear ? sql`o.student_id is null` : sql`o.student_id is not null`]
  if (term && loose) w.push(sql`s.id in (select id from students where ${soundsLike(term) ?? sql`0`})`)
  else if (term) w.push(sql`(s.name like ${`%${term}%`} or s.father like ${`%${term}%`} or s.booklet like ${`%${term}%`} or s.mobile like ${`%${term}%`} or s.roll = ${Number(term) || 0})`)
  if (batch) w.push(sql`exists(select 1 from enrolments e where e.student_id = s.id and e.batch_id = ${num(batch)} and e.end_on is null)`)
  if (!clear && /^[1-9]$/.test(m)) w.push(m === '3' ? sql`o.months >= 3` : sql`o.months = ${+m}`)
  // Named by hand: on its own SQLite would pick an index that reads every fee ever made.
  const base = sql`with o as (select student_id, sum(amount - waived - paid) due, sum(kind = 'month') months, min(due_on) oldest, group_concat(case when kind = 'month' then month when kind = 'other' then replace(title, ',', ' ') else kind end) what from charges indexed by charge_open where amount > waived + paid and due_on <= ${today()} ${['month', 'part', 'test', 'admission', 'old'].includes(kind) ? sql`and kind = ${kind}` : sql``} group by student_id)`
  const from = sql`from students s left join o on o.student_id = s.id where ${sql.join(w, sql` and `)}`
  const [n] = await db(c).all<{ total: number; due: number }>(sql`${base} select count(*) total, coalesce(sum(o.due), 0) due ${from}`)
  const rows = !n.total ? [] : await db(c).all(sql`${base} select s.id, s.roll no, s.name, s.father, s.mobile, s.booklet, coalesce(o.due, 0) due, coalesce(o.months, 0) months, o.oldest, o.what,
    (select group_concat(b.code, ' + ') from enrolments e join batches b on b.id = e.batch_id where e.student_id = s.id and e.end_on is null) batches,
    (select max(x.paid_on) from payments x where x.student_id = s.id and x.cancelled_at is null and x.amount > 0) lastPaid ${from} order by o.due desc, s.name ${all ? sql`limit 3000` : sql`limit ${PAGE} offset ${(p - 1) * PAGE}`}`)
  return { total: n.total, due: n.due, page: p, size: PAGE, rows }
  }
  let r = await look()
  if (!r.total && /\p{L}/u.test(term)) { await fillSounds(c); r = await look(true) }
  return c.json(r)
})

/** The day register, in the same columns as the paper one. */
feeRoutes.get('/register', async c => {
  const { from = today(), to = from, method = '', batch = '' } = c.req.query()
  if (!isDate(from) || !isDate(to) || to < from || Date.parse(to) - Date.parse(from) > 366 * 86400_000) throw new Problem(400, 'Choose the dates again|तारीख फिर से चुनें')
  const code = batch.slice(0, 20)
  const w = and(gte(payments.paidOn, from), lte(payments.paidOn, to), ...(method === 'cash' || method === 'qr' ? [eq(payments.method, method)] : []), ...(code ? [sql`' + ' || ${payments.batch} || ' + ' like ${`% + ${code.replace(/[%_\\]/g, '')} + %`}`] : []))
  // In a batch, D1 loses columns that share a name, so the second name gets its own.
  const [rows, lines] = await db(c).batch([
    db(c).select({ id: payments.id, studentId: payments.studentId, name: students.name, paidOn: payments.paidOn, batch: payments.batch, receipt: payments.receipt, book: payments.book, amount: payments.amount, method: payments.method, refundOf: payments.refundOf, cancelledAt: payments.cancelledAt, cancelReason: payments.cancelReason, note: payments.note, by: sql<string>`staff.name`.as('by_name'), role: staff.role })
      .from(payments).innerJoin(students, eq(students.id, payments.studentId)).innerJoin(staff, eq(staff.id, payments.staffId)).where(w).orderBy(asc(payments.paidOn), asc(payments.id)).limit(3000),
    db(c).select({ paymentId: paymentLines.paymentId, kind: charges.kind, month: charges.month, title: charges.title }).from(paymentLines).innerJoin(payments, eq(payments.id, paymentLines.paymentId)).innerJoin(charges, eq(charges.id, paymentLines.chargeId)).where(w).orderBy(asc(charges.dueOn)),
  ])
  const by = new Map<number, unknown[]>(); for (const { paymentId, ...l } of lines) by.set(paymentId, [...(by.get(paymentId) ?? []), l])
  const sum = (m: string) => rows.reduce((n, r) => n + (r.cancelledAt || r.method !== m ? 0 : r.amount), 0)
  return c.json({ from, to, cash: sum('cash'), qr: sum('qr'), rows: rows.map(({ role, by: b, ...r }) => ({ ...r, by: nameFor(c, role, b), lines: by.get(r.id) ?? [] })) })
})

/* ---- changing ---- */
const planOf = (c: Ctx, id: number) => db(c).select({ planId: feePlans.id, type: feePlans.type, amount: feePlans.amount, feeFrom: feePlans.feeFrom, startOn: feePlans.startOn, sessionId: feePlans.sessionId }).from(feePlans).where(eq(feePlans.studentId, id)).orderBy(desc(feePlans.id)).limit(1).get()
const MOVED = 'Fee changed'

/** Changes the agreed fee from a month on. What is already paid, and older months, stay as they were. */
feeRoutes.put('/students/:id/plan', async c => {
  await upToDate(c)
  const id = num(c.req.param('id')), v = feePlanForm.parse(await c.req.json()), p = await planOf(c, id), now = thisMonth()
  if (!p) throw notFound()
  const mine = eq(charges.studentId, id), q = db(c), parts = and(mine, eq(charges.kind, 'part'), gte(charges.dueOn, p.startOn)) /* instalments of this year's fee; older years stay */
  if (v.type === 'month') {
    if (v.from < now || v.from > FAR()) throw bad('from', 'Old months cannot be changed|पुराने महीने नहीं बदल सकते')
    const text = `₹${v.amount} a month from ${v.from}`, save = q.insert(feeChanges).values({ planId: p.planId, fromMonth: v.from, amount: v.amount }).onConflictDoUpdate({ target: [feeChanges.planId, feeChanges.fromMonth], set: { amount: v.amount } })
    const later = q.delete(feeChanges).where(and(eq(feeChanges.planId, p.planId), sql`${feeChanges.fromMonth} > ${v.from}`)), log = note(c, 'fee.plan', 'student', id, `${p.type === 'year' ? `₹${p.amount} for the year` : 'monthly fee'} → ${text}`)
    if (p.type === 'month') await q.batch([later, save, ...(v.from <= p.startOn.slice(0, 7) ? [q.update(feePlans).set({ firstMonth: v.amount }).where(eq(feePlans.id, p.planId))] : []), q.update(charges).set({ amount: v.amount, waived: 0, reason: '' }).where(and(mine, eq(charges.kind, 'month'), gte(charges.month, v.from), eq(charges.paid, 0))), log])
    else await q.batch([...dropCharges(c, parts, MOVED), q.delete(feeChanges).where(eq(feeChanges.planId, p.planId)), q.update(feePlans).set({ type: 'month', amount: v.amount, firstMonth: v.amount, feeFrom: v.from }).where(eq(feePlans.id, p.planId)),
      q.update(charges).set({ amount: v.amount, waived: 0, reason: '' }).where(and(mine, eq(charges.kind, 'month'), gte(charges.month, v.from), eq(charges.paid, 0))), monthCharges(c, id, v.from, now), log])
  } else {
    const kept = p.type === 'year' ? await q.select({ amount: charges.amount }).from(charges).where(and(parts, sql`paid > 0`)) : []
    const have = kept.reduce((n, x) => n + x.amount, 0) + v.parts.reduce((n, x) => n + x.amount, 0)
    if (have !== v.amount) throw bad('parts', sumOff(have, v.amount))
    await q.batch([...dropCharges(c, parts, MOVED), ...(p.type === 'month' ? dropCharges(c, and(mine, eq(charges.kind, 'month'), gte(charges.dueOn, now + '-01')), MOVED) : []), q.update(feePlans).set({ type: 'year', amount: v.amount, firstMonth: 0, ...(p.type === 'month' ? { startOn: v.parts.reduce((d, x) => x.dueOn < d ? x.dueOn : d, today()) } : {}) }).where(eq(feePlans.id, p.planId)),
      ...v.parts.map(x => q.insert(charges).values({ studentId: id, sessionId: p.sessionId, kind: 'part', ...x })), note(c, 'fee.plan', 'student', id, `→ ₹${v.amount} for the year: ${v.parts.map(x => `₹${x.amount} on ${x.dueOn}`).join(', ')}`)])
  }
  return c.json({ ok: true })
})

feeRoutes.post('/students/:id/charge', async c => {
  const id = num(c.req.param('id')), v = chargeForm.parse(await c.req.json()), p = await planOf(c, id)
  if (!p) throw notFound()
  if ((v.kind === 'test' || v.kind === 'admission') && await db(c).select({ id: charges.id }).from(charges).where(and(eq(charges.studentId, id), eq(charges.kind, v.kind), gte(charges.dueOn, `${addMonth(v.dueOn.slice(0, 7), -6)}-01`))).get()) throw bad('kind', 'This was already added in the last 6 months|यह पिछले 6 महीने में पहले ही जुड़ चुकी है', 409)
  await db(c).batch([db(c).insert(charges).values({ studentId: id, sessionId: p.sessionId, ...v, title: v.kind === 'other' ? v.title : '' }), note(c, 'fee.add', 'student', id, `${v.title || v.kind}: ${money(v.amount)}`)])
  return c.json({ ok: true }, 201)
})

/** Sets how much of one fee is let off. 0 brings the whole fee back. */
feeRoutes.post('/charges/:id/waive', async c => {
  const id = num(c.req.param('id')), v = waiveForm.parse(await c.req.json()), x = await db(c).select().from(charges).where(eq(charges.id, id)).get()
  if (!x) throw notFound()
  if (v.amount > x.amount - x.paid) throw bad('amount', `The most you can let off is ₹${x.amount - x.paid}|ज़्यादा से ज़्यादा ₹${x.amount - x.paid} माफ़ हो सकता है`)
  await db(c).batch([db(c).update(charges).set({ waived: v.amount, reason: v.amount ? v.reason : '' }).where(eq(charges.id, id)), note(c, 'fee.waive', 'student', x.studentId, `${x.month ?? (x.title || x.kind)}: ${money(x.waived)} → ${money(v.amount)}${v.reason ? `, ${v.reason}` : ''}`)])
  return c.json({ ok: true })
})

const byToken = (c: Ctx, token: string) => db(c).select({ id: payments.id, studentId: payments.studentId }).from(payments).where(eq(payments.token, token)).get()

feeRoutes.post('/students/:id/pay', async c => {
  const id = num(c.req.param('id')), v = payForm.parse(await c.req.json()), done = await byToken(c, v.token)
  if (done) { if (done.studentId !== id) throw notFound(); return c.json({ id: done.id, again: true }) } // the same tap, sent twice
  try {
    const a = await account(c, id), total = v.lines.reduce((n, l) => n + l.amount, 0), early: string[] = [], names: string[] = []
    const lines = v.lines.map((l, i) => {
      const x = l.chargeId ? a.charges.find(x => x.id === l.chargeId) : a.charges.find(x => x.kind === 'month' && x.month === l.month), soon = x ? undefined : a.ahead.find(y => y.month === l.month)
      if (!x && !soon) throw notFound()
      const left = x ? x.amount - x.waived - x.paid : soon!.amount
      if (l.amount > left) throw bad(`lines.${i}.amount`, `Only ₹${left} is left here|यहाँ सिर्फ़ ₹${left} बाकी है`)
      names.push(x ? x.month ?? (x.title || x.kind) : soon!.month)
      if (soon) early.push(soon.month)
      return { key: x ? 'c' + x.id : soon!.month, chargeId: x ? x.id : sql<number>`(select id from charges where student_id = ${id} and kind = 'month' and month = ${soon!.month})`, amount: l.amount }
    })
    if (new Set(lines.map(l => l.key)).size !== lines.length) throw notFound()
    if (v.receipt) {
      const used = await db(c).select({ name: students.name }).from(payments).innerJoin(students, eq(students.id, payments.studentId)).where(and(eq(payments.book, v.book), eq(payments.receipt, v.receipt), isNull(payments.cancelledAt))).get()
      if (used) { const n = await after(c, v.book); throw bad('receipt', `${v.receipt}/${v.book} is already used for ${used.name}. The next is ${n}|${v.receipt}/${v.book} पहले से ${used.name} के नाम है। अगला ${n} है`, 409) }
    }
    const pay = sql<number>`(select id from payments where token = ${v.token})`
    // One transaction: money, what it was for, and the log line are saved together or not at all.
    const r = await db(c).batch([
      db(c).insert(payments).values({ studentId: id, paidOn: v.paidOn, method: v.method, amount: total, receipt: v.receipt, book: v.book || null, batch: a.student.batches, note: v.note, imported: v.imported, token: v.token, staffId: c.var.user.id }).returning({ id: payments.id }),
      ...early.map(m => monthCharges(c, id, m, m)),
      ...lines.map(l => db(c).insert(paymentLines).values({ paymentId: pay, chargeId: l.chargeId, amount: l.amount })),
      note(c, 'fee.pay', 'student', id, `${money(total)}, ${v.receipt ? `${v.receipt}/${v.book}` : 'no receipt'}, ${v.method}, ${v.paidOn}: ${names.join(', ')}`),
    ])
    return c.json({ id: (r[0] as { id: number }[])[0].id }, 201)
  } catch (e) { // the same tap may have won the race a moment ago
    const twin = await byToken(c, v.token); if (twin?.studentId === id) return c.json({ id: twin.id, again: true })
    throw e
  }
})

async function live(c: Ctx) {
  const p = await db(c).select().from(payments).where(eq(payments.id, num(c.req.param('id')))).get()
  if (!p) throw notFound()
  if (p.cancelledAt) throw new Problem(409, 'This is already cancelled|यह पहले से रद्द है')
  return { p, lines: await db(c).select().from(paymentLines).where(eq(paymentLines.paymentId, p.id)).orderBy(desc(paymentLines.chargeId)), refunds: await db(c).select().from(payments).where(and(eq(payments.refundOf, p.id), isNull(payments.cancelledAt))) }
}
const slip = (p: { receipt: number | null; book: string | null }) => p.receipt ? `${p.receipt}/${p.book}` : 'no receipt'

feeRoutes.post('/payments/:id/cancel', async c => {
  const { reason } = cancelForm.parse(await c.req.json()), { p, lines, refunds } = await live(c), q = db(c)
  if (refunds.length) throw new Problem(409, 'Money was given back from this payment. Cancel that first|इस भुगतान से पैसा लौटाया गया है। पहले उसे रद्द करें')
  await q.batch([
    // Cancelling a refund: what it had let off is owed again, before the money counts as paid again.
    ...(p.refundOf ? lines.map(l => q.update(charges).set({ waived: sql`waived - ${-l.amount}` }).where(eq(charges.id, l.chargeId))) : []),
    q.update(payments).set({ cancelledAt: new Date().toISOString(), cancelledBy: c.var.user.id, cancelReason: reason }).where(and(eq(payments.id, p.id), isNull(payments.cancelledAt))),
    note(c, 'fee.cancel', 'student', p.studentId, `${money(p.amount)}, ${slip(p)}, ${p.paidOn}: ${reason}`),
  ] as unknown as Parameters<typeof q.batch>[0])
  return c.json({ ok: true })
})

/** Gives money back. The same amount is let off, so it does not come back as a due. */
feeRoutes.post('/payments/:id/refund', async c => {
  const v = refundForm.parse(await c.req.json()), done = await byToken(c, v.token)
  if (done) return c.json({ id: done.id, again: true })
  const { p, lines, refunds } = await live(c), q = db(c), given = refunds.reduce((n, r) => n - r.amount, 0)
  if (p.amount < 0) throw notFound()
  if (v.amount > p.amount - given) throw bad('amount', `The most you can give back is ₹${p.amount - given}|ज़्यादा से ज़्यादा ₹${p.amount - given} लौटा सकते हैं`)
  if (v.paidOn < p.paidOn) throw bad('paidOn', 'This is before the payment|यह भुगतान से पहले की तारीख है')
  const back = refunds.length ? await q.select().from(paymentLines).where(inArray(paymentLines.paymentId, refunds.map(r => r.id))) : [], out: { chargeId: number; amount: number }[] = []
  let left = v.amount
  for (const l of lines) { const can = Math.min(left, l.amount + back.filter(b => b.chargeId === l.chargeId).reduce((n, b) => n + b.amount, 0)); if (can > 0) { out.push({ chargeId: l.chargeId, amount: can }); left -= can } }
  if (left) throw new Problem(409, 'Someone changed this fee just now. Open it again|यह फीस अभी किसी ने बदली है। फिर से खोलें')
  const r = await q.batch([
    q.insert(payments).values({ studentId: p.studentId, paidOn: v.paidOn, method: v.method, amount: -v.amount, batch: p.batch, note: v.reason, refundOf: p.id, token: v.token, staffId: c.var.user.id }).returning({ id: payments.id }),
    ...out.flatMap(l => [q.insert(paymentLines).values({ paymentId: sql<number>`(select id from payments where token = ${v.token})`, chargeId: l.chargeId, amount: -l.amount }), q.update(charges).set({ waived: sql`waived + ${l.amount}` }).where(eq(charges.id, l.chargeId))]),
    note(c, 'fee.refund', 'student', p.studentId, `${money(v.amount)} from ${slip(p)}: ${v.reason}`),
  ])
  return c.json({ id: (r[0] as { id: number }[])[0].id }, 201)
})

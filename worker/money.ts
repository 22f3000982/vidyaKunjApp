// Money that goes out, what is left, and the owner's check of every entry.
import { and, asc, desc, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { addMonth, cancelForm, cashForm, isDate, isMonth, salaryPay, salarySet, spendForm, today } from '../shared/rules.ts'
import { note, only } from './auth.ts'
import { type App, type Ctx, db, notFound, Problem, doneUpTo, setDone } from './env.ts'
import { moneyNow, nameFor } from './fees.ts'
import { cashCounts, charges, enrolments, paymentLines, payments, salaries, settings, spends, staff, students } from './schema.ts'

const num = (v: string | undefined) => { const n = Number(v); if (!Number.isInteger(n) || n < 1) throw notFound(); return n }
const thisMonth = () => today().slice(0, 7), rs = (n: number) => '₹' + n
const bad = (field: string, message: string, status: 400 | 409 = 400) => new Problem(status, 'Check the marked boxes|निशान वाले खाने जाँचें', { [field]: message })
const monthOf = (c: Ctx, last = thisMonth()) => { const m = c.req.query('month') || thisMonth(); if (!isMonth(m) || m > last) throw notFound(); return m }
const inMonth = (m: string) => and(gte(spends.spentOn, m + '-01'), lt(spends.spentOn, addMonth(m) + '-01'))

export const moneyRoutes = new Hono<App>()
const byToken = (c: Ctx, token: string) => db(c).select({ id: spends.id, kind: spends.kind, teacherId: spends.teacherId }).from(spends).where(eq(spends.token, token)).get()

/* ---- expenses ---- */
moneyRoutes.get('/spends', only('admin'), async c => {
  const month = monthOf(c), rows = await db(c).select({ id: spends.id, spentOn: spends.spentOn, category: spends.category, amount: spends.amount, method: spends.method, note: spends.note, cancelledAt: spends.cancelledAt, cancelReason: spends.cancelReason, by: staff.name, role: staff.role })
    .from(spends).innerJoin(staff, eq(staff.id, spends.staffId)).where(and(eq(spends.kind, 'expense'), inMonth(month))).orderBy(desc(spends.spentOn), desc(spends.id)).limit(2000)
  const used = await db(c).selectDistinct({ category: spends.category }).from(spends).where(eq(spends.kind, 'expense')).limit(200)
  return c.json({ month, rows: rows.map(({ role, by, ...r }) => ({ ...r, by: nameFor(c, role, by) })), categories: used.map(u => u.category) })
})
moneyRoutes.post('/spends', only('admin'), async c => {
  const v = spendForm.parse(await c.req.json()), done = await byToken(c, v.token)
  if (done) return c.json({ id: done.id, again: true })
  try {
    const [[r]] = await db(c).batch([db(c).insert(spends).values({ kind: 'expense', ...v, staffId: c.var.user.id }).returning({ id: spends.id }), note(c, 'spend.add', 'spend', sql<number>`(select id from spends where token = ${v.token})`, `${v.category}: ${rs(v.amount)}, ${v.method}, ${v.spentOn}${v.note ? `, ${v.note}` : ''}`)])
    return c.json({ id: r.id }, 201)
  } catch (e) { const twin = await byToken(c, v.token); if (twin) return c.json({ id: twin.id, again: true }); throw e }
})
/** Cancels an expense or a salary payment. */
moneyRoutes.post('/spends/:id/cancel', only('admin'), async c => {
  const { reason } = cancelForm.parse(await c.req.json()), id = num(c.req.param('id')), p = await db(c).select({ s: spends, who: staff.name }).from(spends).leftJoin(staff, eq(staff.id, spends.teacherId)).where(eq(spends.id, id)).get()
  if (!p) throw notFound()
  if (p.s.cancelledAt) throw new Problem(409, 'This is already cancelled|यह पहले से रद्द है')
  await db(c).batch([db(c).update(spends).set({ cancelledAt: new Date().toISOString(), cancelledBy: c.var.user.id, cancelReason: reason }).where(eq(spends.id, id)),
    note(c, p.s.kind === 'salary' ? 'salary.cancel' : 'spend.cancel', 'spend', id, `${p.s.kind === 'salary' ? `${p.who}, ${p.s.month}` : p.s.category}: ${rs(p.s.amount)}, ${p.s.spentOn}: ${reason}`)])
  return c.json({ ok: true })
})

/* ---- salary ---- */
/** Writes down each finished month once, so a later change of salary does not change old months. Runs by itself when someone opens the page. */
export async function keepSalaries(c: Ctx) {
  const last = addMonth(thisMonth(), -1)
  if (doneUpTo(c, 'salary') >= last) return
  const done = (await db(c).select().from(settings).where(eq(settings.key, 'salaryUpTo')).get())?.value
  if (done && done >= last) return setDone(c, 'salary', done)
  const q = db(c), save = q.insert(settings).values({ key: 'salaryUpTo', value: last }).onConflictDoUpdate({ target: settings.key, set: { value: last } })
  if (!done) { await save; return }
  const from = addMonth(done)
  await q.batch([q.insert(salaries).select(sql`with recursive m(x) as (select ${from} union all select strftime('%Y-%m', x || '-01', '+1 month') from m where x < ${last})
    select s.id, m.x, s.pay_type, s.pay_amount, null, case when s.pay_type = 'month' then max(s.pay_amount, (select coalesce(sum(y.amount), 0) from spends y where y.teacher_id = s.id and y.month = m.x and y.cancelled_at is null)) end, 0, '' from staff s join m on m.x >= strftime('%Y-%m', s.created_at, '+330 minutes') where s.role = 'teacher' and s.active = 1 and s.pay_amount > 0`).onConflictDoNothing(), save])
}
/** A teacher who leaves keeps this month's salary on the list. The office can then change it. */
export const lastSalary = (c: Ctx, p: { id: number; payType: 'month' | 'lecture'; payAmount: number }) => db(c).insert(salaries).values({ staffId: p.id, month: thisMonth(), type: p.payType, rate: p.payAmount, amount: p.payType === 'month' ? p.payAmount : null }).onConflictDoNothing()

type Pay = { id: number; payType: 'month' | 'lecture'; payAmount: number; active: boolean }
/** What is written for the month, or for a running month what the agreed salary gives. */
const salaryIn = (p: Pay, m: string, row?: typeof salaries.$inferSelect) => row ? { type: row.type, rate: row.rate, lectures: row.lectures, amount: row.amount, extra: row.extra, note: row.note, set: true }
  : { type: p.payType, rate: p.payAmount, lectures: null, amount: p.payType === 'month' && p.payAmount && m >= thisMonth() ? p.payAmount : null, extra: 0, note: '', set: false }

moneyRoutes.get('/salary', only('admin'), async c => {
  await keepSalaries(c)
  const month = monthOf(c, addMonth(thisMonth())), q = db(c), [people, rows, pays, old, oldPaid] = await q.batch([
    q.select({ id: staff.id, name: staff.name, payType: staff.payType, payAmount: staff.payAmount, active: staff.active }).from(staff).where(eq(staff.role, 'teacher')).orderBy(asc(staff.name)),
    q.select().from(salaries).where(eq(salaries.month, month)),
    q.select({ id: spends.id, teacherId: spends.teacherId, spentOn: spends.spentOn, amount: spends.amount, method: spends.method, note: spends.note, cancelledAt: spends.cancelledAt, cancelReason: spends.cancelReason, by: staff.name, role: staff.role }).from(spends).innerJoin(staff, eq(staff.id, spends.staffId)).where(and(eq(spends.kind, 'salary'), eq(spends.month, month))).orderBy(asc(spends.id)),
    q.select().from(salaries).where(lt(salaries.month, month)),
    q.select({ teacherId: spends.teacherId, month: spends.month, sum: sql<number>`sum(amount)`.as('total') }).from(spends).where(and(eq(spends.kind, 'salary'), lt(spends.month, month), isNull(spends.cancelledAt))).groupBy(spends.teacherId, spends.month),
  ])
  // The timetable knows how many classes a teacher should have had.
  const week = await q.all<{ t: number; day: number; n: number }>(sql`select x.teacher_id t, l.day, count(*) n from lessons l join batches b on b.id = l.batch_id and b.active = 1 join academic_sessions a on a.id = b.session_id and a.current = 1 join batch_subjects x on x.batch_id = l.batch_id and lower(x.subject) = lower(l.subject) where x.teacher_id is not null group by x.teacher_id, l.day`)
  const days = [0, 0, 0, 0, 0, 0, 0, 0], end = month === thisMonth() ? today() : month + '-31'; if (month <= thisMonth()) for (let d = new Date(month + '-01T00:00:00Z'); d.toISOString().slice(0, 7) === month && d.toISOString().slice(0, 10) <= end; d.setUTCDate(d.getUTCDate() + 1)) days[d.getUTCDay() || 7]++
  return c.json({ month, rows: people.flatMap(p => {
    const row = rows.find(r => r.staffId === p.id), mine = pays.filter(x => x.teacherId === p.id)
    if (!p.active && !row && !mine.length) return []
    const s = salaryIn(p, month, row), before = old.filter(o => o.staffId === p.id).map(o => ({ month: o.month, left: o.amount === null ? null : o.amount + o.extra - (oldPaid.find(x => x.teacherId === p.id && x.month === o.month)?.sum ?? 0) })).filter(o => o.left !== 0)
    return [{ id: p.id, name: p.name, active: p.active, ...s, paid: mine.reduce((n, x) => n + (x.cancelledAt ? 0 : x.amount), 0), hint: s.type === 'lecture' ? week.filter(w => w.t === p.id).reduce((n, w) => n + w.n * days[w.day], 0) : 0, before, payments: mine.map(({ teacherId: _, role, by, ...x }) => ({ ...x, by: nameFor(c, role, by) })) }]
  }) })
})
async function teacher(c: Ctx, month: string) {
  await keepSalaries(c)
  const p = await db(c).select({ id: staff.id, name: staff.name, role: staff.role, payType: staff.payType, payAmount: staff.payAmount, active: staff.active }).from(staff).where(eq(staff.id, num(c.req.param('id')))).get()
  if (!p || p.role !== 'teacher' || month > addMonth(thisMonth())) throw notFound()
  const [row, sum] = await Promise.all([db(c).select().from(salaries).where(and(eq(salaries.staffId, p.id), eq(salaries.month, month))).get(), db(c).select({ n: sql<number>`coalesce(sum(amount), 0)` }).from(spends).where(and(eq(spends.teacherId, p.id), eq(spends.month, month), isNull(spends.cancelledAt))).get()])
  return { p, s: salaryIn(p, month, row), paid: sum!.n }
}
/** Writes the month's salary: lectures, or a changed amount, with a bonus or a cut. */
moneyRoutes.put('/salary/:id', only('admin'), async c => {
  const v = salarySet.parse(await c.req.json()), { p, s, paid } = await teacher(c, v.month), by = s.type === 'lecture'
  if (by && v.lectures === undefined) throw bad('lectures', 'Write the number of lectures|लेक्चर की संख्या लिखें')
  if (!by && v.amount === undefined) throw bad('amount', 'Write the amount|राशि लिखें')
  const amount = by ? s.rate * v.lectures! : v.amount!, all = amount + v.extra, row = { type: s.type, rate: s.rate, lectures: by ? v.lectures! : null, amount, extra: v.extra, note: v.note }
  if (all < 0) throw bad('extra', 'The cut is more than the salary|कटौती वेतन से ज़्यादा है')
  if (all < paid) throw bad(by ? 'lectures' : 'amount', `₹${paid} is already paid for this month|इस महीने के ₹${paid} दिए जा चुके हैं`, 409)
  if (s.set && s.lectures === row.lectures && s.amount === amount && s.extra === v.extra && s.note === v.note) return c.json({ ok: true })
  await db(c).batch([db(c).insert(salaries).values({ staffId: p.id, month: v.month, ...row }).onConflictDoUpdate({ target: [salaries.staffId, salaries.month], set: row }), note(c, 'salary.set', 'staff', p.id, `${p.name}, ${v.month}: ${s.amount === null ? '–' : rs(s.amount + s.extra)} → ${rs(all)}${by ? ` (${v.lectures} × ${rs(s.rate)})` : ''}${v.note ? `, ${v.note}` : ''}`)])
  return c.json({ ok: true })
})
moneyRoutes.post('/salary/:id/pay', only('admin'), async c => {
  const v = salaryPay.parse(await c.req.json()), done = await byToken(c, v.token)
  if (done) { if (done.teacherId !== num(c.req.param('id'))) throw notFound(); return c.json({ id: done.id, again: true }) }
  const { p, s, paid } = await teacher(c, v.month), q = db(c)
  if (s.amount === null && s.type === 'month') throw bad('amount', "First write this month's salary|पहले इस महीने का वेतन लिखें", 409)
  const left = s.amount === null ? Infinity : s.amount + s.extra - paid // lectures not written yet: this is an advance
  if (v.amount > left) throw bad('amount', left > 0 ? `Only ₹${left} is left|सिर्फ़ ₹${left} बाकी है` : 'Nothing is left to pay|कुछ देना बाकी नहीं')
  try {
    await q.batch([
      ...(s.set || s.amount === null ? [] : [q.insert(salaries).values({ staffId: p.id, month: v.month, type: s.type, rate: s.rate, amount: s.amount }).onConflictDoNothing()]),
      q.insert(spends).values({ kind: 'salary', spentOn: v.paidOn, teacherId: p.id, month: v.month, amount: v.amount, method: v.method, note: v.note, token: v.token, staffId: c.var.user.id }),
      note(c, 'salary.pay', 'staff', p.id, `${p.name}, ${v.month}: ${rs(v.amount)}, ${v.method}, ${v.paidOn}`)] as unknown as Parameters<typeof q.batch>[0])
    return c.json({ id: (await byToken(c, v.token))!.id }, 201)
  } catch (e) { const twin = await byToken(c, v.token); if (twin?.teacherId === p.id) return c.json({ id: twin.id, again: true }); throw e }
})
/** A teacher's own salary, month by month. */
moneyRoutes.get('/mine', only('teacher'), async c => {
  await keepSalaries(c)
  const id = c.var.user.id, q = db(c), [[p], rows, pays] = await q.batch([
    q.select({ id: staff.id, payType: staff.payType, payAmount: staff.payAmount, active: staff.active }).from(staff).where(eq(staff.id, id)), q.select().from(salaries).where(eq(salaries.staffId, id)).orderBy(desc(salaries.month)).limit(24),
    q.select({ month: spends.month, spentOn: spends.spentOn, amount: spends.amount, method: spends.method }).from(spends).where(and(eq(spends.teacherId, id), isNull(spends.cancelledAt))).orderBy(asc(spends.spentOn), asc(spends.id)),
  ])
  const list = [...new Set([thisMonth(), ...rows.map(r => r.month), ...pays.map(x => x.month!)])].sort().reverse().slice(0, 24)
  return c.json({ type: p.payType, rate: p.payAmount, months: list.map(month => { const { set: _, ...s } = salaryIn(p, month, rows.find(r => r.month === month)), mine = pays.filter(x => x.month === month); return { month, ...s, paid: mine.reduce((n, x) => n + x.amount, 0), payments: mine.map(({ month: _m, ...x }) => x) } }) })
})

/* ---- the month in one page ---- */
moneyRoutes.get('/report', only('admin'), async c => {
  const month = monthOf(c), first = addMonth(month, -11), q = db(c), from = month + '-01', to = addMonth(month) + '-01', live = and(gte(payments.paidOn, from), lt(payments.paidOn, to), isNull(payments.cancelledAt))
  const [ins, outs, kinds, codes, cats, pay, [fresh], [gone]] = await q.batch([
    q.select({ m: sql<string>`substr(paid_on, 1, 7)`.as('m'), method: payments.method, sum: sql<number>`sum(amount)`.as('total'), back: sql<number>`-sum(case when amount < 0 then amount else 0 end)`.as('back') }).from(payments).where(and(gte(payments.paidOn, first + '-01'), lt(payments.paidOn, to), isNull(payments.cancelledAt))).groupBy(sql`m`, payments.method),
    q.select({ m: sql<string>`substr(spent_on, 1, 7)`.as('m'), kind: spends.kind, method: spends.method, sum: sql<number>`sum(amount)`.as('total') }).from(spends).where(and(gte(spends.spentOn, first + '-01'), lt(spends.spentOn, to), isNull(spends.cancelledAt))).groupBy(sql`m`, spends.kind, spends.method),
    q.select({ kind: charges.kind, sum: sql<number>`sum(payment_lines.amount)`.as('total') }).from(paymentLines).innerJoin(payments, eq(payments.id, paymentLines.paymentId)).innerJoin(charges, eq(charges.id, paymentLines.chargeId)).where(live).groupBy(charges.kind).orderBy(desc(sql`total`)),
    q.select({ batch: payments.batch, sum: sql<number>`sum(amount)`.as('total'), people: sql<number>`count(distinct student_id)`.as('people') }).from(payments).where(live).groupBy(payments.batch).orderBy(desc(sql`total`)),
    q.select({ category: spends.category, sum: sql<number>`sum(amount)`.as('total') }).from(spends).where(and(inMonth(month), eq(spends.kind, 'expense'), isNull(spends.cancelledAt))).groupBy(spends.category).orderBy(desc(sql`total`)),
    q.select({ name: staff.name, sum: sql<number>`sum(spends.amount)`.as('total') }).from(spends).innerJoin(staff, eq(staff.id, spends.teacherId)).where(and(inMonth(month), isNull(spends.cancelledAt))).groupBy(staff.id).orderBy(desc(sql`total`)),
    q.select({ n: sql<number>`count(*)` }).from(sql`(select min(start_on) s from ${enrolments} group by student_id) where s >= ${from} and s < ${to}`),
    q.select({ n: sql<number>`count(*)` }).from(students).where(and(eq(students.active, false), gte(students.leftOn, from), lt(students.leftOn, to))),
  ])
  const sum = <T extends { sum: number }>(l: T[], f: (x: T) => boolean) => l.reduce((n, x) => n + (f(x) ? x.sum : 0), 0)
  const year = Array.from({ length: 12 }, (_, i) => addMonth(first, i)).map(m => { const fees = sum(ins, x => x.m === m), expenses = sum(outs, x => x.m === m && x.kind === 'expense'), salary = sum(outs, x => x.m === m && x.kind === 'salary'); return { m, fees, expenses, salary, left: fees - expenses - salary } })
  const now = await moneyNow(c)
  return c.json({ month, ...year[11], year: year.slice(Math.max(0, year.findIndex(y => y.fees || y.expenses || y.salary))), givenBack: ins.reduce((n, x) => n + (x.m === month ? x.back : 0), 0), kinds, batches: codes, categories: cats, salaries: pay, joined: fresh.n, gone: gone.n, due: now.due, dueStudents: now.dueStudents,
    methods: (['cash', 'qr', 'bank'] as const).map(k => ({ method: k, in: sum(ins, x => x.m === month && x.method === k), out: sum(outs, x => x.m === month && x.method === k) })) })
})

/* ---- the owner's check ---- */
const FEE_CHANGES = ['fee.waive', 'fee.plan', 'fee.add', 'salary.set']
/** Every money entry, by the time it was made or cancelled. */
const entries = sql`select 'pay' k, p.id, coalesce(p.cancelled_at, p.created_at) at, p.paid_on day, p.amount, s.name who, p.student_id studentId, coalesce(p.receipt || '/' || p.book, '') || case when p.note = '' then '' else ' ' || p.note end info, p.method, p.staff_id byId, a.name byName, p.cancelled_by offId, x.name offName, p.cancelled_at off, p.cancel_reason why, exists(select 1 from payments y where y.token = 'back-pay-entry-' || p.id) back
  from payments p join students s on s.id = p.student_id join staff a on a.id = p.staff_id left join staff x on x.id = p.cancelled_by
  union all select p.kind, p.id, coalesce(p.cancelled_at, p.created_at), p.spent_on, p.amount, coalesce(t.name, p.category), null, coalesce(p.month, '') || case when p.note = '' then '' else ' ' || p.note end, p.method, p.staff_id, a.name, p.cancelled_by, x.name, p.cancelled_at, p.cancel_reason, exists(select 1 from spends y where y.token = 'back-spend-entry-' || p.id)
  from spends p join staff a on a.id = p.staff_id left join staff x on x.id = p.cancelled_by left join staff t on t.id = p.teacher_id
  union all select 'change', l.id, l.at, substr(l.at, 1, 10), null, s.name, case when l.entity = 'student' then l.entity_id end, l.detail, l.action, cast(substr(l.actor, instr(l.actor, ':') + 1) as integer), substr(l.actor, instr(l.actor, ' ') + 1), null, null, null, '', 0
  from audit l left join students s on l.entity = 'student' and s.id = l.entity_id where l.action in (${sql.join(FEE_CHANGES.map(a => sql`${a}`), sql`, `)})`
const checkedAt = async (c: Ctx) => (await db(c).select().from(settings).where(eq(settings.key, 'checkedAt')).get())?.value ?? ''
/** How many entries by others came in after the owner's last check. */
export const unchecked = async (c: Ctx) => (await db(c).all<{ n: number }>(sql`select count(*) n from (${entries}) where at > ${await checkedAt(c)} and coalesce(offId, byId) <> ${c.var.user.id}`))[0].n

moneyRoutes.get('/review', only('owner'), async c => {
  const { show = '', by = '', page = '1' } = c.req.query(), p = Math.max(1, Math.min(1000, Number(page) || 1)), since = await checkedAt(c), me = c.var.user.id, SIZE = 40
  const w = [sql`1 = 1`]
  if (show === 'new') w.push(sql`at > ${since} and coalesce(offId, byId) <> ${me}`); else if (show === 'off') w.push(sql`off is not null`); else if (['pay', 'expense', 'salary', 'change'].includes(show)) w.push(sql`k = ${show}`)
  if (by) w.push(sql`(byId = ${num(by)} or offId = ${num(by)})`)
  const from = sql`from (${entries}) where ${sql.join(w, sql` and `)}`
  const [n] = await db(c).all<{ n: number }>(sql`select count(*) n ${from}`), rows = await db(c).all<Record<string, unknown> & { at: string; byId: number; offId: number | null; back: number }>(sql`select * ${from} order by at desc, id desc limit ${SIZE} offset ${(p - 1) * SIZE}`)
  const people = await db(c).select({ id: staff.id, name: staff.name }).from(staff).where(inArray(staff.role, ['owner', 'admin'])).orderBy(asc(staff.name))
  return c.json({ total: n.n, page: p, size: SIZE, unchecked: await unchecked(c), since, people, rows: rows.map(r => ({ ...r, back: !!r.back, fresh: r.at > since && (r.offId ?? r.byId) !== me })) })
})
/** Remembers what the owner has looked at. `at` is the newest entry on the screen, so anything that came in meanwhile stays new. */
moneyRoutes.post('/review/checked', only('owner'), async c => {
  const { at } = await c.req.json<{ at?: unknown }>()
  if (typeof at !== 'string' || !/^20\d\d-\d\d-\d\dT[\d:.]{8,12}Z$/.test(at)) throw notFound()
  await db(c).insert(settings).values({ key: 'checkedAt', value: at }).onConflictDoUpdate({ target: settings.key, set: { value: sql`max(value, ${at})` } })
  return c.json({ ok: true })
})
/** Brings a cancelled entry back as a new one with the same details. The cancelled row stays as it is. */
moneyRoutes.post('/review/:kind/:id/back', only('owner'), async c => {
  const id = num(c.req.param('id')), q = db(c), pay = c.req.param('kind') === 'pay', token = `back-${pay ? 'pay' : 'spend'}-entry-${id}`, twice = new Problem(409, 'This was already brought back|यह पहले ही वापस लाया जा चुका है')
  if (!pay) {
    const p = await q.select().from(spends).where(eq(spends.id, id)).get()
    if (!p?.cancelledAt) throw notFound()
    if (await byToken(c, token)) throw twice
    await q.batch([q.insert(spends).values({ kind: p.kind, spentOn: p.spentOn, category: p.category, teacherId: p.teacherId, month: p.month, amount: p.amount, method: p.method, note: p.note, token, staffId: c.var.user.id }), note(c, p.kind === 'salary' ? 'salary.back' : 'spend.back', 'spend', id, `${p.category || p.month}: ${rs(p.amount)}, ${p.spentOn}`)])
    return c.json({ ok: true }, 201)
  }
  const p = await q.select().from(payments).where(eq(payments.id, id)).get()
  if (!p?.cancelledAt || p.amount < 0) throw notFound()
  if (await q.select({ id: payments.id }).from(payments).where(eq(payments.token, token)).get()) throw twice
  const used = p.receipt ? await q.select({ name: students.name }).from(payments).innerJoin(students, eq(students.id, payments.studentId)).where(and(eq(payments.book, p.book!), eq(payments.receipt, p.receipt), isNull(payments.cancelledAt))).get() : undefined
  if (used) throw new Problem(409, `Receipt ${p.receipt}/${p.book} was entered again for ${used.name}. Look at that entry first|रसीद ${p.receipt}/${p.book} दोबारा ${used.name} के नाम भरी गई है। पहले वह एंट्री देखें`)
  const lines = await q.select({ chargeId: paymentLines.chargeId, amount: paymentLines.amount, left: sql<number>`charges.amount - charges.waived - charges.paid`.as('open_left') }).from(paymentLines).innerJoin(charges, eq(charges.id, paymentLines.chargeId)).where(eq(paymentLines.paymentId, id))
  if (lines.some(l => l.left < l.amount)) throw new Problem(409, 'These fees are already paid or let off by another entry. Open the fee account|ये फीस किसी और एंट्री से जमा या माफ़ हो चुकी है। फीस का खाता देखें')
  const { studentId, paidOn, method, amount, receipt, book, batch, note: text, imported } = p, target = sql<number>`(select id from payments where token = ${token})`
  await q.batch([q.insert(payments).values({ studentId, paidOn, method, amount, receipt, book, batch, note: text, imported, token, staffId: c.var.user.id }), ...lines.map(l => q.insert(paymentLines).values({ paymentId: target, chargeId: l.chargeId, amount: l.amount })), note(c, 'fee.back', 'student', studentId, `${rs(amount)}, ${receipt ? `${receipt}/${book}` : 'no receipt'}, ${paidOn}`)])
  return c.json({ ok: true }, 201)
})

/* ---- the evening count of the cash box ---- */
/** Money in and out in cash from a day on, up to a day. */
const cashOf = async (c: Ctx, to: string, from = '') => (await db(c).all<{ i: number; o: number }>(sql`select (select coalesce(sum(amount), 0) from payments where method = 'cash' and cancelled_at is null and paid_on >= ${from} and paid_on <= ${to}) i, (select coalesce(sum(amount), 0) from spends where method = 'cash' and cancelled_at is null and spent_on >= ${from} and spent_on <= ${to}) o`))[0]
const nextDay = (d: string) => new Date(Date.parse(d) + 86400_000).toISOString().slice(0, 10)
async function box(c: Ctx, day: string) {
  const q = db(c), newest = sql`${cashCounts.id} in (select max(id) from cash_counts group by day)`
  const [[prev], [done], [after]] = await q.batch([
    q.select().from(cashCounts).where(and(lt(cashCounts.day, day), newest)).orderBy(desc(cashCounts.day)).limit(1),
    q.select({ row: cashCounts.id, opening: cashCounts.opening, expected: cashCounts.expected, counted: cashCounts.counted, handed: cashCounts.handed, remark: cashCounts.note, at: cashCounts.createdAt, by: staff.name, role: staff.role }).from(cashCounts).innerJoin(staff, eq(staff.id, cashCounts.staffId)).where(eq(cashCounts.day, day)).orderBy(desc(cashCounts.id)).limit(1),
    q.select({ day: cashCounts.day }).from(cashCounts).where(sql`${cashCounts.day} > ${day}`).limit(1),
  ])
  const from = prev ? nextDay(prev.day) : day, [now, all] = await Promise.all([cashOf(c, day, from), cashOf(c, day)]), total = all.i - all.o, opening = prev ? prev.counted - prev.handed : null
  /** Entries made or cancelled for an older day after that day was counted. */
  const late = prev ? total - prev.total - (now.i - now.o) : 0
  return { day, from, opening, in: now.i, out: now.o, late, total, locked: !!after, done: done ? (({ role, by, ...d }) => ({ ...d, by: nameFor(c, role, by) }))(done) : null }
}
const cashDay = (v: string | undefined) => { const d = v || today(); if (!isDate(d) || d > today()) throw notFound(); return d }
moneyRoutes.get('/cash', only('admin'), async c => {
  const { total: _t, ...b } = await box(c, cashDay(c.req.query('day')))
  const old = await db(c).select({ day: cashCounts.day, expected: cashCounts.expected, counted: cashCounts.counted, handed: cashCounts.handed, note: cashCounts.note, by: staff.name, role: staff.role }).from(cashCounts).innerJoin(staff, eq(staff.id, cashCounts.staffId)).where(sql`${cashCounts.id} in (select max(id) from cash_counts group by day)`).orderBy(desc(cashCounts.day)).limit(14)
  return c.json({ ...b, old: old.map(({ role, by, ...o }) => ({ ...o, by: nameFor(c, role, by) })) })
})
moneyRoutes.post('/cash', only('admin'), async c => {
  const v = cashForm.parse(await c.req.json()), b = await box(c, v.day)
  if (b.locked) throw new Problem(409, 'A later day is already counted, so this one is closed|इसके बाद के दिन का मिलान हो चुका है, इसलिए यह दिन बंद है')
  const opening = b.opening ?? v.opening, expected = opening + b.in - b.out + b.late, off = v.counted - expected
  await db(c).batch([db(c).insert(cashCounts).values({ day: v.day, opening, expected, counted: v.counted, handed: v.handed, total: b.total, note: v.note, staffId: c.var.user.id }), note(c, 'cash.count', 'cash', null, `${v.day}: should be ${rs(expected)}, counted ${rs(v.counted)}${off ? `, ${off > 0 ? 'extra' : 'short'} ${rs(Math.abs(off))}` : ''}${v.handed ? `, handed over ${rs(v.handed)}` : ''}${v.note ? `, ${v.note}` : ''}`)])
  return c.json({ expected, off }, 201)
})

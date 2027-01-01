import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { key, world } from './help.ts'
import { setDone } from '../worker/env.ts'
import { addMonth, months, splitParts, verhoeffOk } from '../shared/rules.ts'

const aad = (n: number) => { const b = '9' + String(n).padStart(10, '0'); for (let i = 0; i < 10; i++) if (verhoeffOk(b + i)) return b + i; throw 0 }
let w: Awaited<ReturnType<typeof world>>, owner: any, admin: any, teacher: any, batch = 0, n = 0, slip = 0
const login = async (e: string, k = e) => { const b = w.browser(); await b.post('/login', { id: e + '@x.com', key: key(k) }); return b }
/** Logins last 7 days, so jumping ahead needs a new one. */
const jump = async (d: string) => { at(d); setDone({ env: w.env }, 'fees', ''); await w.env.DB.prepare("update settings set value = '2026-12' where key = 'feesUpTo'").run(); admin = await login('admin') }
const at = (d: string) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(d + 'T10:00:00+05:30')) }
const add = async (x = {}) => { n++; const r = await admin.post('/students', { name: 'rahul kumar', father: 'rajesh kumar', dob: '2011-05-15', mobile: '98123456' + String(n).padStart(2, '0'), aadhaar: aad(n), batchId: batch, startOn: '2026-10-01', feeType: 'month', feeAmount: 800, firstMonthFee: 400, admissionFee: 500, testFee: 300, ...x }); expect(r.json.error).toBeUndefined(); return r.json.id as number }
const acc = async (id: number) => (await admin.get('/fees/students/' + id)).json
const pay = (id: number, lines: object[], x = {}) => admin.post(`/fees/students/${id}/pay`, { token: crypto.randomUUID(), paidOn: '2026-12-10', method: 'cash', book: '36C', receipt: ++slip, lines, ...x })
const row = (a: any, k: string) => a.charges.find((c: any) => c.month === k || c.kind === k)

beforeAll(async () => {
  at('2026-12-10'); w = await world(); owner = w.browser()
  await owner.post('/setup', { setupKey: 'open-sesame', name: 'The Boss', email: 'boss@owner.com', key: key('owner') })
  for (const role of ['admin', 'teacher']) { await owner.post('/staff', { role, name: role + ' one', email: role + '@x.com', key: key('temp') }); const b = w.browser(); await b.post('/login', { id: role + '@x.com', key: key('temp') }); await b.post('/password', { oldKey: key('temp'), key: key(role) }); if (role === 'admin') admin = b; else teacher = b }
  batch = (await admin.post('/batches', { code: 'EM-16', seats: 40, subjects: [] })).json.id
})
afterEach(() => at('2026-12-10')); afterAll(() => { vi.useRealTimers(); return w.stop() })

describe('months and instalments', () => {
  it('counts across a new year', () => { expect(addMonth('2026-12')).toBe('2027-01'); expect(addMonth('2027-01', -1)).toBe('2026-12'); expect(months('2026-11', '2027-02')).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']) })
  it('always adds up', () => { for (const [t, k] of [[28000, 3], [28000, 5], [1000, 3], [99, 4], [50, 5]] as const) { const p = splitParts(t, k, '2026-06-12', '2027-03-31'); expect(p).toHaveLength(k); expect(p.reduce((a, b) => a + b.amount, 0)).toBe(t); expect(p.every(x => x.amount > 0)).toBe(true) } })
})

describe('what a student owes', () => {
  it('starts with the agreed first month, then the full fee', async () => {
    const a = await acc(await add()); expect(a.charges.map((c: any) => [c.month ?? c.kind, c.amount])).toEqual([['admission', 500], ['test', 300], ['2026-10', 400], ['2026-11', 800], ['2026-12', 800]]); expect(a.due).toBe(2800); expect(a.ahead.map((x: any) => x.month)).toEqual([...months('2027-01', '2027-11')])
  })
  it('leaves out what is waived, and a start in the next month', async () => { const a = await acc(await add({ admissionFee: 0, testFee: 0, startOn: '2027-01-01', firstMonthFee: 800 })); expect(a.charges).toEqual([]); expect(a.due).toBe(0) })
  it('counts from a later month with old dues, for old students', async () => { const a = await acc(await add({ admissionFee: 0, testFee: 0, feeFrom: '2026-12', oldDue: 1600 })); expect(a.charges.map((c: any) => [c.kind, c.amount])).toEqual([['old', 1600], ['month', 800]]) })
  it('adds each new month once, only for those who are still here, and goes on after March', async () => {
    const id = await add(), gone = await add(); await admin.post(`/students/${gone}/active`, { active: false })
    await jump('2027-02-20'); await Promise.all([admin.get('/fees/dues'), admin.get('/home'), acc(id)]); expect((await acc(id)).charges.filter((c: any) => c.kind === 'month').map((c: any) => c.month)).toEqual(months('2026-10', '2027-02')); expect(row(await acc(gone), '2027-01')).toBeUndefined()
    await admin.post(`/students/${gone}/active`, { active: true }); expect(row(await acc(gone), '2027-01')).toBeUndefined(); expect(row(await acc(gone), '2027-02').amount).toBe(800)
    await jump('2027-06-01'); expect((await acc(id)).charges.at(-1).month).toBe('2027-06')
  })
  it('splits a yearly fee, and refuses parts that do not add up', async () => {
    const parts = [{ dueOn: '2026-10-01', amount: 10000 }, { dueOn: '2027-01-05', amount: 18000 }], a = await acc(await add({ feeType: 'year', feeAmount: 28000, firstMonthFee: 0, admissionFee: 0, testFee: 0, parts }))
    expect([a.charges.length, a.due]).toEqual([2, 10000]); expect((await admin.post('/students', { name: 'x y', father: 'a b', dob: '2011-05-15', mobile: '9812345600', aadhaar: aad(9000), batchId: batch, startOn: '2026-10-01', feeType: 'year', feeAmount: 27000, firstMonthFee: 0, admissionFee: 0, testFee: 0, parts })).json.fields.parts).toContain('28000')
  })
})

describe('changing the fee', () => {
  it('never touches older months or money already taken', async () => {
    const id = await add(); await pay(id, [{ month: '2027-01', amount: 800 }]); expect((await admin.call('PUT', `/fees/students/${id}/plan`, { type: 'month', amount: 1000, from: '2026-11' })).status).toBe(400)
    expect((await admin.call('PUT', `/fees/students/${id}/plan`, { type: 'month', amount: 1000, from: '2026-12' })).status).toBe(200)
    const a = await acc(id); expect([row(a, '2026-11').amount, row(a, '2026-12').amount, row(a, '2027-01').amount, a.ahead[0].amount]).toEqual([800, 1000, 800, 1000])
    await jump('2027-02-10'); expect(row(await acc(id), '2027-02').amount).toBe(1000)
  })
  it('moves between monthly and yearly, keeping paid rows', async () => {
    const id = await add({ admissionFee: 0, testFee: 0 }), put = (b: object) => admin.call('PUT', `/fees/students/${id}/plan`, b); await pay(id, [{ month: '2026-12', amount: 300 }])
    expect((await put({ type: 'year', amount: 9000, parts: [{ dueOn: '2026-12-15', amount: 4000 }] })).json.fields.parts).toContain('4000')
    expect((await put({ type: 'year', amount: 9000, parts: [{ dueOn: '2026-12-15', amount: 4000 }, { dueOn: '2027-02-05', amount: 5000 }] })).status).toBe(200)
    let a = await acc(id); expect(a.charges.map((c: any) => [c.kind, c.amount])).toEqual([['month', 400], ['month', 800], ['month', 800], ['part', 4000], ['part', 5000]])
    const part = a.charges.find((c: any) => c.kind === 'part').id; const p = (await pay(id, [{ chargeId: part, amount: 100 }])).json.id; await admin.post(`/fees/payments/${p}/cancel`, { reason: 'wrong child' })
    expect((await put({ type: 'month', amount: 700, from: '2027-01' })).status).toBe(200); a = await acc(id); expect(a.charges.filter((c: any) => c.kind === 'part').every((c: any) => c.waived === c.amount)).toBe(true); expect(a.ahead[0]).toMatchObject({ month: '2027-01', amount: 700 })
  })
  it('lets off part of a fee, but not what is paid', async () => {
    const id = await add(), c = row(await acc(id), '2026-11').id; await pay(id, [{ chargeId: c, amount: 500 }])
    expect((await admin.post(`/fees/charges/${c}/waive`, { amount: 400, reason: 'poor family' })).json.fields.amount).toContain('300'); expect((await admin.post(`/fees/charges/${c}/waive`, { amount: 300 })).json.fields.reason).toBeTruthy()
    await admin.post(`/fees/charges/${c}/waive`, { amount: 300, reason: 'poor family' }); expect((await acc(id)).due).toBe(2000)
  })
  it('adds a test fee once, and any other fee', async () => {
    const id = await add({ testFee: 0 }), f = (x: object) => admin.post(`/fees/students/${id}/charge`, { amount: 300, dueOn: '2026-12-01', ...x }); expect((await f({ kind: 'test' })).status).toBe(201); expect((await f({ kind: 'test' })).status).toBe(409); expect((await f({ kind: 'other' })).json.fields.title).toBeTruthy(); expect((await f({ kind: 'other', title: 'Books' })).status).toBe(201)
  })
})

describe('taking money', () => {
  it('one receipt can cover several months, test and admission, and later months', async () => {
    const id = await add(), a = await acc(id), r = await pay(id, [{ chargeId: row(a, 'admission').id, amount: 500 }, { chargeId: row(a, 'test').id, amount: 300 }, { month: '2026-10', amount: 400 }, { month: '2026-11', amount: 200 }, { month: '2027-01', amount: 800 }])
    expect(r.status).toBe(201); const b = await acc(id); expect([b.due, b.paid, row(b, '2026-11').paid, row(b, '2027-01').paid]).toEqual([1400, 2200, 200, 800]); expect(b.payments[0]).toMatchObject({ amount: 2200, book: '36C', batch: 'EM-16', by: 'Admin One' })
  })
  it('the same tap sent twice, even together, is one payment', async () => {
    const id = await add(), b = { token: crypto.randomUUID(), receipt: ++slip }, r = await Promise.all([1, 2, 3].map(() => pay(id, [{ month: '2026-12', amount: 800 }], b))); expect(new Set(r.map(x => x.json.id)).size).toBe(1); expect((await acc(id)).paid).toBe(800)
  })
  it('two admins cannot take the same due twice', async () => {
    const id = await add(), r = await Promise.all([1, 2, 3, 4].map(() => pay(id, [{ month: '2026-12', amount: 800 }]))); expect(r.filter(x => x.status === 201)).toHaveLength(1); expect(row(await acc(id), '2026-12').paid).toBe(800)
  })
  it('explains a used receipt number, too much money, a future date and a missing number', async () => {
    const id = await add(), l = [{ month: '2026-12', amount: 100 }]; await pay(id, l, { receipt: 9001 }); const r = await pay(id, l, { receipt: 9001, book: '36c ' }); expect(r.status).toBe(409); expect(r.json.fields.receipt).toContain('Rahul Kumar'); expect(r.json.fields.receipt).toContain('9002')
    expect((await pay(id, [{ month: '2026-12', amount: 5000 }])).json.fields['lines.0.amount']).toContain('700'); expect((await pay(id, l, { paidOn: '2026-12-11' })).json.fields.paidOn).toBeTruthy(); expect((await pay(id, l, { receipt: '' })).json.fields.receipt).toBeTruthy(); expect((await pay(id, [])).status).toBe(400)
    expect((await pay(id, l, { paidOn: '2025-02-01', imported: true, receipt: '', book: '' })).status).toBe(201); expect((await admin.get('/fees/next')).json).toEqual({ book: '36C', receipt: 9002 })
  })
  it('cannot pay another student’s fee', async () => { const a = await add(), b = await add(); expect((await pay(a, [{ chargeId: row(await acc(b), '2026-12').id, amount: 100 }])).status).toBe(404) })
  it('cancels, keeps the row, owes the fee again, and frees the number', async () => {
    const id = await add(), r = await pay(id, [{ month: '2026-12', amount: 800 }], { receipt: 9100 }); expect((await admin.post(`/fees/payments/${r.json.id}/cancel`, { reason: '' })).status).toBe(400)
    const two = await Promise.all([1, 2].map(() => admin.post(`/fees/payments/${r.json.id}/cancel`, { reason: 'wrong student' }))); expect(two.filter(x => x.status === 200).length).toBeGreaterThan(0); const a = await acc(id); expect([a.paid, a.due, a.payments[0].cancelReason]).toEqual([0, 2800, 'wrong student'])
    expect((await admin.post(`/fees/payments/${r.json.id}/cancel`, { reason: 'again' })).status).toBe(409); expect((await pay(id, [{ month: '2026-12', amount: 800 }], { receipt: 9100 })).status).toBe(201)
  })
  it('gives money back without making it a due again, and can undo that', async () => {
    const id = await add({ admissionFee: 0, testFee: 0 }), p = (await pay(id, [{ month: '2026-11', amount: 800 }, { month: '2026-12', amount: 800 }])).json.id, back = (amount: number, x = {}) => admin.post(`/fees/payments/${p}/refund`, { token: crypto.randomUUID(), amount, paidOn: '2026-12-10', method: 'cash', reason: 'left early', ...x })
    expect((await back(1700)).json.fields.amount).toContain('1600'); const r = await back(1000); expect(r.status).toBe(201); let a = await acc(id); expect([a.paid, a.due]).toEqual([600, 400]); expect((await back(700)).status).toBe(400); expect((await admin.post(`/fees/payments/${p}/cancel`, { reason: 'mistake' })).status).toBe(409)
    expect((await admin.post(`/fees/payments/${r.json.id}/cancel`, { reason: 'mistake' })).status).toBe(200); a = await acc(id); expect([a.paid, a.due]).toEqual([1600, 400])
  })
  it('the database itself refuses to change or remove money', async () => {
    for (const q of ['update payments set amount = 1', 'delete from payments', 'update payment_lines set amount = 1', 'delete from payment_lines', "update payments set cancelled_at = 'x', amount = 5 where cancelled_at is null"]) await expect(w.env.DB.prepare(q).run()).rejects.toThrow()
    const off = await w.env.DB.prepare('select count(*) n from charges c where c.paid <> (select coalesce(sum(l.amount), 0) from payment_lines l join payments p on p.id = l.payment_id where l.charge_id = c.id and p.cancelled_at is null)').first(); expect(off).toEqual({ n: 0 })
  })
})

describe('lists', () => {
  it('finds who owes, by months, batch, kind and name', async () => {
    const id = await add({ name: 'zoya khan' }), q = async (s: string) => (await admin.get('/fees/dues?' + s)).json, z = await q('q=zoya'); expect(z).toMatchObject({ total: 1, due: 2800 }); expect(z.rows[0]).toMatchObject({ id, months: 3, batches: 'EM-16', oldest: '2026-10-01' }); expect(z.rows[0].what.split(',').sort()).toEqual(['2026-10', '2026-11', '2026-12', 'admission', 'test'])
    expect((await q('q=zoya&months=3')).total).toBe(1); expect((await q('q=zoya&months=1')).total).toBe(0); expect((await q('q=zoya&kind=test')).due).toBe(300); expect((await q(`q=zoya&batch=${batch}`)).total).toBe(1); expect((await q('q=zoya&show=clear')).total).toBe(0)
    const a = await acc(id); await pay(id, a.charges.map((c: any) => ({ chargeId: c.id, amount: c.amount }))); expect((await q('q=zoya')).total).toBe(0); expect((await q('q=zoya&show=clear')).rows[0].lastPaid).toBe('2026-12-10')
  })
  it('the day register adds up and leaves out cancelled money', async () => {
    const id = await add({ name: 'day test' }), one = await pay(id, [{ month: '2026-12', amount: 300 }], { paidOn: '2026-10-07' }); await pay(id, [{ month: '2026-12', amount: 200 }], { paidOn: '2026-10-07', method: 'qr' }); await admin.post(`/fees/payments/${one.json.id}/cancel`, { reason: 'wrong day' })
    const r = (await admin.get('/fees/register?from=2026-10-07')).json; expect([r.cash, r.qr, r.rows.length]).toEqual([0, 200, 2]); expect(r.rows[1].lines).toEqual([{ kind: 'month', month: '2026-12', title: '' }]); expect((await admin.get('/fees/register?from=2026-10-07&batch=EM-1')).json.rows).toEqual([]); expect((await admin.get('/fees/register?from=2026-10-07&batch=EM-16&method=qr')).json.rows).toHaveLength(1); expect((await admin.get('/fees/register?from=bad')).status).toBe(400)
  })
  it('reads only open fees for the dues list', async () => { const plan = await w.env.DB.prepare("explain query plan select student_id, sum(amount - waived - paid) from charges indexed by charge_open where amount > waived + paid and due_on <= '2026-12-10' group by student_id").all(); expect(JSON.stringify(plan.results)).toContain('charge_open') })
})

describe('who can see money', () => {
  beforeAll(async () => { teacher = await login('teacher'); owner = w.browser(); await owner.post('/login', { id: 'boss@owner.com', key: key('owner') }) })
  it('a student sees only their own, a teacher and a visitor see none', async () => {
    const id = await add({ name: 'own fee' }), me = w.browser(), p = (await pay(id, [{ month: '2026-12', amount: 100 }], { note: 'office only' })).json.id; await me.post('/login', { id: aad(n), dob: '2011-05-15' }); const r = await me.get('/my/fees'); expect(r.json.student.name).toBe('Own Fee'); expect(r.json.payments[0].by).toBeNull(); expect(r.text).not.toMatch(/office only|Admin One|reason/i)
    for (const b of [me, teacher]) { for (const g of ['/fees/dues', '/fees/register', '/fees/next', '/fees/students/' + id]) expect((await b.get(g)).status).toBe(403); expect((await b.post(`/fees/payments/${p}/cancel`, { reason: 'hello' })).status).toBe(403); expect((await b.post(`/fees/students/${id}/pay`, {})).status).toBe(403) }
    expect((await teacher.get('/my/fees')).status).toBe(403); expect((await w.browser().get('/fees/dues')).status).toBe(401)
    await admin.post(`/students/${id}/active`, { active: false }); expect((await me.get('/my/fees')).json.payments).toHaveLength(1)
  })
  it('the owner appears to an admin only as Office', async () => {
    const id = await add(); await owner.post(`/fees/students/${id}/pay`, { token: crypto.randomUUID(), paidOn: '2026-08-01', method: 'cash', book: '36C', receipt: ++slip, lines: [{ month: '2026-12', amount: 50 }] })
    for (const p of ['/fees/students/' + id, '/fees/register?from=2026-08-01']) { const t = (await admin.get(p)).text; expect(t).toContain('"Office"'); expect(t).not.toContain('Boss') }
    expect((await owner.get('/fees/register?from=2026-08-01')).json.rows[0].by).toBe('The Boss')
  })
})

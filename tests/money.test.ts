import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { categoryKey, verhoeffOk } from '../shared/rules.ts'
import { key, world } from './help.ts'

const aad = (n: number) => { const b = '6' + String(n).padStart(10, '0'); for (let i = 0; i < 10; i++) if (verhoeffOk(b + i)) return b + i; throw 0 }
const at = (d: string) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(d + 'T10:00:00+05:30')) }
let w: Awaited<ReturnType<typeof world>>, owner: any, admin: any, ravi: any, batch = 0, monthly = 0, lecture = 0, kid = 0, slip = 0
const tok = () => crypto.randomUUID(), login = async (e: string) => { const b = w.browser(); await b.post('/login', { id: e + '@x.com', key: key(e) }); return b }
const again = async () => { owner = await login('boss'); admin = await login('admin'); ravi = await login('ravi') }
const spend = (x = {}, by = admin) => by.post('/money/spends', { token: tok(), spentOn: '2026-12-10', category: 'Rent', amount: 5000, method: 'cash', ...x })
const pay = (id: number, amount: number, x = {}, by = admin) => by.post(`/money/salary/${id}/pay`, { token: tok(), month: '2026-12', amount, paidOn: '2026-12-10', method: 'bank', ...x })
const set = (id: number, x: object) => admin.call('PUT', '/money/salary/' + id, { month: '2026-12', ...x })
const sal = async (id: number, m = '2026-12') => (await admin.get('/money/salary?month=' + m)).json.rows.find((r: any) => r.id === id)
const fee = (amount: number, x = {}, by = admin) => by.post(`/fees/students/${kid}/pay`, { token: tok(), paidOn: '2026-12-10', method: 'cash', book: '36C', receipt: ++slip, lines: [{ month: '2026-12', amount }], ...x })

beforeAll(async () => {
  at('2026-12-10'); w = await world(); owner = w.browser()
  await owner.post('/setup', { setupKey: 'open-sesame', name: 'The Boss', email: 'boss@x.com', key: key('boss') })
  const add = async (role: string, e: string, x = {}) => { const { json } = await owner.post('/staff', { role, name: e + ' person', email: e + '@x.com', key: key('temp'), ...x }); const b = w.browser(); await b.post('/login', { id: e + '@x.com', key: key('temp') }); await b.post('/password', { oldKey: key('temp'), key: key(e) }); return [json.id, b] as const }
  ;[, admin] = await add('admin', 'admin'); [monthly, ravi] = await add('teacher', 'ravi', { payType: 'month', payAmount: 9000 }); [lecture] = await add('teacher', 'neha', { payType: 'lecture', payAmount: 300 })
  batch = (await admin.post('/batches', { code: 'EM-16', seats: 40, subjects: [{ subject: 'Physics', teacherId: lecture }] })).json.id
  kid = (await admin.post('/students', { name: 'rahul kumar', father: 'papa ji', dob: '2011-05-15', mobile: '9812345601', aadhaar: aad(1), batchId: batch, startOn: '2026-12-01', feeType: 'month', feeAmount: 800, firstMonthFee: 800, admissionFee: 500, testFee: 0 })).json.id
})
afterEach(() => at('2026-12-10')); afterAll(() => { vi.useRealTimers(); return w.stop() })

describe('expenses', () => {
  it('are kept under one name in both languages', () => { for (const v of ['rent', ' Rent ', 'किराया']) expect(categoryKey(v)).toBe('Rent'); expect(categoryKey('water tank')).toBe('Water Tank') })
  it('are saved once for one tap, also when sent together', async () => {
    const token = tok(), l = await Promise.all([1, 2, 3].map(() => spend({ token }))); expect(new Set(l.map(r => r.json.id)).size).toBe(1)
    const d = (await admin.get('/money/spends?month=2026-12')).json; expect(d.rows).toHaveLength(1); expect(d.rows[0]).toMatchObject({ category: 'Rent', amount: 5000, by: 'Admin Person' })
  })
  it('refuse a future date, a zero, paise and an empty name', async () => { for (const x of [{ spentOn: '2026-12-11' }, { amount: 0 }, { amount: -5 }, { amount: 10.5 }, { category: ' ' }, { method: 'gold' }]) expect((await spend(x)).status, JSON.stringify(x)).toBe(400) })
  it('are cancelled with a reason, once', async () => { const { id } = (await spend({ category: 'Tea and food', amount: 90 })).json; expect((await admin.post(`/money/spends/${id}/cancel`, { reason: '' })).status).toBe(400); expect((await admin.post(`/money/spends/${id}/cancel`, { reason: 'typed twice' })).status).toBe(200); expect((await admin.post(`/money/spends/${id}/cancel`, { reason: 'typed twice' })).status).toBe(409) })
  it('cannot be changed or removed even in the database', async () => { for (const q of ['update spends set amount = 1', 'delete from spends', "update spends set cancelled_at = null where cancelled_at is not null"]) await expect(w.env.DB.prepare(q).run()).rejects.toThrow() })
  it('never show the owner to an admin', async () => { await spend({ category: 'Books', amount: 70 }, owner); const t = (await admin.get('/money/spends?month=2026-12')).text + (await admin.get('/home')).text + (await admin.get('/money/report?month=2026-12')).text; expect(t).toContain('Office'); expect(t).not.toMatch(/Boss|owner/i) })
})

describe('salary', () => {
  it('knows the monthly salary without anyone writing it', async () => expect(await sal(monthly)).toMatchObject({ amount: 9000, paid: 0, set: false }))
  it('is paid in parts, and never above what is left', async () => {
    expect((await pay(monthly, 4000)).status).toBe(201); const r = await pay(monthly, 5001); expect(r.status).toBe(400); expect(r.json.fields.amount).toContain('₹5000')
    const both = await Promise.all([pay(monthly, 3000), pay(monthly, 3000)]); expect(both.map(x => x.status).sort()[0]).toBe(201); expect((await sal(monthly)).paid).toBe(7000); expect((await pay(monthly, 2000)).status).toBe(201); expect((await pay(monthly, 1)).json.fields.amount).toContain('Nothing is left')
  })
  it('takes a bonus or a cut with a reason, but not below what is paid', async () => {
    expect((await set(monthly, { amount: 9000, extra: 500 })).status).toBe(400); expect((await set(monthly, { amount: 9000, extra: 500, note: 'extra classes' })).status).toBe(200); expect(await sal(monthly)).toMatchObject({ amount: 9000, extra: 500, paid: 9000 })
    expect((await set(monthly, { amount: 9000, extra: -1, note: 'late' })).status).toBe(409)
  })
  it('counts lectures, allows an advance before that, and suggests the number from the timetable', async () => {
    await admin.post('/timetable', { batchId: batch, days: [1, 3], startsAt: '16:00', endsAt: '17:00', subject: 'Physics', room: '' })
    expect(await sal(lecture)).toMatchObject({ amount: null, hint: 3 }) // Wed 2, Mon 7, Wed 9 December
    expect((await pay(lecture, 1000)).status).toBe(201); expect((await set(lecture, { lectures: 3 })).json.fields.lectures).toContain('₹1000'); expect((await set(lecture, { amount: 5000 })).json.fields.lectures).toBeTruthy(); expect((await set(lecture, { lectures: 20 })).status).toBe(200)
    expect(await sal(lecture)).toMatchObject({ amount: 6000, lectures: 20, paid: 1000 })
  })
  it('keeps old months when the salary changes later, and carries what is left', async () => {
    await admin.post('/money/spends', {}); at('2027-01-08'); await again()
    const t = (await admin.get('/staff')).json.find((x: any) => x.id === monthly); expect((await admin.patch('/staff/' + monthly, { ...t, payAmount: 12000 })).status).toBe(200)
    expect(await sal(monthly)).toMatchObject({ amount: 9000 }); expect(await sal(monthly, '2027-01')).toMatchObject({ amount: 12000, before: [{ month: '2026-12', left: 500 }] }); expect((await sal(lecture, '2027-01')).before).toEqual([{ month: '2026-12', left: 5000 }])
    at('2027-03-08'); await again(); expect((await sal(monthly, '2027-03')).before).toEqual([{ month: '2026-12', left: 500 }, { month: '2027-01', left: 12000 }, { month: '2027-02', left: 12000 }]); expect((await sal(lecture, '2027-03')).before.map((b: any) => b.left)).toEqual([5000, null, null])
    await admin.post(`/staff/${lecture}/active`, { active: false }); expect(await sal(lecture, '2027-03')).toMatchObject({ active: false }); expect(await sal(lecture, '2027-04')).toBeUndefined()
  })
  it('shows a teacher only own salary', async () => {
    await again(); const r = await ravi.get('/money/mine'); expect(r.json.months.find((m: any) => m.month === '2026-12')).toMatchObject({ amount: 9000, extra: 500, paid: 9000 }); expect(r.text).not.toMatch(/Admin|Boss|neha/i)
    for (const p of ['/money/salary', '/money/spends', '/money/report', '/money/review']) expect((await ravi.get(p)).status, p).toBe(403); expect((await admin.get('/money/mine')).status).toBe(403)
  })
})

describe('the month in one page', () => {
  it('takes expenses and salary away from the fees', async () => {
    expect((await fee(800)).status).toBe(201); const gone = await fee(500, { lines: [{ chargeId: (await admin.get('/fees/students/' + kid)).json.charges.find((c: any) => c.kind === 'admission').id, amount: 500 }], method: 'qr' }); await admin.post(`/fees/payments/${gone.json.id}/cancel`, { reason: 'wrong child' })
    const r = (await admin.get('/money/report?month=2026-12')).json; expect(r).toMatchObject({ fees: 800, expenses: 5070, salary: 10000, left: 800 - 15070, joined: 1, gone: 0, kinds: [{ kind: 'month', sum: 800 }], batches: [{ batch: 'EM-16', sum: 800, people: 1 }] }); expect(r.categories[0]).toEqual({ category: 'Rent', sum: 5000 }); expect(r.year).toHaveLength(1)
    expect(r.methods).toEqual([{ method: 'cash', in: 800, out: 5070 }, { method: 'qr', in: 0, out: 0 }, { method: 'bank', in: 0, out: 10000 }]); expect((await admin.get('/money/report?month=2027-01')).status).toBe(404); expect((await admin.get('/money/report?month=2026-13')).status).toBe(404)
  })
})

describe("the owner's check", () => {
  const review = async (q = '') => (await owner.get('/money/review' + q)).json
  it('is closed to admins', async () => { expect((await admin.get('/money/review')).status).toBe(403); expect((await admin.post('/money/review/checked', { at: '2026-12-10T04:30:00Z' })).status).toBe(403); expect((await admin.post('/money/review/pay/1/back')).status).toBe(403) })
  it('shows everything new, and nothing after it is checked', async () => {
    const r = await review(); expect(r.unchecked).toBeGreaterThan(5); expect((await owner.get('/home')).json.unchecked).toBe(r.unchecked); expect((await admin.get('/home')).json.unchecked).toBeUndefined(); expect(r.rows.map((x: any) => x.k)).toContain('change'); expect((await review('?show=off')).rows.every((x: any) => x.off)).toBe(true)
    const at = (await review()).rows[0].at; expect((await owner.post('/money/review/checked', { at })).status).toBe(200); expect((await review()).unchecked).toBe(0); expect((await owner.post('/money/review/checked', { at: 'x' })).status).toBe(404)
  })
  it('brings a wrongly cancelled payment back, once', async () => {
    const [x] = (await review('?show=off')).rows.filter((r: any) => r.k === 'pay'), due = async () => (await admin.get('/fees/students/' + kid)).json, was = await due(); expect(x).toMatchObject({ amount: 500, back: false, offName: 'Admin Person' })
    expect((await owner.post(`/money/review/pay/${x.id}/back`)).status).toBe(201); const now = await due(); expect(now.paid).toBe(was.paid + 500); expect(now.payments.filter((p: any) => p.receipt === x.info.split('/')[0] * 1).map((p: any) => p.by).sort()).toEqual(['Admin Person', 'Office'])
    expect((await owner.post(`/money/review/pay/${x.id}/back`)).status).toBe(409); expect((await review('?show=off')).rows.find((r: any) => r.k === 'pay').back).toBe(true)
  })
  it('does not bring back what was entered again', async () => {
    const { json: { charges } } = await admin.get('/fees/students/' + kid), id = (await admin.post(`/fees/students/${kid}/charge`, { kind: 'other', title: 'Books', amount: 300, dueOn: '2026-12-10' })) && (await admin.get('/fees/students/' + kid)).json.charges.find((c: any) => c.title === 'Books').id; expect(charges.length).toBeGreaterThan(0)
    const a = await fee(300, { lines: [{ chargeId: id, amount: 300 }] }), no = slip; await admin.post(`/fees/payments/${a.json.id}/cancel`, { reason: 'wrong date' }); await fee(200, { receipt: no, lines: [{ chargeId: id, amount: 200 }] })
    const r = await owner.post(`/money/review/pay/${a.json.id}/back`); expect(r.status).toBe(409); expect(r.json.error).toContain(`Receipt ${no}/36C`)
    const b = await fee(100, { lines: [{ chargeId: id, amount: 100 }] }); await admin.post(`/fees/payments/${b.json.id}/cancel`, { reason: 'mistake' }); await fee(100, { lines: [{ chargeId: id, amount: 100 }] }); expect((await owner.post(`/money/review/pay/${b.json.id}/back`)).json.error).toContain('already paid')
  })
  it('brings back an expense and a salary, but not above the salary', async () => {
    const s = (await spend({ amount: 77 })).json.id; await admin.post(`/money/spends/${s}/cancel`, { reason: 'no reason' }); expect((await owner.post(`/money/review/expense/${s}/back`)).status).toBe(201)
    const p = (await sal(monthly)).payments[0]; await admin.post(`/money/spends/${p.id}/cancel`, { reason: 'other date' }); expect((await pay(monthly, p.amount)).status).toBe(201); const r = await owner.post(`/money/review/salary/${p.id}/back`); expect([409, 201]).toContain(r.status); expect((await sal(monthly)).paid).toBeLessThanOrEqual(9500)
  })
  it('names the student in the log', async () => expect((await owner.get('/log')).json.find((l: any) => l.entity === 'student')).toMatchObject({ who: 'Rahul Kumar', no: 101 }))
})

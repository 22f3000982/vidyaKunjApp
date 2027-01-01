import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { nextClass, verhoeffOk, yearEnd, yearName } from '../shared/rules.ts'
import { key, world } from './help.ts'

const aad = (n: number) => { const b = '5' + String(n).padStart(10, '0'); for (let i = 0; i < 10; i++) if (verhoeffOk(b + i)) return b + i; throw 0 }
const at = (d: string) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(d + 'T10:00:00+05:30')) }
let w: Awaited<ReturnType<typeof world>>, owner: any, admin: any, n = 0
const go = async (e: string) => { const b = w.browser(); expect((await b.post('/login', { id: e + '@x.com', key: key(e) })).status).toBe(200); return b }
const day = async (d: string) => { at(d); owner = await go('boss'); admin = await go('admin') }
const batch = async (code: string, className = '11th') => (await admin.post('/batches', { code, seats: 40, className, subjects: [{ subject: 'Physics', teacherId: null }] })).json.id
const add = async (batchId: number, x = {}) => { n++; const r = await admin.post('/students', { name: 'Child ' + 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[n], father: 'papa ji', dob: '2011-05-15', mobile: '98123456' + String(n).padStart(2, '0'), aadhaar: aad(n), batchId, startOn: '2026-06-01', feeType: 'month', feeAmount: 800, firstMonthFee: 800, admissionFee: 0, testFee: 0, ...x }); expect(r.status, r.text).toBe(201); return r.json.id as number }
const acc = async (id: number) => (await admin.get('/fees/students/' + id)).json
/** What each month costs after what was let off: { '2026-06': 800 } */
const fees = async (id: number) => Object.fromEntries((await acc(id)).charges.filter((c: any) => c.month && c.amount > c.waived).map((c: any) => [c.month.slice(2), c.amount - c.waived]))
const pay = async (id: number, lines: object[]) => admin.post(`/fees/students/${id}/pay`, { token: 'tok'.padEnd(20, 'x') + ++n, paidOn: new Date().toISOString().slice(0, 10), method: 'cash', receipt: String(n), book: '1A', note: '', lines })

beforeAll(async () => {
  at('2026-06-01'); w = await world(); owner = w.browser()
  await owner.post('/setup', { setupKey: 'open-sesame', name: 'The Boss', email: 'boss@x.com', key: key('boss') })
  await owner.post('/staff', { role: 'admin', name: 'Admin One', email: 'admin@x.com', key: key('temp') }); const b = w.browser(); await b.post('/login', { id: 'admin@x.com', key: key('temp') }); await b.post('/password', { oldKey: key('temp'), key: key('admin') }); admin = await go('admin')
})
afterAll(() => { vi.useRealTimers(); return w.stop() })

it('names a year by its date', () => { expect(yearName('2027-03-31')).toBe('2026–27'); expect(yearName('2027-04-01')).toBe('2027–28'); expect(yearEnd('2027-03-10')).toBe('2028-02-29'); expect(nextClass('11th, English medium')).toBe('12th, English medium'); expect(nextClass('12th')).toBe('') })

describe('leaving and coming back', () => {
  let em = 0, hm = 0, a = 0, b = 0, y = 0
  it('keeps, cuts or drops the fee of the month of leaving', async () => {
    await day('2026-06-01'); em = await batch('EM-16'); hm = await batch('HM-25'); a = await add(em); b = await add(em); const c = await add(em), d = await add(em)
    y = await add(em, { feeType: 'year', feeAmount: 9000, parts: [{ dueOn: '2026-06-01', amount: 4000 }, { dueOn: '2026-11-05', amount: 5000 }] })
    await day('2026-08-20')
    expect((await admin.post(`/students/${a}/active`, { active: false, on: '2026-09-01' })).status).toBe(400); expect((await admin.post(`/students/${a}/active`, { active: false, on: '2026-05-01' })).json.fields.on).toContain('joined')
    await admin.post(`/students/${a}/active`, { active: false }); expect(await fees(a)).toEqual({ '26-06': 800, '26-07': 800, '26-08': 800 })
    await admin.post(`/students/${b}/active`, { active: false, on: '2026-08-10', monthFee: 300 }); expect(await fees(b)).toEqual({ '26-06': 800, '26-07': 800, '26-08': 300 })
    // Left in July, and the office writes it only now: August goes too.
    await admin.post(`/students/${c}/active`, { active: false, on: '2026-07-30', monthFee: 0 }); expect(await fees(c)).toEqual({ '26-06': 800 })
    // Money already taken is never let off.
    await pay(d, [{ month: '2026-08', amount: 500 }]); await admin.post(`/students/${d}/active`, { active: false, monthFee: 0 }); expect((await fees(d))['26-08']).toBe(500)
    await admin.post(`/students/${y}/active`, { active: false, rest: 'drop' }); expect((await acc(y)).charges.map((x: any) => x.amount - x.waived)).toEqual([4000])
  })
  it('starts the fee again from the day of return, and the months away stay free', async () => {
    await day('2027-01-10')
    expect((await admin.post(`/students/${a}/active`, { active: true, on: '2026-08-01' })).json.fields.on).toContain('before the student left')
    expect((await admin.post(`/students/${a}/active`, { active: true, on: '2026-12-18', batchId: hm, first: 400, fee: 1000 })).status).toBe(200); expect(await fees(a)).toEqual({ '26-06': 800, '26-07': 800, '26-08': 800, '26-12': 400, '27-01': 1000 })
    const s = (await admin.get('/students/' + a)).json; expect(s.student).toMatchObject({ active: true, leftOn: null }); expect(s.batches.map((x: any) => [x.code, x.startOn, x.endOn])).toEqual([['HM-25', '2026-12-18', null], ['EM-16', '2026-06-01', '2026-08-20']]); expect((await acc(a)).plan.amount).toBe(1000)
    await admin.post(`/students/${b}/active`, { active: true }); expect(await fees(b)).toEqual({ '26-06': 800, '26-07': 800, '26-08': 300, '27-01': 800 }); expect((await admin.post(`/students/${b}/active`, { active: true })).json.again).toBe(true)
    await admin.post(`/students/${y}/active`, { active: true, first: 3000 }); expect((await acc(y)).due).toBe(7000)
  })
  it('back in the same month: the whole fee, or what the office says', async () => {
    const e = await add(em, { startOn: '2027-01-01' }); await admin.post(`/students/${e}/active`, { active: false, monthFee: 0 }); expect(await fees(e)).toEqual({}); await admin.post(`/students/${e}/active`, { active: true }); expect(await fees(e)).toEqual({ '27-01': 800 })
    await admin.post(`/students/${e}/active`, { active: false, monthFee: 0 }); await admin.post(`/students/${e}/active`, { active: true, first: 250 }); expect(await fees(e)).toEqual({ '27-01': 250 })
  })
})

describe('a batch through the year', () => {
  let b = 0, a = 0, cheap = 0, free = 0, yr = 0, two = 0, gone = 0, other = 0
  it('goes on past April with nothing to press', async () => {
    await day('2027-01-12'); b = await batch('FM-16', '11th, English medium'); other = await batch('XX-1'); const x = { startOn: '2027-01-12' }
    a = await add(b, x); cheap = await add(b, { ...x, feeAmount: 500 }); free = await add(b, { ...x, feeAmount: 0, firstMonthFee: 0 }); gone = await add(b, x); two = await add(other, x); await admin.post(`/students/${two}/batch`, { batchId: b, mode: 'add' })
    yr = await add(b, { ...x, feeType: 'year', feeAmount: 9000, parts: [{ dueOn: '2027-01-12', amount: 4500 }, { dueOn: '2027-07-05', amount: 4500 }] })
    await day('2027-04-09'); expect(Object.keys(await fees(a))).toEqual(['27-01', '27-02', '27-03', '27-04']); expect((await acc(a)).plan.session).toBe('2027–28'); expect((await acc(a)).ahead.at(-1).month).toBe('2028-03')
    expect((await admin.post('/tests', { name: 'May', heldOn: '2027-05-09', batchIds: [b], papers: [{ subject: 'Physics', outOf: 10 }] })).status).toBe(201); expect((await admin.post('/tests', { name: 'Slip', heldOn: '2072-05-09', batchIds: [b], papers: [{ subject: 'Physics', outOf: 10 }] })).status).toBe(400)
  })
  it('takes a new name, class and fee, and keeps every concession', async () => {
    const next = { code: 'FM-17', className: '12th, English medium', mode: 'add', amount: 100, from: '2027-04', test: 300, yearly: true, leaving: [gone] }
    expect((await admin.post(`/batches/${b}/next`, { ...next, code: 'xx-1' })).json.fields.code).toContain('already'); expect((await admin.post(`/batches/${b}/next`, { ...next, from: '2027-03' })).status).toBe(400); expect((await admin.post(`/batches/${b}/next`, { ...next, amount: '' })).json.fields.amount).toBeTruthy()
    expect((await admin.get(`/batches/${b}/students`)).json).toHaveLength(6); const r = await admin.post(`/batches/${b}/next`, next); expect(r.status, r.text).toBe(200)
    expect((await admin.get('/batches')).json.find((x: any) => x.id === b)).toMatchObject({ code: 'FM-17', className: '12th, English medium', students: 5 })
    expect((await fees(a))['27-04']).toBe(900); expect((await fees(a))['27-03']).toBe(800); expect((await fees(cheap))['27-04']).toBe(600); expect(await fees(free)).toEqual({}); expect((await fees(two))['27-04'], 'the fee belongs to the first batch').toBe(800)
    expect((await acc(a)).charges.filter((c: any) => c.kind === 'test').map((c: any) => c.amount)).toEqual([300]); expect((await admin.get('/students/' + gone)).json.student).toMatchObject({ active: false, leftOn: '2027-04-09' }); expect((await fees(gone))['27-04']).toBeUndefined()
    const c = (await acc(yr)).charges.filter((c: any) => c.kind === 'part'); expect(c.map((x: any) => [x.dueOn, x.amount])).toEqual([['2027-01-12', 4500], ['2027-04-09', 4500], ['2027-07-05', 4500], ['2027-10-05', 4500]])
    await day('2027-05-06'); expect((await fees(a))['27-05']).toBe(900); expect((await admin.post(`/fees/students/${a}/charge`, { kind: 'test', amount: 100, dueOn: '2027-05-06' })).status).toBe(409)
  })
  it('changes only the new year of a yearly fee', async () => {
    expect((await admin.call('PUT', `/fees/students/${yr}/plan`, { type: 'year', amount: 12000, parts: [{ dueOn: '2027-06-05', amount: 12000 }] })).status).toBe(200)
    expect((await acc(yr)).charges.filter((c: any) => c.kind === 'part' && c.amount > c.waived).map((x: any) => x.amount)).toEqual([4500, 12000])
  })
  it('one new fee for everyone, except free students', async () => { await admin.post(`/batches/${b}/next`, { code: 'FM-17', className: '12th', mode: 'set', amount: 1000, from: '2027-06' }); await day('2027-06-02'); expect((await fees(cheap))['27-06']).toBe(1000); expect((await fees(cheap))['27-05']).toBe(600); expect(await fees(free)).toEqual({}) })
  it('finishes in any month, can be undone, and gives its name free', async () => {
    await day('2027-08-15'); expect((await admin.post(`/batches/${b}/active`, { active: false })).status).toBe(409); expect((await admin.post(`/batches/${b}/finish`, { monthFee: 'none' })).json).toMatchObject({ left: 4 })
    const s = async (i: number) => (await admin.get('/students/' + i)).json; expect((await s(a)).student.active).toBe(false); expect((await s(two)).student.active).toBe(true); expect((await s(two)).batches.filter((x: any) => !x.endOn).map((x: any) => x.code)).toEqual(['XX-1']); expect((await fees(a))['27-08']).toBeUndefined()
    await admin.post(`/batches/${b}/active`, { active: true, back: true }); expect((await s(a)).student).toMatchObject({ active: true, leftOn: null }); expect((await fees(a))['27-08']).toBe(1000); expect((await s(gone)).student.active).toBe(false)
    await admin.post(`/batches/${b}/finish`, {}); await day('2027-10-15'); expect((await fees(a))['27-08']).toBe(1000); expect((await fees(a))['27-09']).toBeUndefined()
    const fresh = await batch('FM-17'); expect(fresh).toBeGreaterThan(b); expect((await admin.post(`/batches/${b}/active`, { active: true })).status).toBe(409)
    // Back after the batch is over: a batch must be chosen.
    expect((await admin.post(`/students/${a}/active`, { active: true })).json.fields.batchId).toBeTruthy(); expect((await admin.post(`/students/${a}/active`, { active: true, batchId: fresh })).status).toBe(200); expect((await fees(a))['27-10']).toBe(1000)
  })
})

describe('the owner', () => {
  it('sees the numbers and the space; an admin does not', async () => {
    expect((await admin.get('/stats')).status).toBe(403); const r = await owner.get('/stats'); expect(r.status, r.text).toBe(200); const d = r.json
    expect(d.space.db.used).toBeGreaterThan(50_000); expect(d.space.daysLeft).toBeNull(); expect(d.months).toHaveLength(12); expect(d.people.active + d.people.gone).toBe(d.rows.students); expect(d.batches.find((b: any) => b.code === 'XX-1').students).toBe(1); expect(d.staff).toMatchObject([{ name: 'Admin One', role: 'admin' }]); expect(d.staff[0].last).toBeTruthy(); expect(r.text).not.toContain('Boss')
    await day('2028-01-15'); expect((await owner.get('/stats')).json.space.daysLeft === null).toBe(d.space.db.used >= (await owner.get('/stats')).json.space.db.used)
  })
  it("changes an admin's email, and the old login stops", async () => {
    const id = (await owner.get('/staff?role=admin')).json[0].id; expect((await admin.post(`/staff/${id}/email`, { email: 'new@x.com', key: key('t2') })).status).toBe(404); expect((await owner.post(`/staff/${id}/email`, { email: 'boss@x.com', key: key('t2') })).status).toBe(409)
    expect((await owner.post(`/staff/${id}/email`, { email: 'New@x.com', key: key('t2') })).status).toBe(200); expect((await admin.get('/batches')).status).toBe(401); expect((await w.browser().post('/login', { id: 'admin@x.com', key: key('admin') })).status).toBe(401); const b = w.browser(); expect((await b.post('/login', { id: 'new@x.com', key: key('t2') })).status).toBe(200); expect((await b.get('/me')).json).toMatchObject({ mustChange: true, role: 'admin' })
  })
})

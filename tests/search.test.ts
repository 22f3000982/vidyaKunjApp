import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { roman, soundWords, twinOf } from '../shared/names.ts'
import { verhoeffOk } from '../shared/rules.ts'
import { key, world } from './help.ts'

const aad = (n: number) => { const b = '5' + String(n).padStart(10, '0'); for (let i = 0; i < 10; i++) if (verhoeffOk(b + i)) return b + i; throw 0 }
const go = (d: string) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(d + '+05:30')) }
let w: Awaited<ReturnType<typeof world>>, boss: any, admin: any, teacher: any, batch = 0, rahul = 0, n = 0
const kid = (o: object = {}) => ({ name: 'Rahul Kumar', father: 'Ramesh Kumar', dob: '2011-05-15', mobile: '9812345601', aadhaar: '', email: '', batchId: batch, startOn: '2027-01-01', feeType: 'month', feeAmount: 800, firstMonthFee: 800, admissionFee: 0, testFee: 0, ...o })
const names = async (q: string, who = admin, more = '') => { const r = await who.get(`/students?q=${encodeURIComponent(q)}${more}`); expect(r.status, r.text).toBe(200); return r.json.rows.map((x: any) => x.name) as string[] }
beforeAll(async () => {
  go('2027-01-10T18:00:00'); w = await world(); boss = w.browser(); await boss.post('/setup', { setupKey: 'open-sesame', name: 'The Boss', email: 'boss@x.com', key: key('boss') })
  const people: any[] = []
  for (const role of ['admin', 'teacher']) { const id = (await boss.post('/staff', { role, name: role + ' one', email: role + '@x.com', key: key('t'), subjects: 'Physics', payType: 'month', payAmount: 1000 })).json.id, b = w.browser(); await b.post('/login', { id: role + '@x.com', key: key('t') }); await b.post('/password', { oldKey: key('t'), key: key(role) }); people.push([b, id]) }
  ;[[admin], [teacher]] = people
  batch = (await boss.post('/batches', { code: 'EM-16', seats: 40, className: '', subjects: [{ subject: 'Physics', teacherId: people[1][1] }] })).json.id
  const r = await admin.post('/students', kid({ aadhaar: aad(1) })); expect(r.status, r.text).toBe(201); rahul = r.json.id
  for (const [name, father, dob, mobile] of [['Aditya Singh', 'Mahesh Singh', '2010-02-03', '9812345602'], ['Divya Bharti', 'Sunil Bharti', '2010-02-04', '9812345603'], ['Khushi Kumari', 'Vikash Yadav', '2010-02-05', '9812345604']]) expect((await admin.post('/students', kid({ name, father, dob, mobile, aadhaar: aad(++n + 1) }))).status).toBe(201)
})
afterAll(() => { vi.useRealTimers(); return w.stop() })

describe('finding a student', () => {
  it('writes Hindi names the way they sound', () => { expect(roman('राहुल कुमार')).toBe('RAAHUL KUMAAR'); for (const [a, b] of [['आदित्य सिंह', 'Aditya Singh'], ['ख़ुशी', 'Khushi'], ['मो. अरशद', 'Md Arshad'], ['लक्ष्मी', 'Lakshmi'], ['चंपा', 'Champa'], ['विकास', 'Bikash'], ['यादव', 'Yadav'], ['पाण्डेय', 'Pandey']]) expect(soundWords(a), b).toEqual(soundWords(b)) })
  it('takes Hindi, a wrong spelling and a whole Aadhaar number', async () => {
    expect(await names('राहुल')).toEqual(['Rahul Kumar']); expect(await names('rahul kumr')).toEqual(['Rahul Kumar']); expect(await names('Aditiya Sing')).toEqual(['Aditya Singh']); expect((await names('विकास यादव'))[0]).toBe('Khushi Kumari')
    expect(await names(aad(1).replace(/(.{4})/g, '$1 ').trim())).toEqual(['Rahul Kumar']); expect(await names(aad(9))).toEqual([]); expect(await names('zzqq')).toEqual([])
    expect((await admin.get('/students?q=Rahul')).json.near).toBe(false); expect((await admin.get('/students?q=rahool')).json.near).toBe(true)
  })
  it('also finds students added before this, and after a change of name', async () => {
    await w.env.DB.prepare('update students set sound = null').run(); expect(await names('दिव्या')).toEqual(['Divya Bharti'])
    const s = (await admin.get('/students/' + rahul)).json.student; expect((await admin.patch('/students/' + rahul, { ...s, name: 'Rohit Kumar', roll: s.no })).status).toBe(200); expect(await names('राहुल')).toEqual([]); expect(await names('रोहित')).toEqual(['Rohit Kumar']); await admin.patch('/students/' + rahul, { ...s, roll: s.no })
  })
  it('shows a teacher neither Aadhaar nor fathers', async () => { expect(await names('राहुल', teacher)).toEqual(['Rahul Kumar']); expect(await names(aad(1), teacher)).toEqual([]); expect(await names('रमेश', teacher)).toEqual([]); expect(await names('रमेश')).toEqual(['Rahul Kumar']); expect((await teacher.get('/students?due=1')).text).not.toContain('due') })
  it('finds the same way among the dues, and tells what is owed', async () => { const r = (await admin.get('/fees/dues?q=' + encodeURIComponent('राहुल'))).json; expect(r.rows.map((x: any) => x.name)).toEqual(['Rahul Kumar']); expect(r.due).toBe(800); expect((await admin.get('/students?due=1&q=Rahul')).json.rows[0].due).toBe(800) })
})
describe('the same student twice', () => {
  it('knows a twin from a typing slip', () => { const a = { name: 'Rahul Kumar', father: 'Ramesh Kumar', dob: '2011-05-15', mobile: '9812345601' }; expect(twinOf(a, { ...a, name: 'Rahul Kr', mobile: '9' })).toBe(true); expect(twinOf(a, { ...a, name: 'Rohini Kumari', dob: '2013-01-01' })).toBe(false); expect(twinOf(a, { ...a, dob: '2012-01-01', mobile: '9' })).toBe(false) })
  it('asks first, and adds when told it is another one', async () => {
    const r = await admin.post('/students', kid({ email: 'rk@gmail.com' })); expect(r.status, r.text).toBe(409); expect(r.json.fields.twinId).toBe(String(rahul)); expect(r.json.fields.twin).toContain('Ramesh Kumar')
    expect((await admin.post('/students', kid({ name: 'Rohini Kumari', dob: '2013-01-01', email: 'sis@gmail.com' }))).status, 'a sister').toBe(201)
    expect((await admin.post('/students', kid({ aadhaar: aad(50) }))).status, 'another Aadhaar is another person').toBe(201); expect((await admin.post('/students', kid({ email: 'rk@gmail.com', sure: true }))).status).toBe(201)
  })
})
describe('the list as Excel', () => {
  it('has the chosen students, without Aadhaar', async () => { const r = await admin.get('/students/export?q=Divya'); expect(r.json.rows).toHaveLength(1); expect(r.json.rows[0]).toMatchObject({ name: 'Divya Bharti', codes: 'EM-16', due: 800, joined: '2027-01-01' }); expect(r.json.next).toBeNull(); expect(r.text).not.toMatch(/aadhaar/i); expect((await admin.get('/students/export')).json.rows).toHaveLength(7); expect((await teacher.get('/students/export')).status).toBe(403); expect((await boss.get('/log')).text).toContain('student.excel') })
})
describe('counting the cash', () => {
  const box = async (d = '', who = admin) => (await who.get('/money/cash' + (d ? '?day=' + d : ''))).json, tok = () => 'token-token-token-' + ++n
  const pay = async (amount: number, paidOn: string, method = 'cash') => { const a = (await admin.get('/fees/students/' + rahul)).json, c = a.charges.find((c: any) => c.amount - c.waived - c.paid >= amount); const r = await admin.post(`/fees/students/${rahul}/pay`, { token: tok(), paidOn, method, book: '36C', receipt: ++n, lines: [{ chargeId: c.id, amount }] }); expect(r.status, r.text).toBe(201); return r.json.id }
  const spend = async (amount: number, spentOn: string) => expect((await admin.post('/money/spends', { token: tok(), spentOn, category: 'Rent', amount, method: 'cash', note: '' })).status).toBe(201)
  const count = (day: string, counted: unknown, o: object = {}) => admin.post('/money/cash', { day, counted, ...o })
  it('adds fees, takes off expenses, and carries over what stays', async () => {
    await pay(300, '2027-01-10'); await pay(100, '2027-01-10', 'qr'); await spend(50, '2027-01-10'); expect(await box()).toMatchObject({ opening: null, in: 300, out: 50, late: 0, done: null })
    expect((await count('2027-01-10', '')).json.fields.counted).toBeTruthy(); expect((await count('2027-01-10', 100, { handed: 200 })).status).toBe(400); expect((await count('2027-01-11', 100)).status).toBe(400)
    expect((await count('2027-01-10', 440, { opening: 200, handed: 400 })).json).toEqual({ expected: 450, off: -10 }); expect((await box()).done).toMatchObject({ counted: 440, expected: 450, handed: 400 })
    expect((await count('2027-01-10', 450, { opening: 200, handed: 400, note: 'found 10' })).json.off).toBe(0); expect((await box()).old).toHaveLength(1)
  })
  it('covers days that were not counted, and entries made later for old days', async () => {
    go('2027-01-13T18:00:00'); await pay(200, '2027-01-12'); const old = await pay(20, '2027-01-09'); await spend(30, '2027-01-13'); expect(await box()).toMatchObject({ opening: 50, from: '2027-01-11', in: 200, out: 30, late: 20 })
    expect((await count('2027-01-13', 240, { opening: 9999 })).json).toEqual({ expected: 240, off: 0 }); expect((await count('2027-01-10', 1)).status, 'an older day is closed').toBe(409); expect((await box('2027-01-10')).locked).toBe(true)
    expect((await admin.post(`/fees/payments/${old}/cancel`, { reason: 'wrong one' })).status).toBe(200); go('2027-01-14T18:00:00'); expect(await box()).toMatchObject({ opening: 240, in: 0, out: 0, late: -20 })
  })
  it('hides the owner, and nobody can change a count', async () => { expect((await boss.post('/money/cash', { day: '2027-01-14', counted: 220 })).json.off).toBe(0); expect((await box()).done.by).toBe('Office'); expect((await box('', boss)).done.by).toBe('The Boss'); expect((await teacher.get('/money/cash')).status).toBe(403); await expect(w.env.DB.prepare('update cash_counts set counted = 1').run()).rejects.toThrow(); await expect(w.env.DB.prepare('delete from cash_counts').run()).rejects.toThrow() })
})

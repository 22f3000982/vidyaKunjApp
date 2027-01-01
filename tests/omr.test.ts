import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { today, verhoeffOk } from '../shared/rules.ts'
import { batchesIn } from '../shared/names.ts'
import { key, world } from './help.ts'

const aad = (n: number) => { const b = '7' + String(n).padStart(10, '0'); for (let i = 0; i < 10; i++) if (verhoeffOk(b + i)) return b + i; throw 0 }
const NAMES = ['Aarav Sinha', 'Bhavna Rani', 'Chetan Raj', 'Deepak Paswan', 'Esha Bharti', 'Farhan Alam', 'Gauri Mishra', 'Harsh Vardhan'], day = today(), start = +day.slice(5, 7) >= 4 ? day.slice(0, 4) + '-04-01' : +day.slice(0, 4) - 1 + '-04-01'
let w: Awaited<ReturnType<typeof world>>, admin: any, bio: any, em = 0, hm = 0, ids: number[] = [], rolls: number[] = [], id = 0
const add = async (i: number, batchId: number, x = {}) => (await admin.post('/students', { name: NAMES[i], father: 'papa ji', dob: '2011-05-15', mobile: '98123456' + String(i).padStart(2, '0'), aadhaar: aad(i + 1), batchId, startOn: start, feeType: 'month', feeAmount: 800, firstMonthFee: 800, admissionFee: 0, testFee: 0, ...x })).json
const send = (sheets: any[], x = {}, auth = 'Bearer test-omr-key-0123456789') => w.browser().call('POST', '/omr/result', { test: 'phone1:t1', name: 'WEEKLY BIO EX - 12', outOf: 50, sheets, ...x }, { authorization: auth, 'x-vk': '' })
const sheet = (i: number, marks: number, x = {}) => ({ key: 's' + i, roll: rolls[i], name: NAMES[i].toUpperCase(), marks, ...x })
const mark = async (i: number, t = id) => (await admin.get('/tests/' + t)).json.marks.find((m: any) => m.s === ids[i])?.m

beforeAll(async () => {
  w = await world(); const owner = w.browser(); admin = w.browser(); bio = w.browser()
  await owner.post('/setup', { setupKey: 'open-sesame', name: 'The Owner', email: 'o@x.com', key: key('own') })
  const staff = async (b: any, role: string, email: string) => { const { json } = await owner.post('/staff', { role, name: role + ' one', email, key: key('t') }); await b.post('/login', { id: email, key: key('t') }); await b.post('/password', { oldKey: key('t'), key: key('n') }); return json.id }
  await staff(admin, 'admin', 'a@x.com'); const teacher = await staff(bio, 'teacher', 'b@x.com')
  const batch = async (code: string) => (await admin.post('/batches', { code, seats: 40, subjects: [{ subject: 'Biology', teacherId: teacher }] })).json.id
  em = await batch('EM-16'); hm = await batch('HM-25')
})
afterAll(() => w.stop())

describe('roll number', () => {
  it('starts at 101 and goes on by one', async () => { for (let i = 0; i < 6; i++) { const s = await add(i, em); ids.push(s.id); rolls.push(s.no) } expect(rolls).toEqual([101, 102, 103, 104, 105, 106]) })
  it('continues an old register from the number the office writes', async () => { for (const [i, x] of [[6, { roll: '729' }], [7, {}]] as const) { const s = await add(i, hm, x); ids.push(s.id); rolls.push(s.no) } expect(rolls.slice(6)).toEqual([729, 730]); expect((await admin.get('/students/next-roll')).json.roll).toBe(731) })
  it('is never given twice', async () => {
    const r = await admin.post('/students', { name: 'new child', father: 'papa ji', dob: '2011-05-15', mobile: '9812345699', aadhaar: aad(50), batchId: em, startOn: start, feeType: 'month', feeAmount: 1, firstMonthFee: 1, admissionFee: 0, testFee: 0, roll: 729 })
    expect(r.status).toBe(409); expect(r.json.fields.roll).toContain(`${NAMES[6]}, roll no. 729`)
  })
  it('can be changed by the office and is found by search', async () => {
    const s = (await admin.get('/students/' + ids[5])).json.student, put = (roll: any) => admin.patch('/students/' + ids[5], { ...s, roll })
    expect((await put('729')).status).toBe(409); expect((await put('abc')).status).toBe(400); expect((await put('0')).status).toBe(400); expect((await put('500')).status).toBe(200); expect((await admin.get('/students?q=500')).json.rows.map((r: any) => r.id)).toEqual([ids[5]])
    expect((await put('')).status).toBe(200); expect((await admin.get('/students/' + ids[5])).json.student.no).toBe(500); rolls[5] = 500
  })
})

describe('the door', () => {
  it('opens only with the key', async () => {
    for (const a of ['', 'Bearer x', 'Bearer test-omr-key-0123456780', 'test-omr-key-0123456789']) expect((await send([sheet(0, 1)], {}, a)).status, a).toBe(403)
    expect((await admin.post('/omr/result', {})).status).toBe(403)
    const old = w.env.OMR_KEY; w.env.OMR_KEY = ''; expect((await send([sheet(0, 1)], {}, 'Bearer ')).status).toBe(403); w.env.OMR_KEY = old
    expect((await admin.get('/tests')).json.total).toBe(0)
  })
  it('says hello with the key', async () => expect((await w.browser().call('GET', '/omr/ping', undefined, { authorization: 'Bearer test-omr-key-0123456789' })).json).toEqual({ ok: true, batches: ['EM-16', 'HM-25'] }))
  it('refuses a broken result', async () => { for (const s of [[], [sheet(0, 51)], [sheet(0, 1), sheet(0, 2)], [sheet(0, 1, { roll: 1.5 })]]) expect((await send(s)).status).toBe(400) })
})

describe('results by roll number', () => {
  // So that a test and its paper do not have the same number by chance.
  beforeAll(async () => { expect((await admin.post('/tests', { name: 'Old one', heldOn: start, batchIds: [em], papers: [{ subject: 'A', outOf: 10 }, { subject: 'B', outOf: 10 }, { subject: 'C', outOf: 10 }] })).status).toBe(201) })
  it('gives each sheet to its roll number and finds the batch by itself', async () => {
    const r = await send([sheet(0, 40), sheet(1, 35.5), sheet(2, 20, { name: '' }), sheet(3, 10, { name: 'DIPAK PASWN' }), sheet(6, 30)]); expect(r.status, r.text).toBe(201)
    id = r.json.test; expect(r.json).toMatchObject({ joined: 5, left: [], published: false })
    const t = (await admin.get('/tests/' + id)).json; expect(t).toMatchObject({ codes: 'EM-16', outOf: 50, publishedAt: null, held: [] }); expect(t.papers[0]).toMatchObject({ subject: 'Biology', outOf: 50 })
    expect(await mark(1)).toBe(3550); expect(await mark(6)).toBe(3000)
    // One HM-25 child came along; the rest of HM-25 is not in the test.
    expect(t.students.map((s: any) => s.id)).not.toContain(ids[7])
  })
  it('gives doubtful sheets to nobody', async () => {
    const r = await send([sheet(0, 40), sheet(1, 35.5), sheet(2, 20), sheet(3, 10), sheet(6, 30), { key: 'x1', roll: 105, name: 'ZOYA PARVEEN', marks: 45 }, { key: 'x2', roll: null, name: 'FARHAN ALAM', marks: 25 }, { key: 'x3', roll: 999, name: 'NOBODY', marks: 5 }], {})
    expect(r.status, r.text).toBe(200); expect(r.json.test).toBe(id); expect(r.json.joined).toBe(5); expect(Object.fromEntries(r.json.left.map((l: any) => [l.key, l.why]))).toEqual({ x1: 'name', x2: 'none', x3: 'unknown' }); expect(await mark(4)).toBeUndefined()
  })
  it('lets the teacher settle them, and remembers', async () => {
    const put = (key: string, studentId: number | null) => bio.call('PUT', `/tests/${id}/sheet`, { key, studentId })
    expect((await bio.get('/tests/' + id)).json.held).toHaveLength(3); expect((await put('x2', ids[0])).status).toBe(409); expect((await put('x2', ids[7])).status).toBe(404)
    expect((await put('x2', ids[5])).status).toBe(200); expect((await put('x3', null)).status).toBe(200); expect((await put('x1', ids[4])).status).toBe(200); expect((await put('x1', ids[4])).status).toBe(404)
    expect(await mark(5)).toBe(2500); expect(await mark(4)).toBe(4500); expect((await bio.get('/tests/' + id)).json.held).toEqual([])
    const again = await send([sheet(0, 40), sheet(1, 35.5), sheet(2, 20), sheet(3, 10), sheet(6, 30), { key: 'x1', roll: 105, name: 'ZOYA PARVEEN', marks: 45 }, { key: 'x2', roll: null, name: 'FARHAN ALAM', marks: 26 }, { key: 'x3', roll: 999, name: 'NOBODY', marks: 5 }])
    expect(again.json).toMatchObject({ joined: 7, left: [] }); expect(await mark(5)).toBe(2600)
  })
  it('holds both sheets when a roll number comes twice', async () => { const r = await send([sheet(0, 40), { ...sheet(0, 12), key: 'dup' }, sheet(1, 30)], { test: 'phone1:t2' }); expect(r.json.left.map((l: any) => l.why)).toEqual(['twice', 'twice']); expect(await mark(0, r.json.test)).toBeUndefined(); expect((await admin.call('DELETE', '/tests/' + r.json.test)).status).toBe(200) })
  it('after publishing, sending again changes marks and ranks, and keeps a correction made here', async () => {
    expect((await bio.post(`/tests/${id}/publish`, { on: true })).status).toBe(200)
    const t = (await admin.get('/tests/' + id)).json; await admin.call('PUT', `/tests/${id}/marks`, { paperId: t.papers[0].id, rows: [{ id: ids[1], m: 44 }] })
    const r = await send([sheet(0, 48), sheet(1, 35.5), sheet(2, 20), sheet(6, 30)]); expect(r.json).toMatchObject({ joined: 4, published: true })
    const after = (await admin.get('/tests/' + id)).json, res = (i: number) => after.results.find((x: any) => x.s === ids[i])
    expect(res(0)).toMatchObject({ m: 4800, r: 1 }); expect(res(1)).toMatchObject({ m: 4400, r: 2 }); expect(res(3)).toMatchObject({ m: null, r: null })
  })
  it('a student who left, or a test without a date in the future, is handled', async () => {
    await admin.post(`/students/${ids[7]}/active`, { active: false })
    const r = await send([sheet(6, 30), sheet(7, 20)], { test: 'phone2:t1', name: 'HM 25 QUIZ 1.1.30' }); expect(r.json.left.map((l: any) => l.why)).toEqual(['left']); const t = (await admin.get('/tests/' + r.json.test)).json; expect(t).toMatchObject({ heldOn: day, codes: 'HM-25' })
    expect((await admin.patch('/tests/' + r.json.test, { name: 'Quiz', heldOn: day, papers: [{ id: t.papers[0].id, outOf: 50, subject: 'biology' }] })).status).toBe(200); expect((await admin.get('/tests/' + r.json.test)).json.papers[0].subject).toBe('Biology')
  })
})

describe('the batch code in the name of the test', () => {
  const L = ['HM-15', 'HM-16', 'EM-16', '10th', '09th', 'HM-1'].map(code => ({ code })), codes = (t: string) => batchesIn(t, L).map(b => b.code)
  it('is found however it is written', () => {
    for (const t of ['HM16 BIO EX 3', 'bio hm 16', 'HM-16 TEST 28.12.26', 'Hm_16']) expect(codes(t), t).toEqual(['HM-16'])
    expect(codes('CLASS 10TH TEST HM15')).toEqual(['HM-15', '10th']); expect(codes('9th math')).toEqual(['09th']); expect(codes('EM16 + HM16 PHY')).toEqual(['HM-16', 'EM-16']); expect(codes('HM165 HM16A TEST 10 HM 16.12.26 HM 15TH')).toEqual([])
  })
  it('holds a student of another batch, and publishes only when nothing is held', async () => {
    const T = { test: 'phone3:t1', name: 'CLASS 11 EM16 BIO EX 13', publish: true }, stray = { key: 'z', roll: rolls[6], name: NAMES[6], marks: 9 }
    const a = await send([sheet(0, 40), sheet(1, 30), stray], T); expect(a.json).toMatchObject({ joined: 2, published: false, batches: ['EM-16'], left: [{ key: 'z', why: 'batch' }] }); expect(await mark(6, a.json.test)).toBeUndefined()
    const b = await send([sheet(0, 40), sheet(1, 30)], T); expect(b.json).toMatchObject({ test: a.json.test, joined: 2, published: true, left: [] })
    const t = (await admin.get('/tests/' + a.json.test)).json; expect(t.publishedAt).toBeTruthy(); expect(t.results.find((r: any) => r.s === ids[0])).toMatchObject({ m: 4000, r: 1 }); expect(t.results.find((r: any) => r.s === ids[2])).toMatchObject({ m: null })
  })
  it('one sheet from the named batch is enough to know the test', async () => { const r = await send([sheet(6, 20)], { test: 'phone3:t2', name: 'HM25 QUIZ' }); expect(r.json).toMatchObject({ joined: 1, batches: ['HM-25'], published: false }) })
  it('takes the class in the name as a class when a batch is named too', async () => {
    const tenth = (await admin.post('/batches', { code: '10th', seats: 40, subjects: [] })).json.id, s = (await admin.post('/students', { name: 'Ishan Roy', father: 'papa ji', dob: '2011-05-15', mobile: '9812345688', aadhaar: aad(60), batchId: tenth, startOn: start, feeType: 'month', feeAmount: 1, firstMonthFee: 1, admissionFee: 0, testFee: 0 })).json
    const r = await send([sheet(0, 40), { key: 'ten', roll: s.no, name: 'ISHAN ROY', marks: 5 }], { test: 'phone4:t1', name: 'CLASS 10TH EM16 BIO' }); expect(r.json).toMatchObject({ joined: 1, batches: ['EM-16'], left: [{ key: 'ten', why: 'batch' }] })
    expect((await send([{ key: 'ten', roll: s.no, name: 'ISHAN ROY', marks: 5 }], { test: 'phone4:t2', name: '10TH MATH' })).json).toMatchObject({ joined: 1, batches: ['10th'] })
  })
  it('follows a corrected name, also after publishing, and keeps a name changed here', async () => {
    const T = { test: 'phone5:t1', publish: true }, a = await send([sheet(6, 30)], { ...T, name: 'HM25 PHY 5' }), id = a.json.test, get = async () => (await admin.get('/tests/' + id)).json; expect(await get()).toMatchObject({ codes: 'HM-25', name: 'HM25 PHY 5' })
    expect((await send([sheet(6, 30)], { ...T, name: 'EM16 BIO 5 ' + start.split('-').reverse().join('.') })).json).toMatchObject({ joined: 0, left: [{ why: 'batch' }], batches: ['EM-16'] })
    const t = await get(); expect(t).toMatchObject({ codes: 'EM-16', name: 'EM16 BIO 5', heldOn: start }); expect(t.papers[0].subject).toBe('Biology'); expect(t.marks.every((m: any) => m.m === null)).toBe(true); expect(t.students.map((s: any) => s.id)).not.toContain(ids[6]); expect((await admin.get('/tests')).json.rows.find((r: any) => r.id === id).held).toBe(1)
    await admin.patch('/tests/' + id, { name: 'My name', heldOn: start, papers: [{ id: t.papers[0].id, outOf: 50 }] }); await send([sheet(6, 30)], { ...T, name: 'EM16 BIO 5 ' + start.split('-').reverse().join('.') }); expect((await get()).name).toBe('My name')
  })
  it('does not let another phone wipe sheets already sent', async () => { await send([sheet(0, 40)], { test: 'phone6:t1', name: 'EM16 A' }); const r = await send([{ ...sheet(1, 30), key: 'other' }], { test: 'phone6:t1', name: 'EM16 A' }); expect(r.status).toBe(409); expect(r.json.error).toContain('one phone') })
  it('takes marks below zero', async () => { const r = await send([sheet(0, -60)], { test: 'phone7:t1', name: 'EM16 NEG' }); expect(r.status).toBe(201); expect(await mark(0, r.json.test)).toBe(-6000) })
})

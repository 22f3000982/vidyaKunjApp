import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { linkError, readQuestions, verhoeffOk } from '../shared/rules.ts'
import { key, world } from './help.ts'

const aad = (n: number) => { const b = '5' + String(n).padStart(10, '0'); for (let i = 0; i < 10; i++) if (verhoeffOk(b + i)) return b + i; throw 0 }
let w: Awaited<ReturnType<typeof world>>, owner: any, admin: any, phy: any, eng: any, em = 0, hm = 0, tenth = 0, phyId = 0, ids: number[] = [], kids: any[] = []
const at = (d: string) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(d + ':00+05:30')) }
const staffIn = async () => { const go = async (e: string) => { const b = w.browser(); await b.post('/login', { id: e + '@x.com', key: key(e) }); return b }; owner = await go('boss'); admin = await go('admin'); phy = await go('phy'); eng = await go('eng') }
const kidIn = async (i: number) => { const b = w.browser(); const r = await b.post('/login', { id: aad(i + 1), dob: '2011-05-15' }); expect(r.status).toBe(200); kids[i] = b }
const Q = (n: number) => Array.from({ length: n }, (_, i) => ({ body: `Question ${i + 1}`, options: ['a', 'b', 'c', 'd'], answer: i % 4 }))
const put = (b: any, p: string, x: unknown) => b.call('PUT', p, x), del = (b: any, p: string) => b.call('DELETE', p)

beforeAll(async () => {
  at('2027-01-05T10:00'); w = await world(); owner = w.browser()
  await owner.post('/setup', { setupKey: 'open-sesame', name: 'The Boss', email: 'boss@x.com', key: key('boss') })
  for (const [role, e] of [['admin', 'admin'], ['teacher', 'phy'], ['teacher', 'eng']]) { const { json } = await owner.post('/staff', { role, name: e + ' person', email: e + '@x.com', key: key('temp') }); if (e === 'phy') phyId = json.id; const b = w.browser(); await b.post('/login', { id: e + '@x.com', key: key('temp') }); await b.post('/password', { oldKey: key('temp'), key: key(e) }); if (e === 'eng') tenth = json.id }
  await staffIn(); const engId = tenth, batch = async (code: string, className: string, subjects: object[]) => (await admin.post('/batches', { code, seats: 40, className, subjects })).json.id
  em = await batch('EM-16', '11th, English medium', [{ subject: 'Physics', teacherId: phyId }]); hm = await batch('HM-25', '12th', [{ subject: 'English', teacherId: engId }]); tenth = await batch('10th', '10th', [{ subject: 'English', teacherId: engId }])
  for (const [i, b, x] of [[0, em, {}], [1, em, {}], [2, em, { feeType: 'year', feeAmount: 28000, parts: [{ dueOn: '2027-01-05', amount: 14000 }, { dueOn: '2027-03-05', amount: 14000 }] }], [3, hm, {}], [4, tenth, {}]] as const)
    ids[i] = (await admin.post('/students', { name: 'Child ' + 'ABCDE'[i], father: 'papa ji', dob: '2011-05-15', mobile: '981234560' + i, aadhaar: aad(i + 1), batchId: b, startOn: '2027-01-01', feeType: 'month', feeAmount: 800 + i * 100, firstMonthFee: 800, admissionFee: 0, testFee: 0, ...x })).json.id
  for (const i of [0, 1, 2, 3, 4]) await kidIn(i)
})
afterAll(() => { vi.useRealTimers(); return w.stop() })

describe('notes', () => {
  it('take only Drive and YouTube links', () => { for (const u of ['https://drive.google.com/file/d/x/view', 'https://youtu.be/abc', 'https://m.youtube.com/watch?v=1', 'https://docs.google.com/document/d/1']) expect(linkError(u), u).toBeNull(); for (const u of ['http://drive.google.com/x', 'https://drive.google.com.evil.com/x', 'javascript:alert(1)', 'https://evil.com/?drive.google.com', 'https://a@youtube.com/x', 'notes']) expect(linkError(u), u).not.toBeNull() })
  it('reach only the batches they are for, from their own teacher', async () => {
    const n = { title: 'Motion', subject: 'physics', url: 'https://youtu.be/abc', batchIds: [em] }
    expect((await phy.post('/notes', n)).status).toBe(201); expect((await eng.post('/notes', n)).status).toBe(400); expect((await kids[0].post('/notes', n)).status).toBe(403)
    const mine = (await kids[0].get('/notes')).json; expect(mine.rows).toMatchObject([{ title: 'Motion', subject: 'Physics', codes: 'EM-16', by: null, mine: false }]); expect((await kids[3].get('/notes')).json.rows).toEqual([]); expect((await eng.get('/notes')).json.rows).toEqual([])
    expect((await del(eng, '/notes/' + mine.rows[0].id)).status).toBe(404); expect((await del(kids[0], '/notes/' + mine.rows[0].id)).status).toBe(403); expect((await admin.get('/notes')).json.rows[0].mine).toBe(true); expect((await del(phy, '/notes/' + mine.rows[0].id)).status).toBe(200)
  })
})
describe('notices', () => {
  it('go to everyone or to some batches, and never name the sender to a student', async () => {
    expect((await owner.post('/notices', { title: 'Holiday', body: 'Closed on\n26 January', batchIds: [] })).status).toBe(201); expect((await admin.post('/notices', { title: 'Test', body: 'Physics test', batchIds: [em] })).status).toBe(201); expect((await phy.post('/notices', { title: 'x', body: 'y', batchIds: [] })).status).toBe(403)
    const t = async (b: any) => (await b.get('/notices')).json.rows.map((r: any) => r.title); expect(await t(kids[0])).toEqual(['Test', 'Holiday']); expect(await t(kids[3])).toEqual(['Holiday']); expect(await t(phy)).toEqual(['Test', 'Holiday']); expect(await t(eng)).toEqual(['Holiday'])
    const all = (await admin.get('/notices')).json.rows; expect(all[1]).toMatchObject({ by: 'Office', body: 'Closed on\n26 January' }); expect((await kids[0].get('/notices')).text).not.toMatch(/Boss|Admin|Office/); expect((await del(phy, '/notices/' + all[0].id)).status).toBe(403); expect((await del(admin, '/notices/' + all[0].id)).status).toBe(200)
  })
})
describe('discipline', () => {
  const x = () => ({ studentId: ids[0], happenedOn: '2027-01-04', category: 'Phone in class', body: 'Used a phone', action: 'Parents called' })
  it('is written by the office or own teacher, and seen by that student only', async () => {
    expect((await phy.post('/incidents', x())).status).toBe(201); expect((await eng.post('/incidents', x())).status).toBe(404); expect((await phy.post('/incidents', { ...x(), happenedOn: '2027-01-06' })).status).toBe(400); expect((await phy.post('/incidents', { ...x(), category: 'Rude' })).status).toBe(400)
    expect((await kids[0].get('/incidents')).json.rows).toMatchObject([{ category: 'Phone in class', by: null }]); expect((await kids[1].get('/incidents')).json.rows).toEqual([]); expect((await kids[1].get('/incidents?student=' + ids[0])).json.rows).toEqual([]); expect((await eng.get('/incidents')).json.rows).toEqual([]); expect((await admin.get('/incidents?student=' + ids[0])).json.rows[0].by).toBe('Phy Person')
  })
  it('is kept: settled or marked wrong once, never removed', async () => {
    const id = (await admin.get('/incidents')).json.rows[0].id; expect((await phy.post(`/incidents/${id}/close`, { state: 'settled', note: '' })).status).toBe(403); expect((await admin.post(`/incidents/${id}/close`, { state: 'wrong', note: '' })).status).toBe(400)
    expect((await admin.post(`/incidents/${id}/close`, { state: 'wrong', note: 'other child' })).status).toBe(200); expect((await admin.post(`/incidents/${id}/close`, { state: 'settled', note: '' })).status).toBe(409); expect((await kids[0].get('/incidents')).json.rows).toEqual([])
    for (const q of ['delete from incidents', "update incidents set body = 'x'"]) await expect(w.env.DB.prepare(q).run()).rejects.toThrow()
  })
})
describe('ID cards', () => { it('have what is printed, for a batch, a student and oneself', async () => {
  expect((await admin.get('/students/cards?batch=' + em)).json.map((c: any) => c.name)).toEqual(['Child A', 'Child B', 'Child C']); expect((await kids[3].get('/my/card')).json).toMatchObject([{ no: 104, codes: 'HM-25', className: '12th', session: '2026–27', photo: null }]); expect((await phy.get('/students/cards?batch=' + em)).status).toBe(403); expect((await kids[0].get('/students/cards?batch=' + em)).status).toBe(403)
}) })

describe('pasted questions', () => {
  it('are read in the ways people write them', () => {
    const l = readQuestions(`1. What is force?\nA) mass\nB) push or pull\nC) speed\nD) time\nAns: B\n\nQ2) बल का मात्रक?\n(a) न्यूटन (b) जूल (c) वाट (d) मीटर\nउत्तर - a\n3. Two\nline question\nA. one\nB. two*\nC. three`)
    expect(l.map(q => [q.body, q.options.length, q.answer])).toEqual([['What is force?', 4, 1], ['बल का मात्रक?', 4, 0], ['Two\nline question', 3, 1]]); expect(l[1].options).toEqual(['न्यूटन', 'जूल', 'वाट', 'मीटर'])
  })
  it('keep a decimal and a bracket inside an option', () => { const [q] = readQuestions('1) g is?\nA) 9.8 m/s (approx)\nB) 1.6\nAnswer: (A)'); expect(q).toEqual({ body: 'g is?', options: ['9.8 m/s (approx)', '1.6'], answer: 0 }) })
  it('leave the answer open when none is given', () => expect(readQuestions('1. x\nA) 1\nB) 2')[0].answer).toBe(-1))
})

describe('a test on the phone', () => {
  let id = 0, qs: any[] = []
  const T = { name: 'Online 1', subject: 'Physics', minutes: 30, plus: 4, minus: 1, opensAt: '2027-01-06T16:00', closesAt: '2027-01-06T18:00' }, state = async (i: number) => (await kids[i].get('/my/online')).json.rows.find((r: any) => r.id === id)?.state
  /** Answers by the right option, except for the ones in `wrong`; `skip` are left empty. */
  const fill = (sheet: any, wrong: string[] = [], skip: string[] = []) => Object.fromEntries(sheet.questions.filter((q: any) => !skip.includes(q.body)).map((q: any) => { const a = (+q.body.split(' ')[1] - 1) % 4; return [q.id, wrong.includes(q.body) ? (a + 1) % 4 : a] }))
  it('is made by the teacher of the subject, with right times', async () => {
    expect((await eng.post('/quiz', { ...T, batchIds: [em] })).status).toBe(400); expect((await phy.post('/quiz', { ...T, batchIds: [em], closesAt: T.opensAt })).json.fields.closesAt).toBeTruthy(); expect((await phy.post('/quiz', { ...T, batchIds: [em], minus: 0.7 })).status).toBe(400); expect((await phy.post('/quiz', { ...T, batchIds: [em], opensAt: '2037-05-01T10:00', closesAt: '2037-05-01T12:00' })).json.fields.opensAt).toContain('Check the year')
    const r = await phy.post('/quiz', { ...T, batchIds: [em] }); expect(r.status, r.text).toBe(201); id = r.json.id; expect(await state(0)).toBeUndefined()
    expect((await put(phy, `/quiz/${id}/questions`, { list: [{ body: 'x', options: ['1', '1'], answer: 0 }] })).status).toBe(400); expect((await put(phy, `/quiz/${id}/questions`, { list: [{ body: 'x', options: ['1', '2'], answer: -1 }] })).status).toBe(400); expect((await put(phy, `/quiz/${id}/questions`, { list: Q(10) })).status).toBe(200)
    const t = (await phy.get('/tests/' + id)).json; expect(t).toMatchObject({ outOf: 40, heldOn: '2027-01-06' }); qs = t.quiz.questions; expect(qs).toHaveLength(10); expect((await eng.get('/tests/' + id)).status).toBe(404)
  })
  it('cannot be opened early, by another batch, or with the answers showing', async () => {
    expect(await state(0)).toBe('soon'); expect((await kids[0].post(`/my/online/${id}/start`)).status).toBe(409); const early = await kids[0].get('/my/online/' + id); expect(early.json.questions).toBeUndefined()
    at('2027-01-06T16:05'); expect(await state(0)).toBe('open'); expect(await state(3)).toBeUndefined(); expect((await kids[3].post(`/my/online/${id}/start`)).status).toBe(404); expect((await put(kids[0], '/my/online/' + id, { answers: {} })).status).toBe(404)
    const s = await kids[0].post(`/my/online/${id}/start`); expect(s.status).toBe(200); expect(s.json.questions).toHaveLength(10); expect(s.text).not.toContain('"answer"'); expect(s.json.endsAt - s.json.now).toBe(30 * 60_000)
    const other = await kids[1].post(`/my/online/${id}/start`), order = (x: any) => x.json.questions.map((q: any) => q.id).join(); expect(order(other)).not.toBe(order(s)); expect(order(await kids[0].get('/my/online/' + id))).toBe(order(s))
  })
  it('keeps answers, marks at once, and takes nothing after the end', async () => {
    const a = (await kids[0].get('/my/online/' + id)).json; expect((await put(kids[0], '/my/online/' + id, { answers: fill(a, ['Question 1'], ['Question 2']) })).status).toBe(200); expect((await kids[0].get('/my/online/' + id)).json.answers).toEqual(fill(a, ['Question 1'], ['Question 2']))
    // 8 right, 1 wrong, 1 empty.
    const done = { answers: fill(a, ['Question 1'], ['Question 2']), done: true }; expect((await put(kids[0], '/my/online/' + id, done)).status).toBe(200); expect((await put(kids[0], '/my/online/' + id, done)).status).toBe(200); expect((await put(kids[0], '/my/online/' + id, { answers: {} })).status).toBe(409)
    const seen = await kids[0].get('/my/online/' + id); expect(seen.json).toEqual({ id, name: 'Online 1', state: 'done', out: false }); expect((await phy.get('/tests/' + id)).json.marks).toEqual([{ p: expect.any(Number), s: ids[0], m: 3100 }])
    const b = (await kids[1].get('/my/online/' + id)).json; await put(kids[1], '/my/online/' + id, { answers: { ...fill(b), 999999: 0 } }); expect((await put(kids[1], '/my/online/' + id, { answers: { x: 1 } })).status).toBe(400)
    at('2027-01-06T16:37'); expect(await state(1)).toBe('done'); expect((await put(kids[1], '/my/online/' + id, { answers: {} })).status).toBe(409); expect((await kids[1].post(`/my/online/${id}/start`)).status).toBe(409)
  })
  it('locks the questions, but a wrong key can be corrected', async () => {
    expect((await put(phy, `/quiz/${id}/questions`, { list: Q(3) })).status).toBe(409); expect((await phy.call('PATCH', '/quiz/' + id, { ...T, plus: 1 })).status).toBe(409)
    const one = qs.find(q => q.body === 'Question 1'); expect((await phy.post(`/quiz/${id}/answer`, { question: one.id, answer: 1 })).status).toBe(200); expect((await phy.get('/tests/' + id)).json.marks[0].m).toBe(3600); await phy.post(`/quiz/${id}/answer`, { question: one.id, answer: 0 }); expect((await phy.get('/tests/' + id)).json.marks[0].m).toBe(3100); expect((await phy.post(`/quiz/${id}/answer`, { question: one.id, answer: 4 })).status).toBe(404)
  })
  it('is published only after it closes; saved answers of those who did not hand in count too', async () => {
    expect((await phy.post(`/tests/${id}/publish`, { on: true })).status).toBe(409); expect((await phy.post(`/quiz/${id}/close`)).status).toBe(200); expect((await phy.post(`/tests/${id}/publish`, { on: true })).status).toBe(200)
    const t = (await admin.get('/tests/' + id)).json; expect(t.results).toEqual(expect.arrayContaining([{ s: ids[1], m: 4000, r: 1 }, { s: ids[0], m: 3100, r: 2 }, { s: ids[2], m: null, r: null }]))
    const mine = (await kids[0].get('/my/online/' + id)).json; expect(mine).toMatchObject({ state: 'done', out: true }); expect(mine.questions[0].answer).toBe(0); expect((await kids[2].get('/my/online/' + id)).json.questions).toBeUndefined(); expect((await kids[0].get('/my/results/' + id)).json).toMatchObject({ rank: 2, online: 1 })
    // A mark corrected by hand stays when the result is taken back and published again.
    await phy.call('PUT', `/tests/${id}/marks`, { paperId: t.papers[0].id, rows: [{ id: ids[0], m: 33 }] }); await phy.post(`/tests/${id}/publish`, { on: false }); await phy.post(`/tests/${id}/publish`, { on: true }); expect((await phy.get('/tests/' + id)).json.marks.find((m: any) => m.s === ids[0]).m).toBe(3300)
  })
  it('can be renamed and removed like any test', async () => {
    const r = (await phy.post('/quiz', { ...T, name: 'Try', batchIds: [em], opensAt: '2027-01-07T16:00', closesAt: '2027-01-07T17:00' })).json.id, t = (await phy.get('/tests/' + r)).json; await put(phy, `/quiz/${r}/questions`, { list: Q(2) })
    expect((await phy.patch('/tests/' + r, { name: 'Try 2', heldOn: '2027-01-01', papers: [{ id: t.papers[0].id, outOf: 9 }] })).status).toBe(200); expect((await phy.get('/tests/' + r)).json).toMatchObject({ name: 'Try 2', heldOn: '2027-01-07', outOf: 8 }); expect((await del(phy, '/tests/' + r)).status).toBe(200)
  })
})

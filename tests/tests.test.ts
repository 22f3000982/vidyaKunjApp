import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { key, world } from './help.ts'
import { markError, readMark, today, verhoeffOk } from '../shared/rules.ts'

const aad = (n: number) => { const b = '8' + String(n).padStart(10, '0'); for (let i = 0; i < 10; i++) if (verhoeffOk(b + i)) return b + i; throw 0 }
let w: Awaited<ReturnType<typeof world>>, owner: any, admin: any, phy: any, che: any, em = 0, hm = 0, ids: number[] = [], pid = 0, cid = 0
const day = today(), start = +day.slice(5, 7) >= 4 ? day.slice(0, 4) + '-04-01' : +day.slice(0, 4) - 1 + '-04-01'
const add = async (i: number, batchId: number, x = {}) => (await admin.post('/students', { name: 'child ' + 'abcdefghijklmnop'[i], father: 'papa ji', dob: '2011-05-15', mobile: '98123456' + String(i).padStart(2, '0'), aadhaar: aad(i + 1), batchId, startOn: start, feeType: 'month', feeAmount: 800, firstMonthFee: 800, admissionFee: 0, testFee: 0, ...x })).json.id as number
const make = (who: any, x = {}) => who.post('/tests', { name: 'Weekly 1', heldOn: day, batchIds: [em], papers: [{ subject: 'Physics', outOf: 100 }], ...x })
const fill = (who: any, t: number, paperId: number, m: [number, number | null | 'clear'][]) => who.call('PUT', `/tests/${t}/marks`, { paperId, rows: m.map(([id, m]) => ({ id, m })) })
const see = async (who: any, t: number) => (await who.get('/tests/' + t)).json
const student = async (i: number) => { const b = w.browser(); await b.post('/login', { id: aad(i + 1), dob: '2011-05-15' }); return b }

beforeAll(async () => {
  w = await world(); owner = w.browser(); await owner.post('/setup', { setupKey: 'open-sesame', name: 'The Boss', email: 'boss@owner.com', key: key('owner') })
  const person = async (role: string, n: string) => { const { json } = await owner.post('/staff', { role, name: n + ' one', email: n + '@x.com', key: key('temp') }), b = w.browser(); await b.post('/login', { id: n + '@x.com', key: key('temp') }); await b.post('/password', { oldKey: key('temp'), key: key(n) }); return [b, json.id] as const }
  ;[admin] = await person('admin', 'admin'); [phy, pid] = await person('teacher', 'phy'); [che, cid] = await person('teacher', 'che')
  em = (await admin.post('/batches', { code: 'EM-16', seats: 40, subjects: [{ subject: 'Physics', teacherId: pid }, { subject: 'Chemistry', teacherId: cid }] })).json.id
  hm = (await admin.post('/batches', { code: 'HM-25', seats: 40, subjects: [{ subject: 'Physics', teacherId: pid }] })).json.id
  for (let i = 0; i < 5; i++) ids.push(await add(i, i < 4 ? em : hm))
})
afterAll(() => w.stop())

describe('reading a mark', () => {
  it('knows numbers, absent, empty and mistakes', () => { expect([readMark('45.5'), readMark(' ab '), readMark(''), readMark('-2')]).toEqual([45.5, null, undefined, -2]); for (const [v, ok] of [['100', true], ['101', false], ['4x', false], ['1.234', false], ['A', true], ['', true], ['-101', false]] as const) expect(markError(v, 100) === null).toBe(ok) })
})

describe('marks and ranks', () => {
  let t = 0, a = 0, b = 0
  it('makes a test and lists the students of its batches', async () => {
    const r = await make(admin, { batchIds: [em, hm], papers: [{ subject: 'physics', outOf: 100 }, { subject: 'Chemistry', outOf: 50 }] }); expect(r.status).toBe(201); t = r.json.id
    const x = await see(admin, t); expect(x).toMatchObject({ outOf: 150, publishedAt: null }); expect(x.codes.split(' + ').sort()).toEqual(['EM-16', 'HM-25']); expect(x.students).toHaveLength(5); [a, b] = x.papers.map((p: any) => p.id)
  })
  it('explains what is wrong with a new test', async () => {
    expect((await make(admin, { name: '', batchIds: [], papers: [{ subject: 'X', outOf: 0 }] })).json.fields).toMatchObject({ name: expect.any(String), batchIds: expect.any(String), 'papers.0.outOf': expect.any(String) }); expect((await make(admin, { heldOn: '2099-01-01' })).status).toBe(400); expect((await make(admin, { heldOn: '2019-01-01' })).json.fields.heldOn).toBeTruthy(); expect((await make(admin, { papers: [{ subject: 'Physics', outOf: 10 }, { subject: 'physics', outOf: 10 }] })).status).toBe(400)
  })
  it('a teacher fills only own subject', async () => {
    expect((await fill(phy, t, a, [[ids[0], 80.5], [ids[1], 60], [ids[2], 90], [ids[4], 60]])).status).toBe(200); expect((await fill(phy, t, b, [[ids[0], 10]])).status).toBe(403); expect((await fill(che, t, b, [[ids[0], 29.5], [ids[1], 50], [ids[2], null]])).status).toBe(200)
    expect((await see(phy, t)).papers.map((p: any) => p.edit)).toEqual([true, false]); expect((await phy.post(`/tests/${t}/publish`, { on: true })).status).toBe(403)
  })
  it('refuses marks above the full marks, wrong students and wrong papers', async () => { expect((await fill(admin, t, b, [[ids[0], 51]])).status).toBe(400); expect((await fill(admin, t, a, [[999, 5]])).status).toBe(404); expect((await fill(admin, t, 999, [[ids[0], 5]])).status).toBe(404); expect((await fill(admin, t, a, [[ids[0], 1.234]])).status).toBe(400) })
  it('students see nothing until it is published', async () => { const s = await student(0); expect((await s.get('/my/results')).json.tests).toEqual([]); expect((await s.get('/my/results/' + t)).status).toBe(404) })
  it('publishes with fair ranks: equal marks share a rank, empty boxes are absent', async () => {
    expect((await admin.post(`/tests/${t}/publish`, { on: true })).status).toBe(200); const x = await see(admin, t)
    // 110, 110, 90, absent, 60
    expect(ids.map(i => { const r = x.results.find((r: any) => r.s === i); return [r.m, r.r] })).toEqual([[11000, 1], [11000, 1], [9000, 3], [null, null], [6000, 4]]); expect(x).toMatchObject({ takers: 4, average: 9250, highest: 11000 })
  })
  it('a student sees own marks, rank and the top names, not other marks lists or phones', async () => {
    const s = await student(2), r = (await s.get('/my/results/' + t)).json; expect(r).toMatchObject({ marks: 9000, rank: 3, takers: 4 }); expect(r.papers.map((p: any) => p.marks)).toEqual([9000, null]); expect(r.top.map((x: any) => [x.name, x.rank, x.me])).toEqual([['Child A', 1, false], ['Child B', 1, false], ['Child C', 3, true], ['Child E', 4, false]])
    const all = await s.get('/my/results'); expect(all.json.students).toHaveLength(1); expect(all.json.results).toEqual([{ s: ids[2], t, m: 9000, r: 3 }]); expect(all.json.marks.every((m: any) => m.s === ids[2])).toBe(true); expect((await s.get('/tests')).status).toBe(403); expect((await s.get('/tests/' + t)).status).toBe(403); expect((await s.get('/tests/report?batch=' + em)).status).toBe(403)
  })
  it('works ranks out again when a mark is corrected, and writes the change in the log', async () => {
    expect((await fill(admin, t, a, [[ids[4], 'clear']])).status).toBe(400); await fill(admin, t, a, [[ids[4], 100], [ids[3], 5]]); const x = await see(admin, t); expect(x.results.find((r: any) => r.s === ids[4])).toMatchObject({ m: 10000, r: 3 }); expect(x.takers).toBe(5)
    const l = (await owner.get('/log')).json.find((x: any) => x.action === 'marks.change'); expect(l.detail).toContain(`${100 + ids[4]}: 60 → 100`); expect(l.detail).toContain(`${100 + ids[3]}: A → 5`)
  })
  it('changes full marks only as far as the marks allow', async () => { const e = (o: number) => admin.patch('/tests/' + t, { name: 'Weekly One', heldOn: day, papers: [{ id: a, outOf: o }, { id: b, outOf: 50 }] }); expect((await e(80)).json.fields['papers.0.outOf']).toContain('100'); expect((await e(120)).status).toBe(200); expect((await see(admin, t)).outOf).toBe(170); expect((await phy.patch('/tests/' + t, { name: 'XX', heldOn: day, papers: [{ id: a, outOf: 100 }, { id: b, outOf: 50 }] })).status).toBe(403) })
  it('a student who left still sees old results; one who changed batch keeps them', async () => {
    const s = await student(0); await admin.post(`/students/${ids[0]}/active`, { active: false }); expect((await s.get('/my/results')).json.results).toHaveLength(1); await admin.post(`/students/${ids[1]}/batch`, { batchId: hm, mode: 'move' }); expect((await (await student(1)).get('/my/results')).json.results).toHaveLength(1)
    const r = (await admin.get('/tests/report?batch=' + hm)).json; expect(r.students.map((x: any) => x.name)).toEqual(['Child B', 'Child E']); expect(r.tests).toHaveLength(1); expect(r.papers).toHaveLength(2); expect((await admin.get(`/tests/report?batch=${hm}&to=2020-01-01`)).json.tests).toEqual([])
  })
  it('takes a result back, and removes only a draft', async () => {
    expect((await admin.call('DELETE', '/tests/' + t)).status).toBe(409); await admin.post(`/tests/${t}/publish`, { on: false }); expect((await (await student(2)).get('/my/results')).json.tests).toEqual([]); expect((await admin.call('DELETE', '/tests/' + t)).status).toBe(200); expect((await admin.get('/tests/' + t)).status).toBe(404); expect((await w.env.DB.prepare('select (select count(*) from marks) + (select count(*) from papers) + (select count(*) from results) n').first())).toEqual({ n: 0 })
  })
})

describe('a teacher’s own test', () => {
  it('can be made, filled and published by that teacher only', async () => {
    const r = await make(phy); expect(r.status).toBe(201); const t = r.json.id; expect((await make(phy, { papers: [{ subject: 'Chemistry', outOf: 10 }] })).status).toBe(400); expect((await make(che, { batchIds: [hm] })).json.fields.batchIds).toBeTruthy()
    const p = (await see(phy, t)).papers[0].id; expect((await phy.post(`/tests/${t}/publish`, { on: true })).status).toBe(400); await fill(phy, t, p, [[ids[2], -3]]); expect((await phy.post(`/tests/${t}/publish`, { on: true })).status).toBe(200)
    expect((await che.post(`/tests/${t}/publish`, { on: false })).status).toBe(403); expect((await phy.get('/tests')).json.total).toBe(1); expect((await see(phy, t)).results.find((x: any) => x.s === ids[2])).toMatchObject({ m: -300, r: 1 })
    const rep = await phy.get('/tests/report?student=' + ids[2]); expect(rep.text).not.toContain('Papa'); expect((await che.get('/tests/report?student=' + ids[4])).status).toBe(404); expect((await che.get('/tests/report?batch=' + hm)).status).toBe(404)
    const only = (await make(admin, { batchIds: [hm] })).json.id; expect((await che.get('/tests/' + only)).status).toBe(404); expect((await che.get('/tests')).json.rows.map((x: any) => x.id)).toEqual([t])
  })
  it('saves a big batch in one go', async () => {
    const t = (await make(admin)).json.id, x = await see(admin, t), r = await Promise.all([1, 2].map(n => fill(admin, t, x.papers[0].id, x.students.map((s: any) => [s.id, n])))); expect(r.map(y => y.status)).toEqual([200, 200]); expect((await see(admin, t)).marks).toHaveLength(x.students.length)
  })
})

describe('an OMR file', () => {
  it('lists the students of a batch with known spellings, and finds a test that is already there', async () => {
    const get = async (who: any, b = em) => who.get(`/tests/roster?batches=${b}&on=${day}&subject=physics`), r = (await get(admin)).json; expect(r.people.length).toBeGreaterThan(1); expect(r.people[0].father).toBe('Papa Ji'); expect(r.same).not.toBeNull()
    const t = (await make(admin, { name: 'From OMR' })).json.id, p = (await see(admin, t)).papers[0].id, [a, b] = r.people; const put = (names: object[]) => admin.call('PUT', `/tests/${t}/marks`, { paperId: p, rows: [{ id: a.id, m: 71 }], names })
    expect((await put([{ id: a.id, name: 'Chyld A.' }])).status).toBe(200); const also = async () => Object.fromEntries((await get(admin)).json.people.map((x: any) => [x.id, x.also])); expect((await also())[a.id]).toEqual(['CHYLD A']); await put([{ id: b.id, name: 'chyld a' }]); expect(await also()).toMatchObject({ [a.id]: [], [b.id]: ['CHYLD A'] }); expect((await put([{ id: ids[4], name: 'x' }])).status).toBe(404)
    expect((await get(phy)).text).not.toContain('Papa'); expect((await get(che, hm)).status).toBe(404); expect((await (await student(2)).get('/tests/roster?batches=' + em + '&on=' + day)).status).toBe(403); expect((await admin.get('/tests/roster?batches=&on=')).status).toBe(404); await admin.call('DELETE', '/tests/' + t)
  })
})
describe('a test still to come', () => {
  it('shows its date to its own students, and takes no marks yet', async () => {
    const at = new Date(Date.now() + 5.5 * 3600_000 + 86400_000).toISOString().slice(0, 10), r = await make(admin, { name: 'Next one', heldOn: at }); expect(r.status).toBe(201); const x = await see(admin, r.json.id)
    expect((await fill(admin, r.json.id, x.papers[0].id, [[x.students[0].id, 5]])).status).toBe(400); expect((await admin.post(`/tests/${r.json.id}/publish`, { on: true })).status).toBe(400)
    const names = async (b: any, p: string) => (await b.get(p)).json.map((y: any) => y.name); expect(await names(await student(2), '/my/coming')).toContain('Next one'); expect(await names(await student(4), '/my/coming')).not.toContain('Next one'); expect(await names(phy, '/tests/coming')).toContain('Next one')
    const drafts = (await admin.get('/home')).json.drafts; await admin.call('DELETE', '/tests/' + r.json.id); expect((await admin.get('/home')).json.drafts).toBe(drafts)
  })
})
describe('the home page', () => {
  it('shows what happened without a trace of the owner or of admin accounts', async () => {
    await owner.post('/students/' + ids[3] + '/active', { active: false }); const h = await admin.get('/home'), f = h.json.feed; expect(f[0]).toMatchObject({ action: 'student.leave', by: 'Office', who: 'Child D', entityId: ids[3] }); expect(h.text).not.toMatch(/Boss|owner|admin\.add|password/)
    expect((await owner.get('/home')).json.feed[0].by).toBe('The Boss'); expect((await admin.get('/students?show=all')).json.total).toBe(5); expect((await admin.get('/students?show=left')).json.rows.every((s: any) => !s.active)).toBe(true); expect(h.json.missing.photo).toBe(h.json.students); expect(h.json.scores.length).toBeGreaterThan(0)
  })
  it('counts a new student by the day of admission', async () => { const n = (await admin.get('/home')).json.fresh; await add(8, em); await add(9, em, { startOn: day }); expect((await admin.get('/home')).json.fresh).toBe(n + 1 + (Date.parse(day) - Date.parse(start) < 30 * 86400_000 ? 1 : 0)) })
})

describe('timetable', () => {
  const les = (x = {}) => ({ batchId: em, days: [1, 3], startsAt: '16:00', endsAt: '17:00', subject: 'physics', room: '1', ...x })
  it('adds a class on several days and shows it to the right people', async () => {
    expect((await admin.post('/timetable', les())).status).toBe(201); const l = (await admin.get('/timetable')).json; expect(l.map((x: any) => [x.day, x.subject, x.teacher, x.code])).toEqual([[1, 'Physics', 'Phy One', 'EM-16'], [3, 'Physics', 'Phy One', 'EM-16']])
    expect((await phy.get('/timetable')).json).toHaveLength(2); expect((await che.get('/timetable')).json).toEqual([]); expect((await (await student(2)).get('/timetable')).json).toHaveLength(2); expect((await (await student(4)).get('/timetable')).json).toEqual([]); expect((await phy.post('/timetable', les())).status).toBe(403)
  })
  it('stops two classes from coming together, and says which', async () => {
    const f = async (x: object) => (await admin.post('/timetable', les(x))).json.fields
    expect((await f({ subject: 'Chemistry', startsAt: '16:30', endsAt: '17:30' })).startsAt).toContain('EM-16 already has Physics on Monday'); expect((await f({ batchId: hm, days: [3], room: '2' })).subject).toContain('Phy One is with EM-16'); expect((await f({ batchId: hm, subject: 'Doubts' })).room).toContain('Room 1'); expect((await f({ endsAt: '15:00' })).endsAt).toBeTruthy()
    expect((await admin.post('/timetable', les({ batchId: hm, startsAt: '17:00', endsAt: '18:00' }))).status).toBe(201)
  })
  it('changes and removes one class', async () => {
    const [x, ...r] = (await admin.get('/timetable')).json; expect((await admin.call('PUT', '/timetable/' + x.id, les({ days: [1], endsAt: '16:45' }))).status).toBe(200); expect((await admin.call('PUT', '/timetable/' + x.id, les({ days: [1], endsAt: '17:30' }))).status).toBe(409); expect((await admin.call('DELETE', '/timetable/' + x.id)).status).toBe(200); expect((await admin.get('/timetable')).json).toHaveLength(r.length)
  })
  it('follows the teacher of the batch', async () => { await admin.patch('/batches/' + em, { code: 'EM-16', seats: 40, subjects: [{ subject: 'Physics', teacherId: cid }] }); expect((await che.get('/timetable')).json).toHaveLength(1) })
})

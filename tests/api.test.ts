import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { jpg, key, pdf, world } from './help.ts'
import { verhoeffOk } from '../shared/rules.ts'

const aad = (n: number) => { const b = '9' + String(n).padStart(10, '0'); for (let i = 0; i < 10; i++) if (verhoeffOk(b + i)) return b + i; throw 0 }
let w: Awaited<ReturnType<typeof world>>, owner: any, admin: any, t1: any, t2: any, b1 = 0, b2 = 0, s1 = 0, s2 = 0
const student = (n: number, x = {}) => ({ name: 'rahul kumar', father: 'rajesh kumar', dob: '2011-05-15', mobile: '98123456' + String(n).padStart(2, '0'), aadhaar: aad(n), email: '', batchId: b1, startOn: '2026-12-01', feeType: 'month', feeAmount: 1000, firstMonthFee: 500, admissionFee: 0, testFee: 300, ...x })
const login = async (id: string, secret: object, ip?: string) => { const b = w.browser(ip), r = await b.post('/login', { id, ...secret }); return Object.assign(b, { r }) }

beforeAll(async () => {
  w = await world(); owner = w.browser()
  expect((await owner.post('/setup', { setupKey: 'wrong', name: 'Owner', email: 'boss@owner.com', key: key('owner') })).status).toBe(403)
  expect((await owner.post('/setup', { setupKey: 'open-sesame', name: 'Owner', email: 'Boss@owner.com', key: key('owner') })).json).toEqual({ role: 'owner' })
  await owner.post('/staff', { role: 'admin', name: 'Admin One', email: 'a@x.com', key: key('temp') })
  admin = await login('a@x.com', { key: key('temp') }); await admin.post('/password', { oldKey: key('temp'), key: key('admin') })
  const id = []; for (const n of ['One', 'Two']) id.push((await admin.post('/staff', { role: 'teacher', name: 'Teacher ' + n, email: `t${n}@x.com`, key: key('temp'), payAmount: 9000 })).json.id)
  b1 = (await admin.post('/batches', { code: 'EM-16', className: '11th', seats: 40, subjects: [{ subject: 'physics', teacherId: id[0] }] })).json.id
  b2 = (await admin.post('/batches', { code: 'HM-25', seats: 40, subjects: [{ subject: 'Maths', teacherId: id[1] }] })).json.id
  for (const [i, n] of ['One', 'Two'].entries()) { const t = await login(`t${n}@x.com`, { key: key('temp') }); await t.post('/password', { oldKey: key('temp'), key: key('t' + i) }); if (i) t2 = t; else t1 = t }
  s1 = (await admin.post('/students', student(1))).json.id; s2 = (await admin.post('/students', student(2, { name: 'anjali', email: 'Anjali@gmail.com', batchId: b2 }))).json.id
})
afterAll(() => w.stop())

describe('login', () => {
  it('one page sends each person to their own place', async () => {
    expect((await login('boss@owner.com', { key: key('owner') })).r.json.role).toBe('owner'); expect((await login('A@X.com ', { key: key('admin') })).r.json.role).toBe('admin')
    expect((await login(aad(1).replace(/(....)/g, '$1 '), { dob: '2011-05-15' })).r.json.role).toBe('student'); expect((await login('anjali@gmail.com', { dob: '2011-05-15' })).r.json.role).toBe('student')
  })
  it('gives the same answer for a wrong password and an unknown person', async () => {
    const a = (await login('boss@owner.com', { key: key('no') }, '2.2.2.2')).r, b = (await login('nobody@x.com', { key: key('no') }, '2.2.2.2')).r
    expect([a.status, a.json]).toEqual([b.status, b.json]); expect(a.status).toBe(401)
  })
  it('locks after 5 wrong tries, even when tries arrive together or the right one follows', async () => {
    const r = await Promise.all(Array.from({ length: 12 }, () => login(aad(2), { dob: '2010-01-01' }, '3.3.3.3')))
    expect(r.filter(x => x.r.status === 401).length).toBe(5); expect((await login(aad(2), { dob: '2011-05-15' }, '4.4.4.4')).r.status).toBe(429); expect((await login(aad(1), { dob: '2011-05-15' }, '4.4.4.4')).r.status).toBe(200)
  })
  it('setup works only once', async () => expect((await w.browser().post('/setup', { setupKey: 'open-sesame', name: 'Two', email: 'z@x.com', key: key('z') })).status).toBe(403))
  it('a temporary password opens nothing', async () => {
    await owner.post('/staff', { role: 'admin', name: 'New', email: 'n@x.com', key: key('temp') }); const n = await login('n@x.com', { key: key('temp') })
    expect((await n.get('/me')).json.mustChange).toBe(true); expect((await n.get('/students')).status).toBe(403)
  })
  it('refuses a change sent by another site', async () => { expect((await admin.call('POST', '/logout', {}, { 'x-vk': '' })).status).toBe(403); expect((await admin.call('POST', '/logout', {}, { origin: 'https://evil.test' })).status).toBe(403) })
  it('logout ends the login', async () => { const s = await login(aad(1), { dob: '2011-05-15' }); expect((await s.get('/my')).status).toBe(200); await s.post('/logout'); expect((await s.get('/my')).status).toBe(401) })
})

describe('who can open what', () => {
  it('blocks every private address for a visitor', async () => { for (const p of ['/me', '/students', `/students/${s1}`, '/my', '/batches', '/staff', '/home', '/log', '/files/1']) expect((await w.browser().get(p)).status, p).toBe(401) })
  it('student sees only their own record', async () => {
    const s = await login(aad(1), { dob: '2011-05-15' }); for (const p of ['/students', `/students/${s1}`, `/students/${s2}`, '/batches', '/staff', '/home', '/log']) expect((await s.get(p)).status, p).toBe(403)
    const m = (await s.get('/my')).json; expect(m.student.name).toBe('Rahul Kumar'); expect(m.student.aadhaar).toBe('XXXX XXXX ' + aad(1).slice(8)); expect((await s.get('/my')).text).not.toContain(aad(1))
  })
  it('teacher sees only own batches, with no fee, Aadhaar or father', async () => {
    const l = (await t1.get('/students')).json; expect(l.rows.map((r: any) => r.id)).toEqual([s1]); expect((await t1.get(`/students/${s2}`)).status).toBe(404)
    expect((await t1.get('/batches')).json.map((b: any) => b.code)).toEqual(['EM-16'])
    const one = await t1.get(`/students/${s1}`); expect(one.status).toBe(200); expect(one.text).not.toMatch(/aadhaar|father|amount|dob/i)
    for (const [m, p] of [['POST', '/students'], ['PATCH', `/students/${s1}`], ['POST', '/batches'], ['GET', '/staff'], ['GET', '/log'], ['GET', '/home']]) expect((await t1.call(m, p, m === 'GET' ? undefined : {})).status, p).toBe(403)
    expect((await t1.get('/students?q=rajesh')).json.total).toBe(0)
  })
  it('admin never learns about the owner', async () => {
    expect((await admin.get('/log')).status).toBe(403); expect((await admin.get('/staff?role=admin')).status).toBe(403); expect((await admin.get('/staff')).text).not.toContain('boss@owner.com')
    expect((await admin.post('/staff', { role: 'admin', name: 'Bad Guy', email: 'b@x.com', key: key('x') })).status).toBe(403)
    for (const p of ['/staff/1/password', '/staff/1/active']) expect((await admin.post(p, { key: key('x'), active: false })).status).toBe(404)
    expect((await owner.get('/staff?role=admin')).json.length).toBeGreaterThan(0)
  })
  it('a closed account is out at once', async () => { const id = (await admin.get('/staff')).json.find((t: any) => t.name === 'Teacher Two').id; await admin.post(`/staff/${id}/active`, { active: false }); expect((await t2.get('/students')).status).toBe(401) })
})

describe('students', () => {
  it('Aadhaar is not readable in the database', async () => { const r = JSON.stringify((await w.env.DB.prepare('select * from students').all()).results); expect(r).not.toContain(aad(1)); expect((await admin.get(`/students/${s1}`)).json.student.aadhaar).toBe(aad(1)) })
  it('marks each wrong box', async () => {
    const r = await admin.post('/students', student(5, { name: 'R2', mobile: '123', aadhaar: '999', email: 'x@yahoo.com', dob: '', feeAmount: '', batchId: '' })); expect(r.status).toBe(400)
    expect(Object.keys(r.json.fields).sort()).toEqual(['aadhaar', 'batchId', 'dob', 'email', 'feeAmount', 'mobile', 'name'])
  })
  it('needs an Aadhaar or an email', async () => { expect((await admin.post('/students', student(5, { aadhaar: '' }))).json.fields.aadhaar).toMatch(/one to log in/); expect((await admin.post('/students', student(5, { aadhaar: '', email: 'five@gmail.com', dob: '2012-01-05' }))).status).toBe(201) })
  it('names the student who already has the Aadhaar', async () => { const r = await admin.post('/students', student(1)); expect(r.status).toBe(409); expect(r.json.fields.aadhaar).toContain(`Rahul Kumar, roll no. ${100 + s1}`) })
  it('two clicks at once make one student', async () => { const r = await Promise.all([1, 2, 3].map(() => admin.post('/students', student(7)))); expect(r.map(x => x.status).sort()).toEqual([201, 409, 409]); expect((await w.env.DB.prepare("select count(*) n from enrolments where student_id not in (select id from students)").first())).toEqual({ n: 0 }) })
  it('finds by name, number and mobile', async () => { for (const q of ['RAHUL', String(100 + s1), '9812345601', 'rajesh']) expect((await admin.get('/students?q=' + q)).json.rows.map((r: any) => r.id), q).toContain(s1); expect((await admin.get('/students?q=%25')).status).toBe(200) })
  it('moves batch and keeps the history', async () => {
    await admin.post(`/students/${s1}/batch`, { batchId: b2, mode: 'add' }); expect((await admin.post(`/students/${s1}/batch`, { batchId: b2, mode: 'add' })).status).toBe(409)
    await admin.post(`/students/${s1}/batch`, { batchId: b1, mode: 'move' }).catch(() => 0)
    const h = (await admin.get(`/students/${s1}`)).json.batches; expect(h.filter((x: any) => !x.endOn).map((x: any) => x.code).sort()).toEqual(['EM-16', 'HM-25'])
  })
  it('student fills own profile but nothing else', async () => {
    const s = await login(aad(1), { dob: '2011-05-15' }); const r = await s.patch('/my', { mother: 'sunita devi', mobile: '9812345601', address: 'Ward 4', school: 'High School', email: 'rahul@gmail.com', name: 'Hacker', dob: '2000-01-01', active: false }); expect(r.status).toBe(200)
    const m = (await s.get('/my')).json.student; expect([m.name, m.dob, m.mother]).toEqual(['Rahul Kumar', '2011-05-15', 'Sunita Devi']); expect(m.missing).toEqual(['photo'])
    expect((await s.patch('/my', { mobile: '9812345601', email: 'anjali@gmail.com' })).json.fields.email).toMatch(/someone else/)
  })
  it('a student changes own mobile, never the parent’s', async () => { const id = (await admin.post('/students', student(12))).json.id, s = await login(aad(12), { dob: '2011-05-15' }); expect((await s.patch('/my', { mobile: '9999999999', mobile2: '9888888888' })).status).toBe(200); const x = (await admin.get('/students/' + id)).json.student; expect([x.mobile, x.mobile2]).toEqual(['9812345612', '9888888888']); await admin.post(`/students/${id}/active`, { active: false }) })
  it('one who left can look but not change', async () => { const id = (await admin.post('/students', student(9))).json.id; await admin.post(`/students/${id}/active`, { active: false }); const s = await login(aad(9), { dob: '2011-05-15' }); expect((await s.get('/my')).status).toBe(200); expect((await s.patch('/my', { mobile: '9812345609' })).status).toBe(403) })
})

describe('photo and papers', () => {
  it('keeps to the size and type rules', async () => {
    const p = `/students/${s1}/files/`; expect((await admin.put(p + 'photo', jpg(50_001))).status).toBe(413); expect((await admin.put(p + 'photo', pdf())).status).toBe(400); expect((await admin.put(p + 'aadhaar', pdf(300_001))).status).toBe(413)
    expect((await admin.put(p + 'aadhaar', new TextEncoder().encode('<script>'))).status).toBe(400); expect((await admin.put(p + 'aadhaar', pdf(299_000))).status).toBe(200); expect((await admin.put(p + 'x', jpg())).status).toBe(404)
  })
  it('only the right people open a file', async () => {
    const ph = (await admin.put(`/students/${s1}/files/photo`, jpg())).json.id, aa = (await admin.put(`/students/${s1}/files/aadhaar`, jpg())).json.id, other = (await admin.put(`/students/${s2}/files/photo`, jpg())).json.id, s = await login(aad(1), { dob: '2011-05-15' })
    expect([(await s.get('/files/' + ph)).status, (await s.get('/files/' + aa)).status, (await s.get('/files/' + other)).status]).toEqual([200, 404, 404]); expect([(await t1.get('/files/' + ph)).status, (await t1.get('/files/' + aa)).status, (await t1.get('/files/' + other)).status]).toEqual([200, 404, 404]); expect((await admin.get('/files/' + aa)).status).toBe(200)
  })
  it('a new photo removes the old one', async () => { const a = (await admin.put(`/students/${s2}/files/photo`, jpg())).json.id; await admin.put(`/students/${s2}/files/photo`, jpg(3000)); expect((await admin.get('/files/' + a)).status).toBe(404); expect((await w.env.FILES!.list({ prefix: `photo/${s2}-` })).objects.length).toBe(1) })
})

describe('batches and log', () => {
  it('batch rules', async () => { expect((await admin.post('/batches', { code: 'em-16', seats: 10, subjects: [] })).json.fields.code).toMatch(/already/); expect((await admin.post(`/batches/${b1}/active`, { active: false })).status).toBe(409); expect((await admin.get('/batches')).json.find((b: any) => b.id === b2).students).toBeGreaterThan(0) })
  it('the log names who did it and cannot be changed', async () => {
    const l = (await owner.get('/log')).json; expect(l.some((x: any) => x.action === 'student.add' && x.actor.includes('Admin One'))).toBe(true); expect(JSON.stringify(l)).not.toContain(aad(1))
    for (const q of ["update audit set actor='x'", 'delete from audit']) await expect(w.env.DB.prepare(q).run()).rejects.toThrow()
  })
  it('home counts', async () => { const h = (await admin.get('/home')).json; expect(h.batches).toBe(2); expect(h.incomplete).toBeGreaterThan(0); expect(h.incomplete).toBe((await admin.get('/students?show=incomplete')).json.total) })
})

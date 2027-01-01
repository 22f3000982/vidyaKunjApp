import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { verhoeffOk } from '../shared/rules.ts'
import { nightly } from '../worker/backup.ts'
import { jpg, key, pdf, world } from './help.ts'

const aad = (n: number) => { const b = '5' + String(n).padStart(10, '0'); for (let i = 0; i < 10; i++) if (verhoeffOk(b + i)) return b + i; throw 0 }
const go = (d: string | number) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(typeof d === 'number' ? d : new Date(d + '+05:30')) }, later = (s: number) => go(Date.now() + s * 1000)
let w: Awaited<ReturnType<typeof world>>, boss: any, admin: any, kid = 0
const login = async (e: string, k = key(e)) => { const b = w.browser(); return { b, r: await b.post('/login', { id: e + '@x.com', key: k }) } }
beforeAll(async () => {
  go('2027-01-04T10:00:00'); w = await world(); boss = w.browser(); await boss.post('/setup', { setupKey: 'open-sesame', name: 'The Boss', email: 'boss@x.com', key: key('boss') })
  await boss.post('/staff', { role: 'admin', name: 'Admin One', email: 'admin@x.com', key: key('t') }); admin = (await login('admin', key('t'))).b; await admin.post('/password', { oldKey: key('t'), key: key('admin') })
  const b = (await boss.post('/batches', { code: 'EM-16', seats: 40, className: '', subjects: [{ subject: 'Physics', teacherId: null }] })).json.id
  kid = (await boss.post('/students', { name: 'Child A', father: 'papa ji', dob: '2011-05-15', mobile: '9812345601', aadhaar: aad(1), batchId: b, startOn: '2027-01-01', feeType: 'month', feeAmount: 800, firstMonthFee: 800, admissionFee: 0, testFee: 0 })).json.id
})
afterAll(() => { vi.unstubAllGlobals(); vi.useRealTimers(); return w.stop() })

describe('logging in', () => {
  it('needs only the password, also for someone who had two-step login on before', async () => {
    await w.env.DB.prepare("update staff set totp = 'x', recovery = '[\"y\"]' where role = 'owner'").run(); expect((await login('boss')).r.json).toEqual({ role: 'owner' }); expect((await login('boss', key('bad'))).r.status).toBe(401)
    await w.env.DB.prepare(readFileSync('migrations/0014_no_two_step.sql', 'utf8').trim().replace(/;$/, '')).run(); expect(await w.env.DB.prepare("select totp, recovery from staff where role = 'owner'").first()).toEqual({ totp: null, recovery: '[]' })
    for (const p of ['/2fa', '/2fa/start']) expect((await boss.get(p)).status).toBe(404)
  })
  it('logs out other places, but not for students', async () => { const a = (await login('boss')).b; expect((await boss.post('/others')).status).toBe(200); expect((await a.get('/me')).status).toBe(401); expect((await boss.get('/me')).status).toBe(200); const k = w.browser(); await k.post('/login', { id: aad(1), dob: '2011-05-15' }); expect((await k.post('/others')).status).toBe(403); expect((await w.browser().post('/others')).status).toBe(401) })
})
describe('photos and papers', () => {
  const list = async () => (await w.env.PHOTOS!.list()).keys.map(k => k.name)
  it('are kept without R2, and the old one goes', async () => {
    const r2 = w.env.FILES, put = (k: string, b: Uint8Array) => admin.put(`/students/${kid}/files/${k}`, b)
    const first = (await put('photo', jpg(4000))).json.id; w.env.FILES = undefined
    const r = await put('photo', jpg(5000)); expect(r.status, r.text).toBe(200); expect(await list()).toHaveLength(1); expect((await admin.get('/files/' + first)).status).toBe(404)
    const g = await admin.get('/files/' + r.json.id); expect(g.status).toBe(200); expect(g.headers.get('content-type')).toBe('image/jpeg'); expect((await put('aadhaar', jpg(140_000))).status).toBe(200); expect((await put('marksheet', pdf(290_000))).status).toBe(200); expect(await list()).toHaveLength(3)
    expect((await boss.get('/stats')).json.space.files).toMatchObject({ on: true, free: 1e9, count: 3 })
    const kv = w.env.PHOTOS!; w.env.PHOTOS = { put: async () => { throw new Error('limit') } } as unknown as KVNamespace; const bad = await put('photo', jpg(3000)); expect(bad.status).toBe(503); w.env.PHOTOS = kv; expect((await admin.get('/files/' + r.json.id)).status, 'the old one stays').toBe(200)
    w.env.FILES = r2; expect((await admin.get('/files/' + r.json.id)).status, 'R2 switched on later').toBe(200); const n = (await put('photo', jpg(6000))).json.id; expect((await admin.get('/files/' + n)).status).toBe(200); expect(await list()).toHaveLength(2)
  })
})
describe('guessing a date of birth', () => {
  it('stops after twenty in a day, even with pauses, and the office can open it', async () => {
    let n = 0; for (let round = 0; round < 6; round++) { for (let i = 0; i < 5; i++) { const r = await w.browser().post('/login', { id: aad(1), dob: `2010-01-${String(round * 5 + i + 1).padStart(2, '0')}` }); if (r.status === 401) n++ } later(16 * 60) }
    expect(n).toBe(20); const r = await w.browser().post('/login', { id: aad(1), dob: '2011-05-15' }); expect(r.status).toBe(429); expect(r.json.error).toContain('today')
    expect((await admin.post(`/students/${kid}/signout`)).status).toBe(200); expect((await w.browser().post('/login', { id: aad(1), dob: '2011-05-15' })).status).toBe(200)
  })
})
describe('backup', () => {
  const all = async () => { let at = '', body = '', n = 0; do { const r = await boss.get('/backup/part' + (at ? '?at=' + at : '')); expect(r.status).toBe(200); body += r.text; at = r.headers.get('x-next'); n++ } while (at); return { body, n } }
  it('has every row once, in parts', async () => {
    await w.env.DB.prepare("with recursive n(x) as (select 1 union all select x + 1 from n where x < 2500) insert into audit(actor, action, entity, detail) select 'x', 'y', 'z', 'line' || char(10) || '#\"quoted\" ' || x from n").run()
    const count = async (t: string) => (await w.env.DB.prepare(`select count(*) n from ${t}`).first<any>()).n, { body, n } = await all(), lines = body.split('\n'); expect(n).toBeGreaterThan(3); expect(lines[0]).toMatch(/^vidya-kunj-backup 1 /); expect(lines.at(-2)).toBe('#end')
    const seen: Record<string, number> = {}; let t = ''; for (const l of lines.slice(1)) if (l.startsWith('#')) t = l.slice(1).split(' ')[0]; else if (l) { JSON.parse(l); seen[t] = (seen[t] ?? 0) + 1 }
    // The copy itself adds one line to the log, after the log was copied or before.
    expect(seen.audit).toBeGreaterThanOrEqual(await count('audit') - 1); expect(seen.students).toBe(1); expect(seen.staff).toBe(2); expect(body).not.toContain('#logins'); expect(lines.findIndex(l => l.startsWith('#students '))).toBeLessThan(lines.findIndex(l => l.startsWith('#enrolments ')))
    for (const b of [admin, w.browser()]) expect((await b.get('/backup/part')).status).toBeGreaterThanOrEqual(401); expect((await boss.get("/backup/part?at=1:0;drop")).status).toBe(400)
  })
  it('goes to the owner’s Drive every night, and says when it did not', async () => {
    const url = 'https://script.google.com/macros/s/AKfycbx_0123456789-abcdefg/exec', saved: Record<string, string> = {}; let want = '', broken = false
    vi.stubGlobal('fetch', async (u: string, o: any) => { expect(u).toBe(url); const [k, name, ...rest] = String(o.body).split('\n'); if (broken) return new Response('<html>', { status: 500 }); if (k !== want) return new Response('no'); if (name !== 'test') saved[name] = rest.join('\n'); return new Response('ok') })
    for (const bad of ['http://script.google.com/macros/s/AKfycbx_0123456789-abcdefg/exec', 'https://evil.com/macros/s/AKfycbx_0123456789-abcdefg/exec', 'https://script.google.com.evil.com/macros/s/AKfycbx_0123456789-abcdefg/exec']) expect((await boss.post('/backup/drive', { url: bad })).status).toBe(400)
    expect((await boss.get('/home')).json.unsafe).toEqual(['backup']); const k = (await boss.post('/backup/drive/key')).json.key; want = 'old'; expect((await boss.post('/backup/drive', { url })).json.fields.url).toContain('older script')
    want = k; expect((await boss.post('/backup/drive', { url })).status).toBe(200); for (let i = 0; i < 4; i++) await nightly({ ...w.env, FILES: undefined }); const names = Object.keys(saved).sort(), text = names.map(x => saved[x]).join(''); expect(names[0]).toMatch(/^2027-01-\d\d part 01\.vkb$/); expect(text.startsWith('vidya-kunj-backup 1')).toBe(true); expect(text.trimEnd().endsWith('#end')).toBe(true); expect(text.match(/"y","z"/g)).toHaveLength(2500)
    const s = (await boss.get('/backup')); expect(s.json).toMatchObject({ drive: true, last: { parts: names.length, where: ['drive'] } }); expect(s.text).not.toContain(k); expect((await boss.get('/home')).json.unsafe).toEqual([]); expect((await admin.get('/home')).json.unsafe).toBeUndefined()
    later(86400); broken = true; await nightly({ ...w.env, FILES: undefined }); expect((await boss.get('/backup')).json.last.error).toContain('500'); broken = false; for (let i = 0; i < 4; i++) await nightly({ ...w.env, FILES: undefined }); expect((await boss.get('/backup')).json.last.error).toBeUndefined(); later(4 * 86400); boss = (await login('boss')).b; expect((await boss.get('/home')).json.unsafe).toEqual(['backup'])
  })
})

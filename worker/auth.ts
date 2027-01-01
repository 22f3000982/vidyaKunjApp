import { and, eq, gt, lt, ne, type SQL } from 'drizzle-orm'
import { Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { createMiddleware } from 'hono/factory'
import { digits, isDate, newKey, setup } from '../shared/rules.ts'
import { countTry } from './tries.ts'
import { type App, type Ctx, db, Problem, type Role, type User } from './env.ts'
import { academicSessions, audit, logins, loginTries, staff, students } from './schema.ts'
import { keyed, passHash, random, same, sha } from './secrets.ts'

const DAY = 86400_000, TRIES = 5, TRIES_PER_NETWORK = 100
export const COOKIE = 'vk_login'

export const note = (c: Ctx, action: string, entity: string, entityId: number | SQL<number> | null, detail = '') =>
  db(c).insert(audit).values({ actor: `${c.var.user.role}:${c.var.user.id} ${c.var.user.name}`, action, entity, entityId, detail })

/** Reads the login cookie. Every other route runs behind this. */
export const signedIn = createMiddleware<App>(async (c, next) => {
  if (c.var.user) return next() // /my/online also passes /my
  const t = getCookie(c, COOKIE)
  const row = t && (await db(c).select({ l: logins, st: staff, s: students }).from(logins).leftJoin(staff, eq(staff.id, logins.staffId)).leftJoin(students, eq(students.id, logins.studentId))
    .where(and(eq(logins.tokenHash, await sha(t)), gt(logins.expiresAt, Date.now()))).get())
  if (!row) throw new Problem(401, 'Please log in|कृपया लॉगिन करें')
  if (row.st) { if (!row.st.active) throw new Problem(401, 'This account is closed|यह खाता बंद है'); c.set('user', { role: row.st.role, id: row.st.id, name: row.st.name, mustChange: row.st.mustChange, active: true }) }
  else c.set('user', { role: 'student', id: row.s!.id, name: row.s!.name, mustChange: false, active: row.s!.active })
  await next()
})
/** The owner can do everything an admin can. A temporary password opens nothing until it is changed. */
export const only = (...roles: Role[]) => createMiddleware<App>(async (c, next) => {
  const u = c.var.user
  if (u.mustChange) throw new Problem(403, 'Set your own password first|पहले अपना पासवर्ड बनाएँ')
  if (!roles.includes(u.role) && !(u.role === 'owner' && roles.includes('admin'))) throw new Problem(403, 'You cannot open this|आप यह नहीं खोल सकते')
  await next()
})

async function start(c: Ctx, who: { staffId?: number; studentId?: number }) {
  const t = random(), days = who.staffId ? 7 : 60, expiresAt = Date.now() + days * DAY
  await db(c).batch([
    db(c).insert(logins).values({ tokenHash: await sha(t), ...who, expiresAt }),
    db(c).delete(logins).where(lt(logins.expiresAt, Date.now())),
    db(c).delete(loginTries).where(lt(loginTries.resetAt, Date.now())),
  ])
  setCookie(c, COOKIE, t, { httpOnly: true, sameSite: 'Strict', path: '/', secure: new URL(c.req.url).protocol === 'https:', maxAge: days * 86400 })
}

const device = (ua: string) => (/iPhone|iPad/.exec(ua)?.[0] ?? (/Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '–'))
/** Lets a student try again at once. The office uses it after checking who is asking. */
export const unlock = async (env: Ctx['env'], ids: string[]) => (await Promise.all(ids.map(i => keyed(env, 'try', i)))).flatMap(k => ['id:' + k, 'day:id:' + k])

export const auth = new Hono<App>()

auth.post('/login', async c => {
  const b = await c.req.json<{ id?: unknown; key?: unknown; dob?: unknown }>().catch(() => ({}) as { id?: unknown; key?: unknown; dob?: unknown })
  const raw = String(b.id ?? '').trim().toLowerCase().slice(0, 120), key = typeof b.key === 'string' ? b.key : '', dob = typeof b.dob === 'string' && isDate(b.dob) ? b.dob : ''
  const mail = raw.includes('@'), aad = mail ? '' : digits(raw)
  const wrong = new Problem(401, 'These details do not match. Check and try again|जानकारी मेल नहीं खाई। जाँचकर फिर कोशिश करें')
  if (!mail && aad.length !== 12) throw wrong
  const net = 'ip:' + (await sha(c.req.header('cf-connecting-ip') ?? 'local')), who = 'id:' + (await keyed(c.env, 'try', mail ? raw : aad))
  await countTry(c, net, TRIES_PER_NETWORK)
  await countTry(c, who, TRIES)
  const forget = () => db(c).delete(loginTries).where(eq(loginTries.key, who))
  if (mail && key) {
    const u = await db(c).select().from(staff).where(eq(staff.email, raw)).get()
    if (u?.active && same(await passHash(c.env, u.salt, key), u.passHash)) {
      await forget(); await start(c, { staffId: u.id })
      await db(c).insert(audit).values({ actor: `${u.role}:${u.id} ${u.name}`, action: 'login', entity: 'staff', entityId: u.id, detail: device(c.req.header('user-agent') ?? '') })
      return c.json({ role: u.role })
    }
  }
  if (dob) {
    // A date of birth can be guessed, so one student gets only twenty tries a day.
    await countTry(c, 'day:' + who, 20, DAY)
    const s = await db(c).select().from(students).where(mail ? eq(students.email, raw) : eq(students.aadhaarHash, await keyed(c.env, 'aadhaar', aad))).get()
    if (s && s.dob === dob) { await forget(); await db(c).delete(loginTries).where(eq(loginTries.key, 'day:' + who)); await start(c, { studentId: s.id }); return c.json({ role: 'student' }) }
  }
  throw wrong
})

/** Makes the owner's account. Works once, with the key kept in Cloudflare. */
auth.post('/setup', async c => {
  await countTry(c, 'setup', TRIES)
  const v = setup.parse(await c.req.json())
  if (!c.env.SETUP_KEY || !same(await sha(v.setupKey), await sha(c.env.SETUP_KEY)) || (await db(c).select({ id: staff.id }).from(staff).where(eq(staff.role, 'owner')).get())) throw new Problem(403, 'Setup is not open|यह बंद है')
  const salt = random(16), y = new Date(Date.now() + 5.5 * 3600_000), first = y.getUTCMonth() >= 3 ? y.getUTCFullYear() : y.getUTCFullYear() - 1
  const [[u]] = await db(c).batch([
    db(c).insert(staff).values({ role: 'owner', name: v.name, email: v.email, salt, passHash: await passHash(c.env, salt, v.key), mustChange: false }).returning({ id: staff.id }),
    db(c).insert(academicSessions).values({ name: `${first}–${String(first + 1).slice(2)}`, startsOn: '2015-04-01', endsOn: '2099-03-31', current: true }).onConflictDoNothing(),
  ])
  await start(c, { staffId: u.id })
  return c.json({ role: 'owner' })
})

auth.post('/logout', async c => {
  const t = getCookie(c, COOKIE)
  if (t) await db(c).delete(logins).where(eq(logins.tokenHash, await sha(t)))
  deleteCookie(c, COOKIE, { path: '/' })
  return c.json({ ok: true })
})
/** Everyone who is logged in as this person, except this browser. */
auth.post('/others', signedIn, async c => {
  const u = c.var.user
  if (u.role === 'student') throw new Problem(403, 'You cannot open this|आप यह नहीं खोल सकते')
  await db(c).delete(logins).where(and(eq(logins.staffId, u.id), ne(logins.tokenHash, await sha(getCookie(c, COOKIE)!))))
  return c.json({ ok: true })
})
auth.get('/me', signedIn, c => { const { role, id, name, mustChange, active }: User = c.var.user; return c.json({ role, id, name, mustChange, active }) })

auth.post('/password', signedIn, async c => {
  const v = newKey.parse(await c.req.json()), u = c.var.user
  if (u.role === 'student') throw new Problem(403, 'You cannot open this|आप यह नहीं खोल सकते')
  const me = (await db(c).select().from(staff).where(eq(staff.id, u.id)).get())!
  await countTry(c, 'pw:' + u.id, TRIES)
  if (!v.oldKey || !same(await passHash(c.env, me.salt, v.oldKey), me.passHash)) throw new Problem(400, 'The old password is wrong|पुराना पासवर्ड गलत है', { old: 'The old password is wrong|पुराना पासवर्ड गलत है' })
  if (v.key === v.oldKey) throw new Problem(400, 'Choose a new password|नया पासवर्ड चुनें', { password: 'This is the old password|यह पुराना पासवर्ड है' })
  const salt = random(16), keep = await sha(getCookie(c, COOKIE)!)
  await db(c).batch([
    db(c).update(staff).set({ salt, passHash: await passHash(c.env, salt, v.key), mustChange: false }).where(eq(staff.id, u.id)),
    db(c).delete(logins).where(and(eq(logins.staffId, u.id), ne(logins.tokenHash, keep))),
    db(c).delete(loginTries).where(eq(loginTries.key, 'pw:' + u.id)),
    note(c, 'password.change', 'staff', u.id),
  ])
  return c.json({ ok: true })
})

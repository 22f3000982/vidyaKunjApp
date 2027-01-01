// A full copy of the database, in parts small enough for the free plan. One line per row, so a part never has to be held or changed in memory.
import { eq, getTableColumns, getTableName, sql } from 'drizzle-orm'
import { getTableConfig, type SQLiteTable } from 'drizzle-orm/sqlite-core'
import { Hono } from 'hono'
import { today } from '../shared/rules.ts'
import { note, only } from './auth.ts'
import { type App, db, type Env, Problem } from './env.ts'
import * as schema from './schema.ts'
import { open, random, seal } from './secrets.ts'

const { settings } = schema, SKIP = ['logins', 'login_tries'], AT_ONCE = 8
/** Every table, the ones that others point at first, so that a copy can be put back in this order. */
const TABLES = (() => {
  const all = Object.values(schema).map(t => t as unknown as SQLiteTable).filter(t => !SKIP.includes(getTableName(t))), out: SQLiteTable[] = [], add = (t: SQLiteTable) => { if (out.includes(t)) return; for (const f of getTableConfig(t).foreignKeys) { const p = f.reference().foreignTable as SQLiteTable; if (p !== t) add(p) } out.push(t) }
  all.forEach(add); return out.map(t => ({ name: getTableName(t), cols: Object.values(getTableColumns(t)).map(c => c.name) }))
})()
const limitOf = (t: string) => ['marks', 'results', 'charges', 'payment_lines'].includes(t) ? 4000 : 1000

/** The next part after `at` ("table:row"). `next` is empty when everything has been copied. */
export async function part(env: Env, at: string) {
  const [i, after] = at ? at.split(':').map(Number) : [0, 0], now = TABLES.slice(i, i + AT_ONCE), q = db({ env })
  if (!now.length) throw new Problem(400, 'Start again|फिर से शुरू करें')
  const l = await Promise.all(now.map((t, k) => q.all<{ body: string | null; last: number | null; n: number }>(sql`select group_concat(j, char(10)) body, max(r) last, count(*) n from (select rowid r, json_array(${sql.raw(t.cols.map(c => `"${c}"`).join(', '))}) j from ${sql.raw(`"${t.name}"`)} where rowid > ${k ? 0 : after} order by rowid limit ${limitOf(t.name)})`)))
  let body = at ? '' : `vidya-kunj-backup 1 ${new Date().toISOString()}\n`, rows = 0, next = ''
  for (const [k, t] of now.entries()) {
    const r = l[k][0]; rows += r.n
    if (!at || k || !after) body += `#${t.name} ${JSON.stringify(t.cols)}\n`
    if (r.body) body += r.body + '\n'
    if (r.n === limitOf(t.name)) { next = `${i + k}:${r.last}`; break }
  }
  if (!next && i + AT_ONCE < TABLES.length) next = `${i + AT_ONCE}:0`
  return { body: next ? body : body + '#end\n', rows, next }
}

/* ---- every night ---- */
type Run = { day: string; at: string; n: number; rows: number }
export type Last = { at: string; parts: number; rows: number; where: string[]; error?: string }
const read = async <T>(env: Env, key: string) => { const v = (await db({ env }).select().from(settings).where(eq(settings.key, key)).get())?.value; return v ? JSON.parse(v) as T : null }
const write = (env: Env, key: string, v: unknown) => db({ env }).insert(settings).values({ key, value: JSON.stringify(v) }).onConflictDoUpdate({ target: settings.key, set: { value: JSON.stringify(v) } }).run()
type Drive = { url: string; key: string; on: boolean }
const drive = async (env: Env) => { const d = await read<{ sealed: string; on: boolean }>(env, 'backup:drive'); return d ? { ...JSON.parse(await open(env, d.sealed)) as { url: string; key: string }, on: d.on } : null }
const keepDrive = async (env: Env, { on, ...d }: Drive) => write(env, 'backup:drive', { sealed: await seal(env, JSON.stringify(d)), on })
/** The small script in the owner's Drive answers "ok" when it has saved the file. */
async function toDrive(d: { url: string; key: string }, name: string, body: string) {
  const r = await fetch(d.url, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: `${d.key}\n${name}\n${body}`, redirect: 'follow', signal: AbortSignal.timeout(25_000) }).catch(() => null), t = r ? (await r.text()).trim() : ''
  if (t !== 'ok') throw new Error(t === 'no' ? 'key' : r ? `answer ${r.status}` : 'no answer')
}
/** Called every ten minutes for an hour at night. Each call copies some parts, so that even a big database gets done. */
export async function nightly(env: Env) {
  const day = today(), last = await read<Last>(env, 'backup:last'), d = await drive(env), on = d?.on ? d : null
  if (!env.FILES && !on) return
  let run = await read<Run & { done?: boolean }>(env, 'backup:run')
  if (run?.day === day && run.done) return
  if (run?.day !== day) run = { day, at: '', n: 0, rows: 0 }
  const where = [...(env.FILES ? ['r2'] : []), ...(on ? ['drive'] : [])]
  try {
    for (let k = 0; k < 3; k++) {
      const p = await part(env, run.at), name = `${day} part ${String(run.n + 1).padStart(2, '0')}.vkb`
      if (env.FILES) await env.FILES.put(`backup/${name}`, p.body)
      if (on) await toDrive(on, name, p.body)
      run = { day, at: p.next, n: run.n + 1, rows: run.rows + p.rows, done: !p.next }
      await write(env, 'backup:run', run)
      if (run.done) break
    }
    if (!run.done) return
    await write(env, 'backup:last', { at: new Date().toISOString(), parts: run.n, rows: run.rows, where } satisfies Last)
    // Sixty days are kept, and the first day of every month for ever.
    if (env.FILES) { const old = new Date(Date.now() - 60 * 86400_000).toISOString().slice(0, 10), l = await env.FILES.list({ prefix: 'backup/' }), go = l.objects.map(o => o.key).filter(x => x.slice(7, 17) < old && x.slice(15, 17) !== '01'); if (go.length) await env.FILES.delete(go) }
  } catch (e) { await write(env, 'backup:last', { at: last?.at ?? '', parts: last?.parts ?? 0, rows: last?.rows ?? 0, where: last?.where ?? where, error: `${day}: ${(e as Error).message}`.slice(0, 120) } satisfies Last) }
}
/** What the owner still has to do for safety, for the home page. */
export async function unsafe(env: Env) {
  const [last, n] = await Promise.all([read<Last>(env, 'backup:last'), db({ env }).get<{ n: number }>(sql`select count(*) n from students`)])
  return n!.n && (!last?.at || Date.now() - Date.parse(last.at) > 3 * 86400_000) ? ['backup'] : []
}

export const backupRoutes = new Hono<App>()
backupRoutes.use(only('owner'))
backupRoutes.get('/', async c => { const [last, d] = await Promise.all([read<Last>(c.env, 'backup:last'), drive(c.env)]); return c.json({ last, drive: !!d?.on, r2: !!c.env.FILES }) })
backupRoutes.get('/part', async c => {
  const at = c.req.query('at') ?? ''; if (at && !/^\d{1,3}:\d{1,12}$/.test(at)) throw new Problem(400, 'Start again|फिर से शुरू करें')
  const p = await part(c.env, at)
  if (!p.next) await note(c, 'backup.copy', 'backup', null)
  return c.body(p.body, 200, { 'content-type': 'text/plain; charset=utf-8', 'x-next': p.next })
})
/** A new key for the Drive script. The old script stops working only when the new one has answered. */
backupRoutes.post('/drive/key', async c => { const key = random(24); await write(c.env, 'backup:new', { sealed: await seal(c.env, key) }); return c.json({ key }) })
backupRoutes.post('/drive', async c => {
  const { url = '' } = await c.req.json<{ url?: string }>(), u = String(url).trim(), n = await read<{ sealed: string }>(c.env, 'backup:new'), bad = (m: string) => new Problem(400, m, { url: m })
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]{20,200}\/exec$/.test(u)) throw bad('Paste the Web app link that ends with /exec|Web app वाला लिंक डालें, जिसके अंत में /exec हो')
  if (!n) throw new Problem(409, 'Copy the script again|script फिर से कॉपी करें')
  const d = { url: u, key: await open(c.env, n.sealed) }
  try { await toDrive(d, 'test', '') } catch (e) { throw bad((e as Error).message === 'key' ? 'This link has an older script. Copy the new script and deploy again|इस लिंक में पुरानी script है। नई script डालकर फिर Deploy करें' : 'Google Drive did not answer. Check that access is "Anyone"|Google Drive से जवाब नहीं आया। देखें कि access में "Anyone" चुना है') }
  await keepDrive(c.env, { ...d, on: true }); await db(c).batch([db(c).delete(settings).where(eq(settings.key, 'backup:run')), note(c, 'backup.drive', 'backup', null)])
  await nightly(c.env)
  return c.json({ ok: true })
})
backupRoutes.delete('/drive', async c => { await db(c).batch([db(c).delete(settings).where(eq(settings.key, 'backup:drive')), note(c, 'backup.off', 'backup', null)]); return c.json({ ok: true }) })

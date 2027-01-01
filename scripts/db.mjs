// Work on the whole database: a copy, putting a copy back, clearing test data, and a new password for the owner.
// Without --live everything happens only on this computer.
import { spawnSync } from 'node:child_process'
import { createHmac, randomBytes, randomInt } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'
import { stretch } from '../shared/rules.ts'

const [what, ...rest] = process.argv.slice(2), live = rest.includes('--live') || what === 'backup' && !rest.includes('--local'), names = rest.filter(a => !a.startsWith('--')), CONF = 'wrangler.live.jsonc', TMP = '.live-work.sql'
const stop = m => { console.error('\nRUKA: ' + m); process.exit(1) }
if (live && !existsSync(CONF)) stop('Pehle "npm run live" ek baar chalao.')
const where = live ? ['--remote', '-c', CONF] : ['--local'], run = (args, show) => { const r = spawnSync(process.execPath, [process.env.WRANGLER_FAKE ?? 'node_modules/wrangler/bin/wrangler.js', ...args], { stdio: show ? 'inherit' : ['inherit', 'pipe', 'pipe'], encoding: 'utf8', maxBuffer: 1e9 }); return { ok: r.status === 0, out: r.stdout ?? '', err: r.stderr ?? '' } }
const ask = q => { const r = run(['d1', 'execute', 'DB', ...where, '--json', '--command', q]); if (!r.ok) stop('Database ne jawab nahi diya.\n' + (r.out + r.err).slice(-600)); return JSON.parse(r.out.slice(r.out.indexOf('[')))[0].results }
const exec = sql => { writeFileSync(TMP, sql, { mode: 0o600 }); try { const r = run(['d1', 'execute', 'DB', ...where, '--yes', '--file', TMP]); if (!r.ok) stop('Nahi hua, kuch badla nahi.\n' + (r.out + r.err).slice(-800)) } finally { rmSync(TMP, { force: true }) } }
const sure = async (text, word) => { if (rest.includes('--yes')) return; const io = createInterface({ input: process.stdin, output: process.stdout }), a = await io.question(`\n${text}\nPakka hai to ${word} likhkar Enter dabao: `); io.close(); if (a.trim().toUpperCase() !== word) stop('Kuch nahi badla.') }
const copy = () => {
  mkdirSync('backups', { recursive: true }); const f = `backups/${live ? 'live' : 'local'}-${new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 16).replace(/[T:]/g, '-')}.sql`
  const r = run(['d1', 'export', 'DB', ...where, '--output', f]); if (!r.ok || !existsSync(f) || statSync(f).size < 1000) stop('Copy nahi bani.\n' + (r.out + r.err).slice(-600))
  console.log(`\nCopy ban gayi: ${f} (${Math.round(statSync(f).size / 1024)} KB)`)
}
const triggers = () => ask("select name, sql from sqlite_master where type = 'trigger' order by rowid"), q = v => v === null ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replaceAll("'", "''")}'`
/** The rules that stop rows from being removed are lifted for the work and put back in the same file. */
const around = (t, body) => [...t.map(x => `DROP TRIGGER "${x.name}";`), ...body, ...t.map(x => x.sql.trim().replace(/;?$/, ';'))].join('\n') + '\n'
const tables = () => ask("select name from sqlite_master where type = 'table' and name not like 'sqlite_%' and name not like '_cf_%' and name <> 'd1_migrations'").map(t => t.name)

if (what === 'backup') copy()
else if (what === 'restore') {
  if (!names.length || names.some(f => !existsSync(f))) stop('Backup file ka naam do. Jaise: node scripts/db.mjs restore "2027-01-05 part 01.vkb"')
  const text = names.sort().map(f => readFileSync(f, 'utf8')).join(''); if (!text.startsWith('vidya-kunj-backup 1') || !text.trimEnd().endsWith('#end')) stop('Yeh poori backup nahi hai. Ek din ke saare part saath mein do.')
  const sets = []; for (const l of text.split('\n').slice(1)) { if (l.startsWith('#end')) break; if (l.startsWith('#')) { const i = l.indexOf(' '); sets.push({ t: l.slice(1, i), cols: JSON.parse(l.slice(i + 1)), rows: [] }) } else if (l) sets.at(-1).rows.push(JSON.parse(l)) }
  const have = tables(), miss = sets.filter(s => !have.includes(s.t)); if (miss.length) stop('Is app mein yeh table nahi hain: ' + miss.map(s => s.t).join(', '))
  console.log(`Backup: ${sets.reduce((n, s) => n + s.rows.length, 0)} lines, ${text.slice(20, 44)}`)
  await sure(`${live ? 'LIVE' : 'Is computer ki'} app ka abhi ka SAARA data hatega aur backup wala aayega. Pehle ek copy banegi.`, 'HAAN'); copy()
  const order = [...new Set(sets.map(s => s.t))], ins = []
  for (const s of sets) for (let i = 0; i < s.rows.length; i += 40) ins.push(`INSERT INTO "${s.t}" (${s.cols.map(c => `"${c}"`).join(',')}) VALUES ${s.rows.slice(i, i + 40).map(r => `(${r.map(q).join(',')})`).join(',')};`)
  exec(around(triggers(), [...have.filter(t => !order.includes(t)), ...order.reverse()].map(t => `DELETE FROM "${t}";`).concat(ins))); console.log('\nHO GAYA. Sab ko phir se login karna hoga.')
} else if (what === 'clean') {
  const n = ask('select (select count(*) from students) s, (select count(*) from payments) p, (select count(*) from tests) t, (select count(*) from batches) b')[0], owner = names.includes('batches')
  await sure(`${live ? 'LIVE' : 'Is computer ki'} app se ${n.s} student, ${n.p} payment, ${n.t} test aur ${owner ? 'batch rahenge' : n.b + ' batch'} hamesha ke liye hatenge. Supreme, admin aur teacher rahenge. Pehle ek copy banegi.`, 'SAAF'); copy()
  const keep = ['staff', 'academic_sessions', 'settings', ...(owner ? ['batches', 'batch_subjects', 'lessons'] : [])], t = triggers(), all = tables(), refs = Object.fromEntries(all.map(x => [x, ask(`pragma foreign_key_list("${x}")`).map(f => f.table)])), order = []
  const add = x => { if (order.includes(x)) return; for (const r of refs[x]) if (r !== x) add(r); order.push(x) }; all.forEach(add)
  exec(around(t, [...order.reverse().filter(x => !keep.includes(x)).map(x => `DELETE FROM "${x}";`), "DELETE FROM settings WHERE key NOT LIKE 'backup:drive';"])); console.log('\nHO GAYA. App ab khaali hai, asli data daal sakte ho.')
} else if (what === 'owner') {
  const keys = live ? JSON.parse(readFileSync('.live-keys.json', 'utf8')) : Object.fromEntries(readFileSync('.dev.vars', 'utf8').split('\n').filter(Boolean).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])), o = ask("select id, email from staff where role = 'owner' order by id limit 1")[0]
  if (!o) stop('Supreme ka khaata abhi bana nahi hai. /setup kholo.')
  await sure('Supreme ka naya password banega.', 'HAAN')
  const A = 'abcdefghjkmnpqrstuvwxyz', password = Array.from({ length: 3 }, () => Array.from({ length: 4 }, () => A[randomInt(A.length)]).join('')).join('-'), salt = randomBytes(16).toString('base64url')
  const hash = createHmac('sha256', Buffer.from(keys.PEPPER, 'base64')).update(`password\0${salt}\0${await stretch(password, o.email)}`).digest('base64')
  exec(`UPDATE staff SET salt = ${q(salt)}, pass_hash = ${q(hash)}, must_change = 1 WHERE id = ${o.id};\nDELETE FROM logins WHERE staff_id = ${o.id};\nDELETE FROM login_tries;\n`)
  console.log(`\nHO GAYA. Email wahi hai. Naya password: ${password}\nLogin karte hi apna password banana hoga.`)
} else stop('backup, restore, clean ya owner mein se ek likho.')

// Puts the app on Cloudflare: npm run live. Safe to run again: it makes only what is missing, then uploads the newest app.
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

const CONF = 'wrangler.live.jsonc', KEYS = '.live-keys.json', SEND = '.live-send.json', NAME = 'vidya-kunj'
const tool = process.env.WRANGLER_FAKE ?? 'node_modules/wrangler/bin/wrangler.js'
const run = (args, show) => { const r = spawnSync(process.execPath, [tool, ...args], { stdio: show ? 'inherit' : ['inherit', 'pipe', 'pipe'], encoding: 'utf8' }); return { ok: r.status === 0, out: r.stdout ?? '', all: (r.stdout ?? '') + (r.stderr ?? '') } }
const stop = (...m) => { console.error('\nRUKA: ' + m.join('\n')); process.exit(1) }
const step = m => console.log('\n> ' + m)

if (!existsSync(tool)) stop('Pehle "npm install" chalao.')
step('Cloudflare login')
if (/not authenticated|not logged in/i.test(run(['whoami']).all) && !run(['login'], true).ok) stop('Login nahi hua. Dobara "npm run live" chalao.')

step('Database')
const find = () => { const r = run(['d1', 'list', '--json']); if (!r.ok) stop('Database ki list nahi mili.', r.all.slice(-600)); return JSON.parse(r.out.slice(r.out.indexOf('['))).find(d => d.name === NAME) }
let d = find()
if (!d) { const r = run(['d1', 'create', NAME, '--location', 'apac']); if (!r.ok) stop('Database nahi bana.', r.all.slice(-600)); d = find() }
const id = d?.uuid ?? d?.database_id; if (!id) stop('Database ka number nahi mila.')

step('Photo aur document rakhne ki jagah')
const PLACE = NAME + '-files', places = () => { const r = run(['kv', 'namespace', 'list']); if (!r.ok) stop('Photo ki jagah ki list nahi mili.', r.all.slice(-600)); return JSON.parse(r.out.slice(r.out.indexOf('['))).find(x => x.title === PLACE)?.id }
let kv = places()
if (!kv) { const r = run(['kv', 'namespace', 'create', PLACE]); if (!r.ok) stop('Photo ki jagah nahi bani.', r.all.slice(-600)); kv = places() }
if (!/^[0-9a-f]{32}$/i.test(kv ?? '')) stop('Photo ki jagah ka number nahi mila.')
// R2 has more room, but needs a card. It is used only if the owner has switched it on.
const files = run(['r2', 'bucket', 'list']), hasFiles = (files.ok && files.all.includes(PLACE)) || run(['r2', 'bucket', 'create', PLACE]).ok
console.log(hasFiles ? 'R2 chalu hai, photo wahan jayengi.' : 'Photo KV mein rahengi: 1 GB tak muft, card nahi chahiye.')
let conf = readFileSync('wrangler.jsonc', 'utf8').replace('"database_id": "local"', `"database_id": "${id}"`).replace('"local-photos"', `"${kv}"`)
if (!hasFiles) conf = conf.replace(/,\s*"r2_buckets":\s*\[[^\]]*\]/, '')
// The app runs close to its database, wherever Cloudflare has put that. Every page needs several answers from it.
const NEAR = { SIN: 'aws:ap-southeast-1', NRT: 'aws:ap-northeast-1', KIX: 'aws:ap-northeast-3', ICN: 'aws:ap-northeast-2', HKG: 'aws:ap-east-1', BOM: 'aws:ap-south-1', DEL: 'aws:ap-south-1', MAA: 'aws:ap-south-1', SYD: 'aws:ap-southeast-2' }
// The coaching's own address. The old workers.dev link then stops, so there is only one way in.
const domain = existsSync('.live-domain') ? readFileSync('.live-domain', 'utf8').trim() : ''
if (domain) conf = conf.replace('"main":', `"routes": [{ "pattern": ${JSON.stringify(domain)}, "custom_domain": true }],\n  "workers_dev": false,\n  "preview_urls": false,\n  "main":`)
writeFileSync(CONF, conf) // the real database id is only in this file
const asked = run(['d1', 'execute', 'DB', '--remote', '--json', '-c', CONF, '--command', 'select 1']), colo = /"served_by_colo":\s*"([A-Z]{3})/.exec(asked.out)?.[1]
console.log(`Database ki jagah: ${colo ?? 'pata nahi chali'}`)
if (!colo) console.log((asked.ok ? asked.out : asked.all).slice(-500))
const place = p => writeFileSync(CONF, conf.replace('"main":', `"placement": ${JSON.stringify(p)},\n  "main":`))
place(NEAR[colo] ? { region: NEAR[colo] } : { mode: 'smart' })

step('Keys')
const had = run(['secret', 'list', '-c', CONF]), fresh = !had.ok && /10007|not found|does not exist/i.test(had.all)
if (!had.ok && !fresh) stop('Keys ki list nahi mili.', had.all.slice(-600))
const names = had.ok ? JSON.parse(had.out.slice(had.out.indexOf('['))).map(s => s.name) : [], MAKE = { DATA_KEY: [32, 'base64'], PEPPER: [32, 'base64'], SETUP_KEY: [9, 'base64url'], OMR_KEY: [24, 'base64url'] }
const keys = existsSync(KEYS) ? JSON.parse(readFileSync(KEYS, 'utf8')) : {}
// A key that is already live is never replaced: old Aadhaar numbers and logins depend on it.
for (const [k, [n, how]] of Object.entries(MAKE)) if (!keys[k] && !names.includes(k)) keys[k] = randomBytes(n).toString(how)
writeFileSync(KEYS, JSON.stringify(keys, null, 2) + '\n', { mode: 0o600 })
const send = Object.fromEntries(Object.entries(keys).filter(([k]) => k in MAKE && !names.includes(k)))

step('App banana aur upload karna')
if (spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], { stdio: 'inherit' }).status !== 0) stop('App nahi bana.')
if (!run(['d1', 'migrations', 'apply', 'DB', '--remote', '-c', CONF], true).ok) stop('Database ke table nahi bane.')
let up; try { if (Object.keys(send).length) writeFileSync(SEND, JSON.stringify(send), { mode: 0o600 }); const go = () => run(['deploy', '-c', CONF, ...(existsSync(SEND) ? ['--secrets-file', SEND] : [])], true); up = go(); if (!up.ok && NEAR[colo]) { console.log('Jagah ka doosra tareeka aazmata hoon.'); place({ mode: 'smart' }); up = go() } } finally { rmSync(SEND, { force: true }) }
if (!up.ok) stop('Upload nahi hua. Upar ka message dekho, phir "npm run live" dobara chalao.' + (domain ? `\nAgar message domain ka hai: ${domain} isi Cloudflare account mein juda hona chahiye. Bina domain ke chalane ke liye: npm run domain hatao` : ''))
console.log(`\nHO GAYA. App ka link: ${domain ? 'https://' + domain : 'upar "https://vidya-kunj-app....workers.dev" hai'}.
${KEYS} mein chaar keys hain. Is file ko do surakshit jagah rakho. Kisi ko mat bhejo, chat ya GitHub par mat daalo.`)

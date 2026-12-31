// Fills a LOCAL copy with made-up people, so every screen can be tried. Refuses to touch a live site.
import { readFileSync } from 'node:fs'
import { splitParts, stretch, verhoeffOk } from '../shared/rules.ts'

// Windows may listen on only one of these two names.
const up = async u => fetch(u + '/api/me').then(() => true, () => false)
const at = process.argv[2] ?? (await up('http://127.0.0.1:8787') ? 'http://127.0.0.1:8787' : 'http://localhost:8787')
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(at)) { console.error('Only for a local copy.'); process.exit(1) }
if (!await up(at)) { console.error('The app is not running. Run "npm start" in another terminal and leave it open.'); process.exit(1) }
const setupKey = /^SETUP_KEY=(.*)$/m.exec(readFileSync('.dev.vars', 'utf8'))?.[1]
const PASS = { owner: 'owner-local-1', staff: 'staff-local-1' }
const browser = () => { let cookie = ''; return async (method, path, body) => { const r = await fetch(at + '/api' + path, { method, headers: { cookie, 'x-vk': '1', 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; const j = await r.json(); if (!r.ok) throw new Error(`${path}: ${JSON.stringify(j)}`); return j } }
const own = browser(), owner = 'owner@example.com'
try { await own('POST', '/setup', { setupKey, name: 'Owner', email: owner, key: await stretch(PASS.owner, owner) }) }
catch (e) { console.error(`${e.message}\nThis copy may already have data. To start again: stop the app, delete the .wrangler folder, then npm start and npm run seed.`); process.exit(1) }
const person = async (role, name, email, x = {}) => { const { id } = await own('POST', '/staff', { role, name, email, key: await stretch('first-password', email), ...x }); const b = browser(); await b('POST', '/login', { id: email, key: await stretch('first-password', email) }); await b('POST', '/password', { oldKey: await stretch('first-password', email), key: await stretch(PASS.staff, email) }); return { id, b } }
const admin = await person('admin', 'Admin One', 'admin@example.com')
const T = []; for (const [n, s] of [['Amit Kumar', 'Physics'], ['Priya Sharma', 'Chemistry'], ['Neha Singh', 'English'], ['Suresh Verma', 'Maths']]) T.push((await person('teacher', n, n.split(' ')[0].toLowerCase() + '@example.com', { subjects: s, payAmount: 9000 })).id)
const B = []; for (const [code, className, seats, subs] of [['EM-16', '11th, English medium', 40, [['Physics', 0], ['Chemistry', 1], ['Maths', 3]]], ['HM-25', '11th, Hindi medium', 40, [['Physics', 0], ['Chemistry', 1]]], ['10th', '10th', 12, [['Maths', 3], ['English', 2]]], ['09th', '9th', 30, [['English', 2], ['Science', null]]]]) B.push((await admin.b('POST', '/batches', { code, className, seats, subjects: subs.map(([subject, t]) => ({ subject, teacherId: t === null ? null : T[t] })) })).id)
const day = n => new Date(Date.now() + 5.5 * 3600_000 - n * 86400_000).toISOString().slice(0, 10), startOn = day(150).slice(0, 8) + '01', METHODS = ['cash', 'cash', 'qr']
let slip = 41
const F = 'Rahul Anjali Mohit Sneha Aditya Kavita Rohan Pooja Nikhil Shreya Arjun Ritu Deepak Simran Karan Nisha Vivek Megha Saurabh Payal'.split(' '), L = 'Kumar Gupta Sharma Yadav Singh Verma Khan Mishra'.split(' ')
for (let i = 0; i < 60; i++) {
  const b11 = '9999' + String(1000000 + i * 7919).slice(0, 7), last = L[(i * 5) % 8], first = F[i % 20], aadhaar = b11 + [...'0123456789'].find(d => verhoeffOk(b11 + d))
  const { id } = await admin.b('POST', '/students', { name: `${first} ${last}`, father: `Ramesh ${last}`, dob: `201${i % 3}-0${1 + i % 9}-1${i % 9}`, mobile: `98000000${String(i).padStart(2, '0')}`, aadhaar, email: i % 3 ? `${first}${i}@gmail.com` : '', booklet: `N-${150 + i}`, batchId: B[i % 4], startOn, feeType: i % 9 === 4 ? 'year' : 'month', parts: i % 9 === 4 ? splitParts(28000, 4, startOn, day(-90)) : [], feeAmount: i % 9 !== 4 ? 800 + (i % 5) * 100 : 28000, firstMonthFee: 500, admissionFee: i % 4 ? 0 : 500, testFee: 300, ...(i % 2 ? { mother: 'Sunita Devi', school: 'High School', address: 'Ward 4, Dalsinghsarai' } : {}) })
  // Most have paid nearly everything; some are a few months behind.
  const a = await admin.b('GET', `/fees/students/${id}`), due = a.charges.filter(c => c.dueOn <= day(0)), owe = i % 5 ? i % 3 : i ? 3 : 1
  for (const [k, c] of due.slice(0, Math.max(0, due.length - owe)).entries()) await admin.b('POST', `/fees/students/${id}/pay`, { token: `seed-payment-${i}-${k}-0000`, paidOn: day(k === 5 ? i % 4 : Math.max(0, (due.length - k) * 24 - i % 9)), method: METHODS[(i + k) % 3], book: slip > 500 ? '37C' : '36C', receipt: slip++, lines: [{ chargeId: c.id, amount: c.amount }] })
  if (!i) console.log('Student login:', aadhaar, '10/01/2010')
}
console.log(`Owner: ${owner} ${PASS.owner}\nAdmin: admin@example.com ${PASS.staff}\nTeacher: amit@example.com ${PASS.staff}`)

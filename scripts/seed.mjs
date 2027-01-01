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
// Six weekly tests; the last one is still being filled.
for (let n = 1; n <= 6; n++) for (const [b, subs] of [[0, ['Physics', 'Chemistry', 'Maths']], [1, ['Physics', 'Chemistry']], [2, ['Maths', 'English']]]) {
  const { id } = await admin.b('POST', '/tests', { name: `Weekly test ${n}`, heldOn: day((6 - n) * 14 + b + 1), batchIds: [B[b]], papers: subs.map(subject => ({ subject, outOf: 50 })) }), x = await admin.b('GET', `/tests/${id}`)
  for (const [k, p] of x.papers.entries()) if (n < 6 || !k) await admin.b('PUT', `/tests/${id}/marks`, { paperId: p.id, rows: x.students.slice(0, n < 6 ? undefined : 8).map((s, i) => ({ id: s.id, m: (i * 7 + n * 3 + b) % 23 === 0 ? null : 18 + (i * 11 + n * 5 + k * 7) % 33 - (i % 4 === 1 ? 0.5 : 0) })) })
  if (n < 6) await admin.b('POST', `/tests/${id}/publish`, { on: true })
}
for (const [b, subs] of [[0, ['Physics']], [2, ['Maths', 'English']]]) await admin.b('POST', '/tests', { name: 'Weekly test 7', heldOn: day(-4 - b), batchIds: [B[b]], papers: subs.map(subject => ({ subject, outOf: 50 })) })
for (const [b, subject, days, startsAt, endsAt, room] of [[0, 'Physics', [1, 3, 5], '16:00', '17:00', '1'], [0, 'Chemistry', [1, 3, 5], '17:00', '18:00', '1'], [0, 'Maths', [2, 4, 6], '16:00', '17:30', '1'], [1, 'Physics', [2, 4, 6], '16:00', '17:00', '2'], [1, 'Chemistry', [2, 4, 6], '17:00', '18:00', '2'], [2, 'Maths', [1, 3, 5], '07:00', '08:00', '1'], [2, 'English', [2, 4], '07:00', '08:00', '1'], [3, 'English', [1, 3, 5], '07:00', '08:00', '2'], [3, 'Science', [2, 4, 6], '07:00', '08:00', '2']]) await admin.b('POST', '/timetable', { batchId: B[b], subject, days, startsAt, endsAt, room })
// Three months of expenses and salary.
const month = n => { const [y, m] = day(0).split('-'), x = +y * 12 + +m - 1 - n; return `${Math.floor(x / 12)}-${String(x % 12 + 1).padStart(2, '0')}` }
for (const n of [2, 1, 0]) {
  const on = d => { const x = `${month(n)}-${d}`; return x > day(0) ? day(0) : x }
  for (const [k, [category, amount, method, d]] of [['Rent', 12000, 'bank', '03'], ['Electricity', 2350 + n * 210, 'qr', '08'], ['Printing', 1800 - n * 150, 'cash', '12'], ['Tea and food', 640, 'cash', '15']].entries()) await admin.b('POST', '/money/spends', { token: `seed-expense-${n}-${k}-0000`, spentOn: on(d), category, amount, method, note: '' })
  for (const [k, id] of T.entries()) if (n || k < 2) { await admin.b('PUT', `/money/salary/${id}`, { month: month(n), amount: 9000 }); await admin.b('POST', `/money/salary/${id}/pay`, { token: `seed-salary-${n}-${k}-0000`, month: month(n), amount: n || k ? 9000 : 4000, paidOn: n ? `${month(n - 1)}-05` > day(0) ? day(0) : `${month(n - 1)}-05` : day(0), method: 'bank' }) }
}
// Notes, notices, discipline, and three online tests: one open now, one later, one finished.
for (const [title, subject, url, b] of [['Motion, chapter 1', 'Physics', 'https://drive.google.com/file/d/example/view', [0, 1]], ['Newton’s laws, full lecture', 'Physics', 'https://youtu.be/example', [0]], ['Trigonometry formulas', 'Maths', 'https://drive.google.com/file/d/example2/view', [0, 2]]]) await admin.b('POST', '/notes', { title, subject, url, batchIds: b.map(i => B[i]) })
await admin.b('POST', '/notices', { title: 'Republic Day', body: 'The coaching is closed on 26 January.\nClasses start again the next day.', batchIds: [] })
await admin.b('POST', '/notices', { title: 'Weekly test on Sunday', body: 'EM-16: bring a blue or black pen. Reach by 8 am.', batchIds: [B[0]] })
const kids = (await admin.b('GET', `/students?batch=${B[0]}`)).rows
await admin.b('POST', '/incidents', { studentId: kids[0].id, happenedOn: day(6), category: 'Phone in class', body: 'Used a phone during the Physics class.', action: 'Parents called' })
const clock = m => new Date(Date.now() + 5.5 * 3600_000 + m * 60_000).toISOString().slice(0, 16), QS = [['What is the unit of force?', ['Joule', 'Newton', 'Watt', 'Pascal'], 1], ['बल और विस्थापन का गुणनफल क्या है?', ['शक्ति', 'संवेग', 'कार्य', 'दाब'], 2], ['A body moves 20 m in 4 s. Its speed is', ['5 m/s', '80 m/s', '24 m/s', '16 m/s'], 0], ['Which one is a vector?', ['Mass', 'Time', 'Speed', 'Velocity'], 3], ['The value of g near the Earth is about', ['9.8 m/s²', '98 m/s²', '1.6 m/s²', '0 m/s²'], 0]].map(([body, options, answer]) => ({ body, options, answer }))
for (const [name, from, to] of [['Online test 1', -30, 60 * 24 * 7], ['Online test 2', 60 * 24, 60 * 26]]) { const { id } = await admin.b('POST', '/quiz', { name, subject: 'Physics', batchIds: [B[0]], minutes: 20, plus: 4, minus: 1, opensAt: clock(from), closesAt: clock(to) }); await admin.b('PUT', `/quiz/${id}/questions`, { list: QS }) }
await person('teacher', 'Ravi Ranjan', 'ravi@example.com', { subjects: 'Biology', payType: 'lecture', payAmount: 250 })
console.log(`Owner: ${owner} ${PASS.owner}\nAdmin: admin@example.com ${PASS.staff}\nTeacher: amit@example.com ${PASS.staff}`)

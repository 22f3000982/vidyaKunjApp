// Every form rule lives here. The screen and the server both use this file, so they can never disagree.
// Messages are written as "English|Hindi".
import { z } from 'zod'

z.config({ jitless: true }) // the site's security rules forbid code made at run time

export const LIMITS = { photo: 50_000, aadhaar: 150_000, marksheet: 200_000, pdf: 300_000 } as const
export type FileKind = 'photo' | 'aadhaar' | 'marksheet'

export const digits = (v: string) => v.replace(/\D/g, '')
export const tidy = (v: string) => v.replace(/\s+/g, ' ').trim()
export const titleCase = (v: string) => tidy(v).replace(/(^|[\s.])(\p{Ll})/gu, (_, a, b) => a + b.toUpperCase())
export const spaced = (v: string) => digits(v).slice(0, 12).replace(/(\d{4})(?=\d)/g, '$1 ')
export const cleanMobile = (v: string) => { const d = digits(v); return d.length === 12 && d.startsWith('91') ? d.slice(2) : d.length === 11 && d.startsWith('0') ? d.slice(1) : d }
export const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10) // India time

// Aadhaar's last digit is a Verhoeff check digit, which catches most typing mistakes.
const D = ['0123456789', '1234067895', '2340178956', '3401289567', '4012395678', '5987604321', '6598710432', '7659821043', '8765932104', '9876543210']
const P = ['0123456789', '1576283094', '5803796142', '8916043527', '9453126870', '4286573901', '2793806415', '7046913258']
export const verhoeffOk = (n: string) => [...n].reverse().reduce((c, x, i) => +D[c][+P[i % 8][+x]], 0) === 0

export function aadhaarError(v: string): string | null {
  const n = digits(v)
  if (/[^\d\s-]/.test(v)) return 'Only numbers are allowed|सिर्फ़ नंबर लिखें'
  if (n.length < 12) { const k = 12 - n.length; return `${k} digit${k > 1 ? 's' : ''} missing. Aadhaar has 12 digits|${k} अंक कम हैं। आधार में 12 अंक होते हैं` }
  if (n.length > 12) return 'Too many digits. Aadhaar has 12 digits|अंक ज़्यादा हैं। आधार में 12 अंक होते हैं'
  if (/^[01]/.test(n)) return 'Aadhaar never starts with 0 or 1|आधार 0 या 1 से शुरू नहीं होता'
  if (!verhoeffOk(n)) return 'A digit is wrong. Check it with the card|कोई अंक गलत है। कार्ड से मिलाएँ'
  return null
}

export function mobileError(v: string): string | null {
  const n = cleanMobile(v)
  if (n.length < 10) return `${10 - n.length} digit(s) missing|${10 - n.length} अंक कम हैं`
  if (n.length > 10) return 'Mobile number has 10 digits|मोबाइल नंबर में 10 अंक होते हैं'
  if (!/^[6-9]/.test(n)) return 'Mobile number starts with 6, 7, 8 or 9|मोबाइल नंबर 6, 7, 8 या 9 से शुरू होता है'
  return null
}

const GMAIL_TYPO = /^(g[ma]{0,2}i?a?i?l+|gmial|gamil|gmal|gmil|gnail|gmaill|gmai)\.(com?|cmo|con|in|cm)$/
export const suggestEmail = (v: string): string | null => {
  const [u, d] = v.trim().toLowerCase().split('@')
  if (!u) return null
  if (d === undefined || d === '' || ('gmail.com'.startsWith(d) && d !== 'gmail.com')) return u + '@gmail.com'
  return d !== 'gmail.com' && GMAIL_TYPO.test(d) ? u + '@gmail.com' : null
}
export function gmailError(v: string): string | null {
  const e = v.trim().toLowerCase()
  if (!e.endsWith('@gmail.com')) return 'Email must end with @gmail.com|ईमेल के अंत में @gmail.com होना चाहिए'
  if (!/^[a-z0-9](\.?[a-z0-9+_-])*@gmail\.com$/.test(e)) return 'This Gmail address is not right|यह Gmail पता सही नहीं है'
  return null
}

export function dobError(v: string): string | null {
  if (!isDate(v)) return 'Write the full date of birth|पूरी जन्मतिथि लिखें'
  if (v >= today()) return 'Date of birth cannot be in the future|जन्मतिथि आगे की नहीं हो सकती'
  const age = +today().slice(0, 4) - +v.slice(0, 4)
  if (age < 5 || age > 60) return `Age comes to ${age}. Check the year|उम्र ${age} साल आ रही है। साल जाँचें`
  return null
}
export const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v

/** Reads 15052011, 15/05/2011, 15-5-2011 or 2011-05-15. Used on the login page. */
export function readDate(v: string): string | null {
  const s = v.trim()
  let m = /^(\d{2})(\d{2})(\d{4})$/.exec(s) ?? /^(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{4})$/.exec(s)
  const iso = m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : s
  return isDate(iso) ? iso : null
}

const NAME = /^[\p{L}\p{M}.' -]+$/u
export const nameError = (v: string) => tidy(v).length < 2 ? 'Write the name|नाम लिखें' : !NAME.test(tidy(v)) ? 'A name cannot have numbers or symbols|नाम में अंक या चिह्न नहीं होते' : null

type Check = (v: string) => string | null
const must = (check: Check, clean: (v: string) => string = tidy) => z.string().default('').superRefine((v, c) => { const m = check(v); if (m) c.addIssue({ code: 'custom', message: m }) }).transform(clean)
const maybe = (check: Check, clean: (v: string) => string = tidy) => z.string().default('').superRefine((v, c) => { const m = v.trim() ? check(v) : null; if (m) c.addIssue({ code: 'custom', message: m }) }).transform(clean)
const text = (max: number) => maybe(v => tidy(v).length > max ? `Keep it under ${max} letters|${max} अक्षर से कम रखें` : null)
const lower = (v: string) => v.trim().toLowerCase()
const money = (max = 500_000) => z.coerce.number({ error: 'Write the amount. Write 0 if it is waived|राशि लिखें। माफ़ हो तो 0 लिखें' }).int('No paise, please|पैसे न लिखें').min(0, 'Amount cannot be less than 0|राशि 0 से कम नहीं हो सकती').max(max, 'This amount is too big|यह राशि बहुत बड़ी है')
const blankToNaN = (v: unknown) => v === '' || v == null ? NaN : v
const amount = z.preprocess(blankToNaN, money())
const id = (m: string) => z.coerce.number({ error: m }).int().positive(m)

/* ---- fee months, written like 2026-12 ---- */
export const DUE_DAY = '05'
export const addMonth = (m: string, n = 1) => { const x = +m.slice(0, 4) * 12 + +m.slice(5, 7) - 1 + n; return `${Math.floor(x / 12)}-${String(x % 12 + 1).padStart(2, '0')}` }
export const months = (from: string, to: string) => { const l: string[] = []; for (let m = from; m <= to && l.length < 60; m = addMonth(m)) l.push(m); return l }
export const isMonth = (v: string) => /^20\d\d-(0[1-9]|1[0-2])$/.test(v)
/** Shares a year's fee into equal parts in round hundreds; the last part takes what is left. */
export function splitParts(total: number, n: number, first: string, last: string) {
  const each = n > 1 ? Math.round(total / n / 100) * 100 : total, gap = Math.max(1, Math.floor(months(first.slice(0, 7), last.slice(0, 7)).length / n))
  const ok = each > 0 && each * (n - 1) < total ? each : Math.floor(total / n)
  return Array.from({ length: n }, (_, i) => ({ dueOn: i ? addMonth(first.slice(0, 7), i * gap) + '-' + DUE_DAY : first, amount: i < n - 1 ? ok : total - ok * (n - 1) }))
}
const someAmount = z.preprocess(blankToNaN, money().min(1, 'Write an amount above 0|0 से ज़्यादा राशि लिखें'))
const someDay = must(v => isDate(v) ? null : 'Choose a date|तारीख चुनें')
const pastDay = must(v => !isDate(v) ? 'Choose a date|तारीख चुनें' : v > today() ? 'The date cannot be in the future|तारीख आगे की नहीं हो सकती' : null)
const why = must(v => tidy(v).length < 3 ? 'Write the reason|कारण लिखें' : tidy(v).length > 200 ? 'Keep it under 200 letters|200 अक्षर से कम रखें' : null)
const partList = z.array(z.object({ dueOn: someDay, amount: someAmount })).max(12)
export const sumOff = (have: number, need: number) => `The instalments add up to ₹${have}, not ₹${need}|किस्तों का जोड़ ₹${have} है, ₹${need} नहीं`
export const bookError = (v: string) => /^[\p{L}\d][\p{L}\d./-]{0,9}$/u.test(v.trim()) ? null : 'Write the book number, like 36C|बुक नंबर लिखें, जैसे 36C'
export const feePlanForm = z.object({ type: z.enum(['month', 'year']), amount, from: z.string().default(''), parts: partList.default([]) })
  .superRefine((v, c) => { if (v.type === 'month' && !isMonth(v.from)) c.addIssue({ code: 'custom', path: ['from'], message: 'Choose a month|महीना चुनें' }) })
export const chargeForm = z.object({ kind: z.enum(['admission', 'test', 'old', 'other']), title: text(40), amount: someAmount, dueOn: someDay })
  .superRefine((v, c) => { if (v.kind === 'other' && !v.title) c.addIssue({ code: 'custom', path: ['title'], message: 'Write what this is for|किस बात के लिए है, लिखें' }) })
export const waiveForm = z.object({ amount, reason: text(200) }).superRefine((v, c) => { if (v.amount && v.reason.length < 3) c.addIssue({ code: 'custom', path: ['reason'], message: 'Write the reason|कारण लिखें' }) })
const method = z.enum(['cash', 'qr'], { error: 'Choose cash or QR|नकद या QR चुनें' })
export const payForm = z.object({
  token: z.string().regex(/^[\w-]{16,64}$/), paidOn: pastDay, method, note: text(200), imported: z.boolean().default(false),
  book: maybe(bookError, v => v.trim().toUpperCase()), receipt: z.preprocess(v => v === '' || v == null ? null : v, z.coerce.number({ error: 'Write the receipt number|रसीद नंबर लिखें' }).int('Write the receipt number|रसीद नंबर लिखें').min(1).max(999_999).nullable()),
  lines: z.array(z.object({ chargeId: z.number().int().positive().optional(), month: z.string().refine(isMonth).optional(), amount: someAmount })).min(1, 'Choose what the money is for|पैसा किसका है, चुनें').max(40),
}).superRefine((v, c) => {
  if (!v.imported && !v.book) c.addIssue({ code: 'custom', path: ['book'], message: bookError('')! })
  if ((!v.imported || v.book) && !v.receipt) c.addIssue({ code: 'custom', path: ['receipt'], message: 'Write the receipt number|रसीद नंबर लिखें' })
  if (v.receipt && !v.book && v.imported) c.addIssue({ code: 'custom', path: ['book'], message: bookError('')! })
})
export const cancelForm = z.object({ reason: why })
export const refundForm = z.object({ token: z.string().regex(/^[\w-]{16,64}$/), amount: someAmount, paidOn: pastDay, method, reason: why })

const loginNeeded = 'Write the Aadhaar number or the email. The student needs one to log in|आधार या ईमेल में से एक लिखें। लॉगिन के लिए ज़रूरी है'
const person = {
  name: must(nameError, titleCase), father: must(nameError, titleCase), dob: must(dobError),
  mobile: must(mobileError, cleanMobile), aadhaar: maybe(aadhaarError, digits), email: maybe(gmailError, lower),
  booklet: text(20), mother: maybe(nameError, titleCase), mobile2: maybe(mobileError, cleanMobile), address: text(200), school: text(100),
}
export const studentEdit = z.object(person).superRefine((v, c) => { if (!v.aadhaar && !v.email) c.addIssue({ code: 'custom', path: ['aadhaar'], message: loginNeeded }) })
export const studentNew = z.object({
  ...person, batchId: id('Choose a batch|बैच चुनें'), startOn: must(v => isDate(v) ? null : 'Choose a date|तारीख चुनें'),
  feeType: z.enum(['month', 'year']), feeAmount: amount, firstMonthFee: amount, admissionFee: amount, testFee: amount,
  parts: partList.default([]), feeFrom: z.string().default('').refine(v => !v || isMonth(v), 'Choose a month|महीना चुनें'), oldDue: z.preprocess(v => v === '' || v == null ? 0 : v, money()),
}).superRefine((v, c) => {
  const have = v.parts.reduce((n, p) => n + p.amount, 0)
  if (v.feeType === 'year' && v.parts.length && have !== v.feeAmount) c.addIssue({ code: 'custom', path: ['parts'], message: sumOff(have, v.feeAmount) })
  if (v.feeFrom && v.feeFrom < v.startOn.slice(0, 7)) c.addIssue({ code: 'custom', path: ['feeFrom'], message: 'This is before the start date|यह शुरू की तारीख से पहले है' })
  if (!v.aadhaar && !v.email) c.addIssue({ code: 'custom', path: ['aadhaar'], message: loginNeeded }) })
/** What a student may change in their own profile. */
export const mySelf = z.object({ mother: person.mother, mobile: person.mobile, mobile2: person.mobile2, email: person.email, address: person.address, school: person.school })

const staffEmail = must(v => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v.trim()) ? null : 'Write a correct email|सही ईमेल लिखें', lower)
const passKey = z.string().regex(/^[A-Za-z0-9+/]{43}=$/)
export const staffNew = z.object({
  role: z.enum(['admin', 'teacher']), name: must(nameError, titleCase), email: staffEmail, mobile: maybe(mobileError, cleanMobile), subjects: text(100),
  payType: z.enum(['month', 'lecture']).default('month'), payAmount: z.coerce.number().int().min(0).max(500_000).default(0), key: passKey,
})
export const staffEdit = staffNew.pick({ name: true, mobile: true, subjects: true, payType: true, payAmount: true })
export const setup = z.object({ setupKey: z.string().min(1), name: must(nameError, titleCase), email: staffEmail, key: passKey })
export const newKey = z.object({ oldKey: passKey.optional(), key: passKey })
export const passwordError = (v: string) => v.length < 10 ? `${10 - v.length} more letters needed|${10 - v.length} अक्षर और चाहिए` : /^\d+$/.test(v) ? 'Use letters too, not only numbers|सिर्फ़ अंक नहीं, अक्षर भी रखें' : null

export const batchForm = z.object({
  code: must(v => /^[\p{L}\p{M}\d][\p{L}\p{M}\d ./-]{0,19}$/u.test(tidy(v)) ? null : 'Write a batch name such as EM-16|बैच का नाम लिखें, जैसे EM-16'),
  className: text(40), seats: z.preprocess(blankToNaN, z.coerce.number({ error: 'Write the number of seats|सीटों की संख्या लिखें' }).int().min(1).max(500)),
  subjects: z.array(z.object({ subject: must(v => tidy(v) ? null : 'Write the subject|विषय लिखें', titleCase), teacherId: z.coerce.number().int().positive().nullable() })).max(12)
    .superRefine((l, c) => { const seen = new Set<string>(); l.forEach((x, i) => { const k = x.subject.toLowerCase(); if (seen.has(k)) c.addIssue({ code: 'custom', path: [i, 'subject'], message: 'This subject is already there|यह विषय पहले से है' }); seen.add(k) }) }),
})
export const batchMove = z.object({ batchId: id('Choose a batch|बैच चुनें'), mode: z.enum(['move', 'add']) })

export type Errors = Record<string, string>
export const errorsOf = (e: z.ZodError): Errors => { const o: Errors = {}; for (const i of e.issues) o[i.path.join('.')] ??= i.message; return o }

export const PROFILE = ['photo', 'mother', 'address', 'school', 'email', 'mobile'] as const
export const profileMissing = (s: Partial<Record<(typeof PROFILE)[number], unknown>>) => PROFILE.filter(k => !s[k])
export const studentNo = (id: number) => 100 + id

/** Stretches a staff password on the person's own device, so the free server plan never has to do slow work. */
export async function stretch(password: string, email: string): Promise<string> {
  const te = new TextEncoder(), k = await crypto.subtle.importKey('raw', te.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits'])
  const b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: te.encode('vidya-kunj:' + email.trim().toLowerCase()), iterations: 600_000 }, k, 256)
  return btoa(String.fromCharCode(...new Uint8Array(b)))
}

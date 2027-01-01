// Every form rule lives here. The screen and the server both use this file, so they can never disagree.
// Messages are written as "English|Hindi".
import { z } from 'zod'

z.config({ jitless: true }) // the site's security rules forbid code made at run time

/** Pictures are made this small before they are sent, so that 2,000 students fit in 1 GB. LIMITS is the most the server takes. */
export const AIM = { photo: 30_000, aadhaar: 100_000, marksheet: 140_000 } as const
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

/* ---- expenses and salary ---- */
export const CATEGORIES: [string, string][] = [['Rent', 'किराया'], ['Electricity', 'बिजली'], ['Printing', 'छपाई'], ['Stationery', 'स्टेशनरी'], ['Internet and phone', 'इंटरनेट और फ़ोन'], ['Repairs', 'मरम्मत'], ['Furniture', 'फ़र्नीचर'], ['Cleaning', 'सफ़ाई'], ['Advertising', 'प्रचार'], ['Tea and food', 'चाय-नाश्ता'], ['Other staff wages', 'अन्य स्टाफ़ की मज़दूरी']]
/** The same thing written in Hindi, English or small letters counts as one category. */
export const categoryKey = (v: string) => { const k = tidy(v), l = k.toLowerCase(); return CATEGORIES.find(([en, hi]) => en.toLowerCase() === l || hi === k)?.[0] ?? titleCase(k) }
const outAmount = (max: number) => z.preprocess(blankToNaN, z.coerce.number({ error: 'Write the amount|राशि लिखें' }).int('No paise, please|पैसे न लिखें').min(1, 'Write an amount above 0|0 से ज़्यादा राशि लिखें').max(max, 'This amount is too big|यह राशि बहुत बड़ी है'))
const outBy = z.enum(['cash', 'qr', 'bank'], { error: 'Choose how it was paid|कैसे दिया, चुनें' }), tapToken = z.string().regex(/^[\w-]{16,64}$/)
const salaryMonth = z.string().refine(isMonth, 'Choose a month|महीना चुनें')
export const spendForm = z.object({ token: tapToken, spentOn: pastDay, category: must(v => !tidy(v) ? 'Write what it was for|किस बात का खर्च है, लिखें' : tidy(v).length > 40 ? 'Keep it under 40 letters|40 अक्षर से कम रखें' : null, categoryKey), amount: outAmount(5_000_000), method: outBy, note: text(200) })
export const salaryPay = z.object({ token: tapToken, month: salaryMonth, amount: outAmount(500_000), paidOn: pastDay, method: outBy, note: text(200) })
/** Send `lectures` for a teacher paid by the lecture, `amount` for a monthly one. */
export const salarySet = z.object({ month: salaryMonth, amount: z.preprocess(v => v === undefined ? undefined : blankToNaN(v), money().optional()), lectures: z.preprocess(v => v === undefined ? undefined : blankToNaN(v), z.coerce.number({ error: 'Write the number of lectures|लेक्चर की संख्या लिखें' }).int('Write the number of lectures|लेक्चर की संख्या लिखें').min(0, 'Cannot be less than 0|0 से कम नहीं हो सकता').max(500, 'Too many|बहुत ज़्यादा है').optional()),
  extra: z.preprocess(v => v === '' || v == null ? 0 : v, z.coerce.number({ error: 'Write numbers only|सिर्फ़ अंक लिखें' }).int('No paise, please|पैसे न लिखें').min(-500_000).max(500_000)), note: text(200) })
  .superRefine((v, c) => { if (v.extra && v.note.length < 3) c.addIssue({ code: 'custom', path: ['note'], message: 'Write the reason|कारण लिखें' }) })

const loginNeeded = 'Write the Aadhaar number or the email. The student needs one to log in|आधार या ईमेल में से एक लिखें। लॉगिन के लिए ज़रूरी है'
const person = {
  name: must(nameError, titleCase), father: must(nameError, titleCase), dob: must(dobError),
  mobile: must(mobileError, cleanMobile), aadhaar: maybe(aadhaarError, digits), email: maybe(gmailError, lower),
  roll: z.preprocess(v => v === '' || v == null ? null : v, z.coerce.number({ error: 'Write numbers only|सिर्फ़ अंक लिखें' }).int('Write numbers only|सिर्फ़ अंक लिखें').min(1, 'Start from 1|1 से शुरू करें').max(99_999, 'Up to 5 digits|5 अंक तक').nullable()).default(null), booklet: text(20), mother: maybe(nameError, titleCase), mobile2: maybe(mobileError, cleanMobile), address: text(200), school: text(100),
}
export const studentEdit = z.object(person).superRefine((v, c) => { if (!v.aadhaar && !v.email) c.addIssue({ code: 'custom', path: ['aadhaar'], message: loginNeeded }) })
export const studentNew = z.object({
  ...person, batchId: id('Choose a batch|बैच चुनें'), startOn: must(v => isDate(v) ? null : 'Choose a date|तारीख चुनें'),
  feeType: z.enum(['month', 'year']), feeAmount: amount, firstMonthFee: amount, admissionFee: amount, testFee: amount,
  /** The office has seen the student who looks the same, and this is another one. */ sure: z.boolean().default(false), parts: partList.default([]), feeFrom: z.string().default('').refine(v => !v || isMonth(v), 'Choose a month|महीना चुनें'), oldDue: z.preprocess(v => v === '' || v == null ? 0 : v, money()),
}).superRefine((v, c) => {
  const have = v.parts.reduce((n, p) => n + p.amount, 0)
  if (v.feeType === 'year' && v.parts.length && have !== v.feeAmount) c.addIssue({ code: 'custom', path: ['parts'], message: sumOff(have, v.feeAmount) })
  if (v.feeFrom && v.feeFrom < v.startOn.slice(0, 7)) c.addIssue({ code: 'custom', path: ['feeFrom'], message: 'This is before the start date|यह शुरू की तारीख से पहले है' })
  if (!v.aadhaar && !v.email) c.addIssue({ code: 'custom', path: ['aadhaar'], message: loginNeeded }) })
/** What a student may change in their own profile. */
/** What a student may change. The parent's mobile is not here: only the office changes it. */
export const mySelf = z.object({ mother: person.mother, mobile2: person.mobile2, email: person.email, address: person.address, school: person.school })

const staffEmail = must(v => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v.trim()) ? null : 'Write a correct email|सही ईमेल लिखें', lower)
const passKey = z.string().regex(/^[A-Za-z0-9+/]{43}=$/)
export const staffNew = z.object({
  role: z.enum(['admin', 'teacher']), name: must(nameError, titleCase), email: staffEmail, mobile: maybe(mobileError, cleanMobile), subjects: text(100),
  payType: z.enum(['month', 'lecture']).default('month'), payAmount: z.coerce.number().int().min(0).max(500_000).default(0), key: passKey,
})
export const staffEdit = staffNew.pick({ name: true, mobile: true, subjects: true, payType: true, payAmount: true })
/** A new login email. The password is mixed with the email, so a new one is always made with it. */
export const staffMail = z.object({ email: staffEmail, key: passKey })
export const setup = z.object({ setupKey: z.string().min(1), name: must(nameError, titleCase), email: staffEmail, key: passKey })
export const newKey = z.object({ oldKey: passKey.optional(), key: passKey })
export const passwordError = (v: string) => v.length < 6 ? `${6 - v.length} more letters needed|${6 - v.length} अक्षर और चाहिए` : /^\d+$/.test(v) ? 'Use letters too, not only numbers|सिर्फ़ अंक नहीं, अक्षर भी रखें' : null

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

/** Stretches a staff password on the person's own device, so the free server plan never has to do slow work. */
export async function stretch(password: string, email: string): Promise<string> {
  const te = new TextEncoder(), k = await crypto.subtle.importKey('raw', te.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits'])
  const b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: te.encode('vidya-kunj:' + email.trim().toLowerCase()), iterations: 600_000 }, k, 256)
  return btoa(String.fromCharCode(...new Uint8Array(b)))
}

/** Puts the slashes in while typing a date: 15052011 becomes 15/05/2011. Text with letters is left alone. */
export function typeDate(v: string): string { if (/[^\d/.\- ]/.test(v)) return v; const iso = isDate(v) ? v.split('-').reverse().join('') : null, d = (iso ?? digits(v)).slice(0, 8); return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('/') }

/* ---- tests and timetable ---- */
/** Reads one box: 45, 45.5 or -2 is a mark, A is absent (null), nothing is undefined. */
export function readMark(v: string): number | null | undefined { const s = v.trim(); return !s ? undefined : /^(a|ab|abs|absent)$/i.test(s) ? null : /^-?\d{1,4}(\.\d{1,2})?$/.test(s) ? Number(s) : NaN }
export function markError(v: string, outOf: number): string | null {
  const n = readMark(v)
  if (n == null) return null
  if (Number.isNaN(n)) return 'Write a number, or A for absent|अंक लिखें, या अनुपस्थित के लिए A'
  return n > outOf ? `This is above ${outOf}|यह ${outOf} से ज़्यादा है` : n < -outOf ? 'Too low|बहुत कम है' : null
}
const outOf = z.preprocess(blankToNaN, z.coerce.number({ error: 'Write the full marks|पूर्णांक लिखें' }).int('Write the full marks|पूर्णांक लिखें').min(1, 'Write the full marks|पूर्णांक लिखें').max(1000, 'Too high|बहुत ज़्यादा है'))
const testName = must(v => tidy(v).length < 2 ? 'Write a name for the test|टेस्ट का नाम लिखें' : tidy(v).length > 60 ? 'Keep it under 60 letters|60 अक्षर से कम रखें' : null)
export const testForm = z.object({
  name: testName, heldOn: someDay, batchIds: z.array(z.number().int().positive()).min(1, 'Choose a batch|बैच चुनें').max(10),
  papers: z.array(z.object({ subject: must(v => !tidy(v) ? 'Write the subject|विषय लिखें' : tidy(v).length > 40 ? 'Keep it under 40 letters|40 अक्षर से कम रखें' : null, titleCase), outOf })).min(1).max(8)
    .superRefine((l, c) => { const seen = new Set<string>(); l.forEach((x, i) => { const k = x.subject.toLowerCase(); if (seen.has(k)) c.addIssue({ code: 'custom', path: [i, 'subject'], message: 'This subject is already there|यह विषय पहले से है' }); seen.add(k) }) }),
})
export const testEdit = z.object({ name: testName, heldOn: someDay, papers: z.array(z.object({ id: z.number().int().positive(), outOf, subject: text(40).transform(titleCase).optional() })).min(1).max(8) })
/** `names` are spellings from an OMR file that a person has confirmed. m: a number, null for absent, or 'clear' to empty the box. */
export const marksForm = z.object({ paperId: z.number().int().positive(), rows: z.array(z.object({ id: z.number().int().positive(), m: z.union([z.number().min(-1000).max(1000).refine(n => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6), z.null(), z.literal('clear')]) })).min(1).max(600),
  names: z.array(z.object({ id: z.number().int().positive(), name: z.string().trim().min(1).max(80) })).max(600).default([]) })
/** What the OMR app's server sends. `key` is its own number for a sheet. */
export const omrResult = z.object({ test: z.string().regex(/^[\w:-]{4,80}$/), name: z.string().trim().min(1).max(120), heldOn: z.string().refine(v => !v || isDate(v)).default(''), outOf, /** The teacher chose to show it to students at once. */ publish: z.boolean().default(false),
  sheets: z.array(z.object({ key: z.string().regex(/^[\w:-]{1,60}$/), roll: z.number().int().min(1).max(99_999).nullable(), name: z.string().trim().max(80).default(''), marks: z.number().min(-1000).max(1000) })).min(1).max(1000).refine(l => new Set(l.map(s => s.key)).size === l.length) })
  .refine(v => v.sheets.every(s => s.marks <= v.outOf), { message: 'Marks are above the full marks|अंक पूर्णांक से ज़्यादा हैं', path: ['sheets'] })
export const omrChoice = z.object({ key: z.string().max(60), studentId: z.number().int().positive().nullable() })
const clock = must(v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? null : 'Choose the time|समय चुनें')
export const lessonForm = z.object({ batchId: id('Choose a batch|बैच चुनें'), days: z.array(z.number().int().min(1).max(7)).min(1, 'Choose a day|दिन चुनें').max(7), startsAt: clock, endsAt: clock, subject: must(v => !tidy(v) ? 'Write the subject|विषय लिखें' : tidy(v).length > 40 ? 'Keep it under 40 letters|40 अक्षर से कम रखें' : null, titleCase), room: text(20) })
  .superRefine((v, c) => { if (v.startsAt && v.endsAt && v.endsAt <= v.startsAt) c.addIssue({ code: 'custom', path: ['endsAt'], message: 'The end must be after the start|खत्म होने का समय शुरू के बाद का रखें' }) })

/* ---- notes, notices, discipline ---- */
const needs = (max: number, en: string, hi: string, clean: (v: string) => string = tidy) => must(v => !v.trim() ? `${en}|${hi}` : v.trim().length > max ? `Keep it under ${max} letters|${max} अक्षर से कम रखें` : null, clean)
/** Keeps the lines a person typed. */
const lines = (v: string) => v.replace(/\r/g, '').split('\n').map(l => l.replace(/[^\S\n]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim()
const someBatches = z.array(z.number().int().positive()).max(60)
/** Only Drive and YouTube: they keep the file, so the app needs no space for it. */
export function linkError(v: string): string | null {
  let u: URL; try { u = new URL(v.trim()) } catch { return 'Paste the full link, starting with https://|https:// से शुरू होने वाला पूरा लिंक डालें' }
  return u.protocol === 'https:' && !u.username && ['drive.google.com', 'docs.google.com', 'youtube.com', 'youtu.be'].includes(u.hostname.replace(/^(www|m)\./, '')) ? v.trim().length > 500 ? 'This link is too long|यह लिंक बहुत लंबा है' : null : 'Only a Google Drive or YouTube link works|सिर्फ़ Google Drive या YouTube का लिंक चलेगा'
}
export const materialForm = z.object({ title: needs(80, 'Write the name', 'नाम लिखें'), subject: needs(40, 'Choose the subject', 'विषय चुनें', titleCase), url: must(linkError, v => v.trim()), batchIds: someBatches.min(1, 'Choose a batch|बैच चुनें') })
export const noticeForm = z.object({ title: needs(80, 'Write the title', 'शीर्षक लिखें'), body: needs(1000, 'Write the message', 'संदेश लिखें', lines), batchIds: someBatches })
export const INCIDENTS: [string, string][] = [['Misconduct', 'गलत व्यवहार'], ['Phone in class', 'क्लास में फ़ोन'], ['Often absent', 'बार-बार गैरहाज़िर'], ['Damage to property', 'सामान का नुकसान'], ['Fight', 'झगड़ा'], ['Other', 'अन्य']]
export const incidentForm = z.object({ studentId: id('Choose the student|छात्र चुनें'), happenedOn: pastDay, category: z.string().refine(v => INCIDENTS.some(([en]) => en === v), 'Choose one|एक चुनें'), body: needs(500, 'Write what happened', 'क्या हुआ, लिखें', lines), action: text(200) })
export const incidentClose = z.object({ state: z.enum(['settled', 'wrong']), note: text(200) }).superRefine((v, c) => { if (v.state === 'wrong' && v.note.length < 3) c.addIssue({ code: 'custom', path: ['note'], message: 'Write the reason|कारण लिखें' }) })

/* ---- tests on the phone ---- */
/** Reads 2027-01-05T16:00 as India time. */
export const clockMs = (v: string) => /^20\d\d-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d$/.test(v) && isDate(v.slice(0, 10)) ? Date.parse(v + ':00+05:30') : NaN
export const msClock = (n: number) => new Date(n + 5.5 * 3600_000).toISOString().slice(0, 16)
const moment = must(v => Number.isNaN(clockMs(v)) ? 'Choose the date and time|तारीख और समय चुनें' : null, v => v)
const whole = (min: number, max: number, en: string, hi: string) => z.preprocess(blankToNaN, z.coerce.number({ error: `${en}|${hi}` }).int(`${en}|${hi}`).min(min, `${en}|${hi}`).max(max, 'Too high|बहुत ज़्यादा है'))
const quizTimes = { minutes: whole(1, 300, 'Write the minutes', 'मिनट लिखें'), plus: whole(1, 20, 'Write the marks', 'अंक लिखें'), minus: z.coerce.number().refine(n => [0, 0.25, 0.33, 0.5, 1, 2].includes(n)), opensAt: moment, closesAt: moment }
const timesRight = (v: { opensAt: string; closesAt: string; plus: number; minus: number }, c: z.RefinementCtx) => {
  const a = clockMs(v.opensAt), b = clockMs(v.closesAt)
  if (b <= a) c.addIssue({ code: 'custom', path: ['closesAt'], message: 'The end must be after the start|खत्म होने का समय शुरू के बाद का रखें' })
  else if (b - a > 15 * 86400_000) c.addIssue({ code: 'custom', path: ['closesAt'], message: 'Keep it within 15 days|15 दिन के अंदर रखें' })
  if (v.minus > v.plus) c.addIssue({ code: 'custom', path: ['minus'], message: 'This is more than the marks for a right answer|यह सही उत्तर के अंक से ज़्यादा है' })
}
export const quizNew = z.object({ name: testName, subject: needs(40, 'Write the subject', 'विषय लिखें', titleCase), batchIds: z.array(z.number().int().positive()).min(1, 'Choose a batch|बैच चुनें').max(10), ...quizTimes }).superRefine(timesRight)
export const quizEdit = z.object({ name: testName, ...quizTimes }).superRefine(timesRight)
export type Question = { body: string; options: string[]; answer: number }
export const questionList = z.object({ list: z.array(z.object({ body: needs(1000, 'Write the question', 'प्रश्न लिखें', lines), options: z.array(needs(300, 'Write this option', 'यह विकल्प लिखें')).min(2, 'Give at least 2 options|कम से कम 2 विकल्प दें').max(6), answer: z.number({ error: 'Mark the right answer|सही उत्तर चुनें' }).int().min(0, 'Mark the right answer|सही उत्तर चुनें') }).superRefine((q, c) => {
  if (q.answer >= q.options.length) c.addIssue({ code: 'custom', path: ['answer'], message: 'Mark the right answer|सही उत्तर चुनें' })
  const seen = new Set<string>(); q.options.forEach((o, i) => { if (o && seen.has(o)) c.addIssue({ code: 'custom', path: ['options', i], message: 'This option is there twice|यह विकल्प दो बार है' }); seen.add(o) }) })).max(200) })
export const answerSheet = z.object({ answers: z.record(z.string().regex(/^\d{1,12}$/), z.number().int().min(0).max(5)).refine(a => Object.keys(a).length <= 200), done: z.boolean().default(false) })
/** Reads questions pasted from Word, a PDF or WhatsApp: a line for the question, lines A) to D), and a line "Ans: B". */
export function readQuestions(v: string): Question[] {
  const out: Question[] = []; let q: Question | null = null
  const LET = 'ABCDEF', num = (x: string) => LET.includes(x.toUpperCase()) ? LET.indexOf(x.toUpperCase()) : '123456'.includes(x) ? +x - 1 : 'अबसद'.indexOf(x)
  // Options that share one line are put on lines of their own first.
  const text = v.replace(/\r/g, '').split('\n').map(l => { const m = [...l.matchAll(/(?:^|\s)\(?([A-Fa-f])[).]\s*(?=\S)/g)]; return m.length > 1 && m.every((x, i) => x[1].toUpperCase() === LET[i]) ? m.map((x, i) => l.slice(x.index, m[i + 1]?.index).trim()).reduce((a, b) => a + '\n' + b, l.slice(0, m[0].index)) : l }).join('\n')
  for (const raw of text.split('\n')) {
    const l = tidy(raw); if (!l) continue
    const ans = /^(?:ans(?:wer)?|उत्तर|सही उत्तर)\s*[:.=\-–]*\s*\(?([A-Fa-f1-6अबसद])\)?(?![\p{L}\p{M}\d])/iu.exec(l), opt = /^\(?([A-Fa-f]|[अबसद])[).]\s*(.+)$/u.exec(l), start = /^(?:Q(?:ue|uestion)?\s*[.:]?\s*)?\(?(\d{1,3})\s*[).:]\s*(.+)$/i.exec(l)
    if (ans && q?.options.length) { q.answer = num(ans[1]); continue }
    if (opt && q && num(opt[1]) === q.options.length) { const star = /[*✓✔]\s*$/.test(opt[2]); q.options.push(tidy(opt[2].replace(/[*✓✔]\s*$/, ''))); if (star) q.answer = q.options.length - 1; continue }
    if (start || !q || q.options.length) { if (q) out.push(q); q = { body: start ? start[2] : l, options: [], answer: -1 } } else q.body += '\n' + l
  }
  if (q) out.push(q)
  return out.slice(0, 200)
}

/* ---- batches and students through the year ---- */
/** "2026–27" for any day from 1 April 2026 to 31 March 2027. */
export const yearName = (d: string) => { const y = +d.slice(0, 4) - (+d.slice(5, 7) < 4 ? 1 : 0); return `${y}–${String(y + 1).slice(2)}` }
/** The last day of the twelve months that start on this day's month. */
export const yearEnd = (d: string) => { const m = addMonth(d.slice(0, 7), 11); return `${m}-${new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate()}` }
const maybeMoney = z.preprocess(v => v === '' || v == null ? null : v, money().nullable()).default(null)
/** `monthFee`: what to keep of the fee of the month of leaving; empty leaves it as it is. */
export const leaveForm = z.object({ active: z.literal(false), on: pastDay.default(() => today()), monthFee: maybeMoney, rest: z.enum(['keep', 'drop']).default('keep') })
/** `first`: the fee for the month of coming back. `fee`: every month after it. Empty means the usual fee. */
export const returnForm = z.object({ active: z.literal(true), on: pastDay.default(() => today()), batchId: z.preprocess(v => v === '' || v == null ? null : v, z.coerce.number().int().positive().nullable()).default(null), first: maybeMoney, fee: maybeMoney })
/** The same students go on under a new name or class. `add` keeps every concession; `set` gives all the same fee. */
export const batchNext = z.object({
  code: must(v => /^[\p{L}\p{M}\d][\p{L}\p{M}\d ./-]{0,19}$/u.test(tidy(v)) ? null : 'Write a batch name such as EM-16|बैच का नाम लिखें, जैसे EM-16'), className: text(40),
  mode: z.enum(['same', 'add', 'set']), amount: z.preprocess(v => v === '' || v == null ? 0 : v, money()), from: z.string().refine(isMonth, 'Choose a month|महीना चुनें'), test: z.preprocess(v => v === '' || v == null ? 0 : v, money()),
  yearly: z.boolean().default(false), leaving: z.array(z.number().int().positive()).max(500).default([]),
}).superRefine((v, c) => { if (v.mode !== 'same' && !v.amount) c.addIssue({ code: 'custom', path: ['amount'], message: 'Write the amount|राशि लिखें' }) })
/** 11th becomes 12th in a class name. After 12th there is nothing to suggest. */
export const nextClass = (v: string) => { const m = /(\d{1,2})\s*(st|nd|rd|th|वीं)/i.exec(v), n = m ? +m[1] + 1 : 0; return !m || n > 12 ? '' : v.replace(m[0], n + (/वीं/.test(m[2]) ? 'वीं' : 'th')) }

/** The evening count of the cash box. */
export const cashForm = z.object({ day: pastDay, opening: z.preprocess(v => v === '' || v == null ? 0 : v, money(5_000_000)), counted: z.preprocess(v => v === '' || v == null ? undefined : v, z.coerce.number({ error: 'Write how much cash there is|कितना नकद है, लिखें' }).int('No paise, please|पैसे न लिखें').min(0, 'Amount cannot be less than 0|राशि 0 से कम नहीं हो सकती').max(5_000_000, 'This amount is too big|यह राशि बहुत बड़ी है')), handed: z.preprocess(v => v === '' || v == null ? 0 : v, money(5_000_000)), note: z.string().trim().max(200).default('') })
  .refine(v => v.handed <= v.counted, { path: ['handed'], message: 'This is more than the cash there is|यह मौजूद नकद से ज़्यादा है' })

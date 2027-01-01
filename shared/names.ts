// Matches a name read from an OMR sheet with the students of a batch.
// Only a name that can belong to nobody else is joined by itself. Everything else is a suggestion for a person to confirm.
export type Person = { id: number; no: number; name: string; also?: string[] }
export type Match = { how: 'sure' | 'maybe' | 'ask'; id: number | null; best: number[] }

const SHORT: Record<string, string> = { KR: 'KUMAR', KU: 'KUMAR', KUM: 'KUMARI', KM: 'KUMARI', MOHD: 'MD', MOHAMMAD: 'MD', MOHAMMED: 'MD', MUHAMMAD: 'MD', MOHAMAD: 'MD' }
/** PRANAV KR. SAXENA and Pranav Kumar Saxena become the same words. */
export const nameWords = (v: string) => v.normalize('NFKC').toUpperCase().replace(/[^\p{L}\p{M}]+/gu, ' ').trim().split(' ').filter(Boolean).map(w => SHORT[w] ?? w)
export const nameKey = (v: string) => nameWords(v).join(' ')
/** How a word sounds: Roushni and Roshni, Vinod and Binod come close. */
const sound = (w: string) => w.replace(/PH/g, 'F').replace(/CHH/g, 'CH').replace(/KSH/g, 'X').replace(/([BDGJKT])H/g, '$1').replace(/SH/g, 'S').replace(/[WB]/g, 'V').replace(/Z/g, 'J').replace(/AU|OU|OO|O/g, 'U').replace(/EE|E|Y/g, 'I').replace(/(.)\1+/g, '$1').replace(/(?<=.)[A]$/, '')
function near(a: string, b: string) {
  if (a === b) return 1
  const d = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) { let p = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const k = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = k } }
  return 1 - d[b.length] / Math.max(a.length, b.length)
}
const word = (a: string, b: string) => Math.max(near(a, b), near(sound(a), sound(b)) * 0.97)
const PLAIN = new Set(['KUMAR', 'KUMARI', 'MD'])
/** 0 to 1. The first name counts most; Kumar against Kumari, or two different surnames, pulls it down. */
export function alike(x: string, y: string) {
  const a = nameWords(x), b = nameWords(y)
  if (!a.length || !b.length) return 0
  if (a.join(' ') === b.join(' ')) return 1
  const main = (l: string[]) => l[0] === 'MD' && l[1] ? l[1] : l[0], fa = main(a), fb = main(b), ra = a.filter(w => w !== fa), rb = b.filter(w => w !== fb), last = (l: string[]) => l.filter(w => !PLAIN.has(w)), sa = last(ra), sb = last(rb)
  let rest = 0.75
  if (sa.length && sb.length) rest = Math.max(...sa.flatMap(p => sb.map(q => word(p, q))))
  else if (!sa.length && !sb.length && ra.length && rb.length) rest = ra.join() === rb.join() ? 1 : 0.4
  if ((ra.includes('KUMAR') && rb.includes('KUMARI')) || (ra.includes('KUMARI') && rb.includes('KUMAR'))) rest = Math.min(rest, 0.4)
  return Math.max(0.7 * word(fa, fb) + 0.3 * rest, 0.95 * near(a.join(''), b.join('')))
}
/** Could one be a shorter way of writing the other? Leela Kumari and Leela Kumari Sen could. */
const covers = (x: string, y: string) => { const a = nameWords(x), b = nameWords(y), [s, l] = a.length <= b.length ? [a, b] : [b, a]; return s[0] === l[0] && s.every(w => l.includes(w)) }

/** Decides every sheet at once, so that two sheets never get the same student. */
export function matchNames(sheets: string[], people: Person[]): Match[] {
  const out: Match[] = sheets.map(() => ({ how: 'ask', id: null, best: [] })), taken = new Set<number>(), keys = sheets.map(nameKey), written = sheets.map(s => { const d = /\d{3,5}/.exec(s)?.[0]; return d ? Number(d) : 0 })
  const same = (k: string) => people.filter(p => nameKey(p.name) === k), known = (k: string) => people.filter(p => p.also?.includes(k)), times = (k: string) => keys.filter(x => x === k).length, give = (i: number, id: number) => { out[i] = { how: 'sure', id, best: [id] }; taken.add(id) }
  // 1. The student's own number is on the sheet, and the name does not disagree.
  sheets.forEach((s, i) => { const p = written[i] && people.find(p => p.no === written[i]); if (p && !taken.has(p.id) && written.filter(n => n === written[i]).length === 1 && (!keys[i] || alike(s, p.name) >= 0.6)) give(i, p.id) })
  // 2. The same name, or one confirmed before, and only one such student and one such sheet.
  const first = sheets.map((_, i) => { const k = keys[i]; if (out[i].id || !k || times(k) > 1) return null; const by = known(k), l = by.length ? by : same(k); return l.length === 1 && !taken.has(l[0].id) ? l[0] : null })
  const exact = new Set(first.flatMap(p => p ? [p.id] : []))
  first.forEach((p, i) => {
    if (!p || first.filter(q => q?.id === p.id).length > 1) return
    // Someone else may have written a shorter name. That is only safe when that student has a sheet too.
    if (!p.also?.includes(keys[i]) && people.some(o => o.id !== p.id && !exact.has(o.id) && !taken.has(o.id) && covers(o.name, sheets[i]))) return
    give(i, p.id)
  })
  // 3. Suggestions, best pair first.
  const pairs = sheets.flatMap((s, i) => out[i].id ? [] : people.filter(p => !taken.has(p.id)).map(p => ({ i, id: p.id, n: Math.max(alike(s, p.name), ...(p.also ?? []).map(a => a === keys[i] ? 0.99 : 0)) }))).filter(x => x.n >= 0.6).sort((a, b) => b.n - a.n)
  for (const x of pairs) if (out[x.i].best.length < 4) out[x.i].best.push(x.id)
  const used = new Set<number>()
  for (const x of pairs) {
    if (out[x.i].how !== 'ask' || out[x.i].id || used.has(x.id) || x.n < 0.78) continue
    const rival = pairs.find(y => y !== x && y.i === x.i && !used.has(y.id) && y.n > x.n - 0.06), twin = pairs.find(y => y !== x && y.id === x.id && !out[y.i].id && y.n > x.n - 0.06)
    if (rival || twin) continue
    out[x.i] = { ...out[x.i], how: 'maybe', id: x.id }; used.add(x.id)
  }
  return out
}

/* ---- the file ---- */
export type Sheet = { name: string; marks: number; doubt: number }
export type OmrFile = { title: string; name: string; batchId: number | null; subject: string; heldOn: string; outOf: number; rows: Sheet[] }
const SUBJECT: Record<string, string> = { BIO: 'biology', CHE: 'chemistry', CHEM: 'chemistry', PHY: 'physics', MAT: 'math', MATH: 'math', MATHS: 'math', ENG: 'english', HIN: 'hindi', SAN: 'sanskrit', SCI: 'science', SST: 'social science', GEO: 'geography', HIS: 'history', POL: 'political science', ECO: 'economics', ZOO: 'zoology', BOT: 'botany' }
const squash = (v: string) => v.toLowerCase().replace(/[^\p{L}\p{M}\d]/gu, '')
/** Reads a test's name as teachers write it: "HM 25 BIO EX - 12 28.12.26". */
export function guessTitle(line: string) {
  const title = line.split('·')[0].replace(/\s*result.*$/i, '').replace(/\s+/g, ' ').trim(), day = /(\d{1,2})[./-](\d{1,2})[./-](20\d\d|\d\d)(?!\d)/.exec(title), words = title.toUpperCase().split(/[^\p{L}\p{M}]+/u).filter(Boolean)
  const said = words.map(w => SUBJECT[w]).find(Boolean) ?? ''
  return { title, /** The subject in the title, even if no batch has it yet. */ said: said && said[0].toUpperCase() + said.slice(1), name: (day ? title.replace(day[0], '') : title).replace(/\s+/g, ' ').trim().slice(0, 60), heldOn: day ? `${day[3].length === 2 ? '20' + day[3] : day[3]}-${day[2].padStart(2, '0')}-${day[1].padStart(2, '0')}` : '',
    subject: (list: string[]) => list.find(s => words.some(w => w.length > 2 && (s.toUpperCase().startsWith(w) || (SUBJECT[w] && s.toLowerCase().startsWith(SUBJECT[w]))))) ?? '' }
}
/** Of the batches found in a name, those meant by it: in "CLASS 10TH HM16" the 10th is the class, not the batch 10th. */
export const batchesMeant = <T extends { code: string }>(title: string, batches: T[]): T[] => { const l = batchesIn(title, batches), exact = l.filter(b => !/^\d+ *(st|nd|rd|th)$/i.test(b.code.trim())); return exact.length ? exact : l }
/** The batches whose code is written in a test's name. "HM16", "HM 16" and "hm-16" all mean HM-16; "HM 165" does not. */
export function batchesIn<T extends { code: string }>(title: string, batches: T[]): T[] {
  const line = title.toLowerCase().replace(/\d{1,2}[./-]\d{1,2}[./-](20\d\d|\d\d)(?!\d)/g, ' ') // a date is no code: "HM 16.12.26"
  return batches.filter(b => {
    const parts = b.code.toLowerCase().match(/\d+|[\p{L}\p{M}]+/gu); if (!parts) return false
    return new RegExp('(?<![\\p{L}\\p{M}\\d])' + parts.map(p => /^\d/.test(p) ? '0*' + (p.replace(/^0+/, '') || '0') : p).join('[^\\p{L}\\p{M}\\d]*') + '(?![\\p{L}\\p{M}\\d])', 'u').test(line)
  })
}
/** Reads the Result sheet of the OMR app, and guesses the batch, subject and date from its title. */
export function readOmr(sheets: { name: string; rows: string[][] }[], file: string, batches: { id: number; code: string; subjects: { subject: string }[] }[]): OmrFile | null {
  for (const sh of sheets) {
    const top = sh.rows.findIndex(r => r.some(c => squash(c) === 'studentname') && r.some(c => squash(c) === 'marks')); if (top < 0) continue
    const at = (h: string) => sh.rows[top].findIndex(c => squash(c) === h), n = at('studentname'), m = at('marks'), o = at('outof'), d = at('tocheck')
    if (o < 0) continue // the Answers sheet has names and marks too
    const rows: Sheet[] = []; let outOf = 0
    for (const r of sh.rows.slice(top + 1)) { if (!r[n] && !r[m]) break; const marks = Number(r[m]); if (!r[m] || Number.isNaN(marks)) continue; rows.push({ name: r[n] === '(no name)' ? '' : r[n], marks: Math.round(marks * 100) / 100, doubt: Number(r[d]) || 0 }); outOf = Math.max(outOf, Number(r[o]) || 0) }
    if (!rows.length) return null
    const line = sh.rows.slice(0, top).flat().find(c => / result/i.test(c)) ?? file.replace(/^[0-9a-f]{8}-/, '').replace(/\.xlsx$/i, '').replace(/_/g, ' '), g = guessTitle(line), { title } = g, flat = squash(title)
    const batch = [...batches].sort((a, b) => b.code.length - a.code.length).find(b => flat.startsWith(squash(b.code)) || squash(' ' + title).includes(squash(b.code)))
    const subject = g.subject((batch ? [batch] : batches).flatMap(b => b.subjects.map(s => s.subject)))
    return { title, name: g.name, batchId: batch?.id ?? null, subject, heldOn: g.heldOn, outOf, rows }
  }
  return null
}

/* ---- searching ---- */
const HINDI = Object.fromEntries('अA आAA इI ईEE उU ऊOO ऋRI एE ऐAI ओO औAU ऑO ाAA िI ीEE ुU ूOO ृRI ेE ैAI ोO ौAU ॉO कK खKH गG घGH ङN चCH छCHH जJ झJH ञN टT ठTH डD ढDH णN तT थTH दD धDH नN पP फPH बB भBH मM यY रR लL वV शSH षSH सS हH'.split(' ').map(x => [x[0], x.slice(1)])) as Record<string, string | undefined>
/** Writes a Hindi name in English letters: राहुल becomes RAAHUL. Other text stays as it is. */
export function roman(v: string) {
  const s = v.normalize('NFD').replace(/ज्ञ/g, 'ग्य').replace(/[डढ]\u093c/g, 'र').replace(/ज\u093c/g, 'ज').replace(/[\u093c\u200c\u200d]/g, '').replace(/[ंँ](?=[पफबभम])/g, 'म्').replace(/[ंँ]/g, 'न्')
  return s.replace(/मो[.॰]?(?=\s)|मोहम्मद|मुहम्मद/g, 'MD').replace(/[\u0900-\u097f]+/g, w => { let out = ''; for (let i = 0; i < w.length; i++) { const x = HINDI[w[i]]; if (!x) continue; out += x; if (/[क-ह]/.test(w[i]) && i < w.length - 1 && /[क-हअ-औ]/.test(w[i + 1])) out += 'A' } return out })
}
/** Only what stays the same however a name is spelled: Kumar, Kumr and कुमार are all KMR. */
const bones = (w: string) => { const x = w.replace(/SI(NG?H?|GH)$/, 'SN').replace(/CHH?/g, '1').replace(/[CQ]/g, 'K').replace(/1/g, 'C').replace(/PH/g, 'F').replace(/X/g, 'KS').replace(/[WB]/g, 'V').replace(/Z/g, 'J'); return (/^[AEIOUY]/.test(x) ? 'A' : '') + x.replace(/[AEIOUYH]/g, '').replace(/(.)\1+/g, '$1') }
export const soundWords = (v: string) => nameWords(roman(v)).map(bones).filter(Boolean)
/** Kept with each student, so that the database can look names up by sound. The father comes after the line. */
export const soundOf = (name: string, father: string) => ` ${soundWords(name).join(' ')} | ${soundWords(father).join(' ')} `
/** The same person, typed in again? Brothers and sisters have another name or another birthday. */
export const twinOf = (a: { name: string; father: string; dob: string; mobile: string }, b: typeof a) => alike(a.name, b.name) >= 0.88 && [a.dob === b.dob, a.mobile === b.mobile, alike(a.father, b.father) >= 0.8].filter(Boolean).length >= 2

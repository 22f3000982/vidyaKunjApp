import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { digits, errorsOf, isDate, isMonth, readDate, studentNew, titleCase } from '../../shared/rules.ts'
import { api, ApiError, useData } from '../api.ts'
import { useT } from '../lang.tsx'
import type { Account, Batch, Row } from '../types.ts'
import { Bones, Button, Empty, Head, Section, Tag, useSave } from '../ui/kit.tsx'
import { readExcel, saveExcel } from '../ui/excel.ts'
import { left } from './money.tsx'

/* What each column is called in the Excel file, and what the app calls it. */
const STUDENT = { roll: 'Roll no', booklet: 'Serial no', name: 'Name *', father: 'Father *', dob: 'Date of birth *', mobile: 'Parent mobile *', aadhaar: 'Aadhaar', email: 'Email', batch: 'Batch *', startOn: 'Start date *', feeType: 'Fee type (month/year)', feeAmount: 'Fee *', firstMonthFee: 'First month fee', admissionFee: 'Admission fee', testFee: 'Test fee', feeFrom: 'Count fees from month', oldDue: 'Old dues', mother: 'Mother', mobile2: 'Student mobile', school: 'School', address: 'Address' } as const
const PAYMENT = { booklet: 'Roll no or serial no *', paidOn: 'Date *', amount: 'Amount *', method: 'Cash or QR', receipt: 'SI. No', book: 'Vol. No', what: 'For (month, test, admission, old)' } as const
const HELP: [string, string][] = [['Students', 'One row for each student. Columns with * must be filled. Also fill Aadhaar or Email, because the student logs in with it.'], ['Roll no', 'The number the student writes on OMR sheets. Empty means the next free number.'], ['Date', 'Write 15/05/2011 or 15-05-2011.'], ['Batch', 'Must be the same as in the app, such as EM-16. Make the batches in the app first.'], ['Fee type', 'month or year. Empty means month.'], ['First month fee, Admission fee, Test fee', 'Empty first month fee means the full fee. Empty admission or test fee means 0.'], ['Count fees from month', 'Such as 2026-12. The app adds monthly fees from this month. Empty means from the start date.'], ['Old dues', 'What was still unpaid before that month.'], ['Payments', 'Only needed to bring in old receipts. One row for each receipt.'], ['For', 'Such as: 2026-10, 2026-11, test. Empty means the oldest dues first.']]
type Rec = Record<string, string>
type Item = { at: number; label: string; rec: Rec; twin: number; state: 'ready' | 'wrong' | 'done' | 'skip'; why: string[]; /** Looks like a student who is here already. */ twinOf?: boolean; sure?: boolean }

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
/** Finds the heading row, then turns each row under it into a record. */
function records(rows: string[][], cols: Record<string, string>) {
  const want = Object.entries(cols).map(([k, h]) => [k, plain(h)] as const), top = rows.findIndex(r => r.filter(c => want.some(([, h]) => h === plain(c))).length >= 3)
  if (top < 0) return []
  const keys = rows[top].map(c => want.find(([, h]) => h === plain(c))?.[0])
  return rows.slice(top + 1).map((r, i) => ({ at: top + i + 2, rec: Object.fromEntries(r.flatMap((v, j) => keys[j] ? [[keys[j]!, v]] : [])) as Rec })).filter(x => Object.values(x.rec).some(Boolean))
}
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
/** Reads 2026-12, 2026-12-01, 12/2026 or Dec 2026. */
export function readMonth(v: string): string | null {
  const s = v.trim().toLowerCase(); let m: RegExpExecArray | null
  if (isDate(s)) return s.slice(0, 7)
  if (isMonth(s)) return s
  if ((m = /^(\d{1,2})[/-](20\d\d)$/.exec(s)) && +m[1] >= 1 && +m[1] <= 12) return `${m[2]}-${m[1].padStart(2, '0')}`
  if ((m = /^([a-z]{3})[a-z]*[ -]*(20\d\d|\d\d)$/.exec(s)) && MON.includes(m[1])) return `${m[2].length === 2 ? '20' + m[2] : m[2]}-${String(MON.indexOf(m[1]) + 1).padStart(2, '0')}`
  return null
}
const amt = (v = '') => v.replace(/[₹,\s]/g, '').replace(/\.0+$/, '')

function studentBody(r: Rec, batches: Batch[]) {
  const why: string[] = [], b = batches.find(b => b.active && b.code.toLowerCase() === (r.batch ?? '').toLowerCase()), feeAmount = amt(r.feeAmount), startOn = readDate(r.startOn ?? '') ?? '', from = r.feeFrom ? readMonth(r.feeFrom) : ''
  if (r.batch && !b) why.push(`Batch: "${r.batch}" is not in the app|बैच: "${r.batch}" ऐप में नहीं है`)
  if (from === null) why.push(`Count fees from month: write it like 2026-12|इसे 2026-12 जैसा लिखें`)
  const body = { ...r, aadhaar: digits(r.aadhaar ?? ''), dob: readDate(r.dob ?? '') ?? '', startOn, batchId: b?.id ?? (why.length ? 1 : ''), feeType: /^y|साल/i.test(r.feeType ?? '') ? 'year' : 'month', feeAmount, firstMonthFee: amt(r.firstMonthFee) || feeAmount, admissionFee: amt(r.admissionFee) || '0', testFee: amt(r.testFee) || '0', feeFrom: from ?? '', oldDue: amt(r.oldDue) || '0' }
  const p = studentNew.safeParse(body)
  if (!p.success) for (const [k, m] of Object.entries(errorsOf(p.error))) if (k !== 'firstMonthFee' || r.firstMonthFee) why.push((STUDENT[(k === 'batchId' ? 'batch' : k) as keyof typeof STUDENT] ?? k).replace(' *', '') + ': ' + m)
  return { body, why }
}
/** The same row always gives the same token, so sending a file twice never counts money twice. */
async function rowToken(...v: string[]) { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(v)))); return 'x' + [...h].slice(0, 20).map(b => b.toString(16).padStart(2, '0')).join('') }

/** Returns true when this row was already in the app. */
async function sendPayment(r: Rec, twin: number) {
  const key = r.booklet.trim(), all = (await api<{ rows: Row[] }>('/students?q=' + encodeURIComponent(key))).rows.concat((await api<{ rows: Row[] }>('/students?show=left&q=' + encodeURIComponent(key))).rows).filter(s => (s.booklet ?? '').toLowerCase() === key.toLowerCase() || String(s.no) === key), [found] = all
  if (new Set(all.map(s => s.id)).size > 1) throw new ApiError(`${key} is the roll no. of ${all.find(s => String(s.no) === key)?.name} and the serial no. of someone else. Write the other number|${key} एक छात्र का रोल नं. और दूसरे का सीरियल नं. है। दूसरा नंबर लिखें`, 409)
  if (!found) throw new ApiError(`No student has the number ${key}|नंबर ${key} वाला कोई छात्र नहीं`, 404)
  const paidOn = readDate(r.paidOn)!, amount = amt(r.amount), receipt = amt(r.receipt), book = (r.book ?? '').toUpperCase(), token = await rowToken(String(found.id), paidOn, amount, receipt, book, r.what ?? '', String(twin))
  if ((await api<{ sent: boolean }>('/fees/sent/' + token)).sent) return true
  const a = await api<Account>('/fees/students/' + found.id)
  const want = (r.what ?? '').split(/[,+;]/).map(s => s.trim()).filter(Boolean), open = [...a.charges.filter(c => left(c) > 0).map(c => ({ chargeId: c.id, month: undefined as string | undefined, kind: c.kind as string, m: c.month, n: left(c) })), ...a.ahead.map(m => ({ chargeId: undefined as number | undefined, month: m.month, kind: 'month', m: m.month as string | null, n: m.amount }))]
  const list = want.length ? want.flatMap(w => { const m = readMonth(w), k = plain(w); return open.filter(o => m ? o.m === m : k.startsWith('test') ? o.kind === 'test' : k.startsWith('adm') ? o.kind === 'admission' : k.startsWith('old') ? o.kind === 'old' : k.startsWith('inst') ? o.kind === 'part' : false) }) : open
  let n = +amount; const lines: { chargeId?: number; month?: string; amount: number }[] = []
  for (const o of new Set(list)) { const x = Math.min(n, o.n); if (x > 0) lines.push({ chargeId: o.chargeId, month: o.month, amount: x }); n -= x }
  if (n > 0) throw new ApiError(`₹${n} is more than what is due for this|₹${n} बकाया से ज़्यादा है`, 409)
  await api(`/fees/students/${found.id}/pay`, 'POST', { token, paidOn, method: /qr|upi|online/i.test(r.method ?? '') ? 'qr' : 'cash', receipt, book, note: '', imported: true, lines })
  return false
}

/** Brings the old register in from Excel: students, and past receipts if there are any. */
export function Import() {
  const t = useT(), s = useSave(), b = useData<Batch[]>('/batches'), pick = useRef<HTMLInputElement>(null), stop = useRef(false), [file, setFile] = useState(''), [st, setSt] = useState<Item[]>([]), [pay, setPay] = useState<Item[]>([]), [run, setRun] = useState<[number, number] | null>(null), [problem, setProblem] = useState('')
  useEffect(() => { if (!run) return; const f = (e: BeforeUnloadEvent) => e.preventDefault(); addEventListener('beforeunload', f); return () => { removeEventListener('beforeunload', f) } }, [run])
  useEffect(() => () => { stop.current = true }, [])
  const template = () => s.run(() => saveExcel('Vidya Kunj old register', [{ name: 'Students', head: Object.values(STUDENT), rows: [] }, { name: 'Payments', head: Object.values(PAYMENT), rows: [] }, { name: 'How to fill', head: ['Column', 'What to write'], rows: HELP, widths: [38, 110] }]))
  const open = async (f?: File) => {
    if (!f || !b.data) return
    setProblem(''); setSt([]); setPay([]); setFile(f.name)
    try {
      const sheets = await readExcel(f), of = (name: string, cols: Record<string, string>) => { const sh = sheets.find(x => plain(x.name) === plain(name)); return sh ? records(sh.rows, cols) : [] }
      const a = of('Students', STUDENT).map(({ at, rec }): Item => { const { why } = studentBody(rec, b.data!); return { at, rec, twin: 0, label: rec.name || '–', state: why.length ? 'wrong' : 'ready', why } })
      const seen = new Map<string, number>() // two equal rows in the register are two payments
      const p = of('Payments', PAYMENT).map(({ at, rec }): Item => { const why: string[] = [], n = amt(rec.amount), r = amt(rec.receipt)
        if (!rec.booklet) why.push('Roll no: write it|रोल नंबर लिखें'); if (!readDate(rec.paidOn ?? '')) why.push('Date: write it like 15/05/2026|तारीख 15/05/2026 जैसी लिखें'); if (!/^[1-9]\d*$/.test(n)) why.push('Amount: write it in numbers|राशि अंकों में लिखें'); if (!r !== !rec.book || (r && !/^\d+$/.test(r))) why.push('SI. No and Vol. No: fill both, or leave both empty|SI. No और Vol. No दोनों भरें, या दोनों खाली छोड़ें')
        for (const w of (rec.what ?? '').split(/[,+;]/).map(x => x.trim()).filter(Boolean)) if (!readMonth(w) && !/^(test|adm|old|inst)/i.test(w)) why.push(`For: "${w}" is not clear|"${w}" समझ नहीं आया`)
        const same = JSON.stringify(rec), twin = seen.get(same) ?? 0; seen.set(same, twin + 1)
        return { at, rec, twin, label: `${rec.booklet ?? ''} · ₹${n}`, state: why.length ? 'wrong' : 'ready', why } })
      if (!a.length && !p.length) return setProblem(t('No rows were found. Use the file from step 1 and keep its headings.', 'कोई लाइन नहीं मिली। पहले चरण वाली फ़ाइल लें और उसकी हेडिंग न बदलें।'))
      setSt(a); setPay(p)
    } catch { setProblem(t('This file could not be opened. Save it as .xlsx and try again.', 'यह फ़ाइल नहीं खुली। इसे .xlsx में सेव करके फिर कोशिश करें।')) }
  }
  const go = async () => {
    const jobs = [...st.filter(x => x.state === 'ready').map(x => [x, setSt] as const), ...pay.filter(x => x.state === 'ready').map(x => [x, setPay] as const)]
    stop.current = false; setRun([0, jobs.length])
    for (const [i, [x, set]] of jobs.entries()) {
      if (stop.current) break
      let state: Item['state'] = 'done', why: string[] = [], alikeOne = false
      try {
        if (set === setSt) await api('/students', 'POST', { ...studentBody(x.rec, b.data!).body, sure: !!x.sure })
        else if (await sendPayment(x.rec, x.twin)) state = 'skip'
      } catch (e) {
        const err = e as ApiError
        if (!err.status || err.status >= 500 || err.status === 429) { setProblem(t(err.message)); break } // nothing wrong with the row: stop, and it can be sent again
        alikeOne = !!err.fields?.twin; why = alikeOne ? [err.fields.twin] : Object.values(err.fields ?? {}).length ? Object.values(err.fields) : [err.message]
        // The same student, sent again: the number in use is their own.
        state = set === setSt && err.status === 409 && why.every(m => m.includes(`belongs to ${titleCase(x.rec.name)}, `)) ? 'skip' : 'wrong'
      }
      set(l => l.map(y => y.at === x.at ? { ...y, state, why, twinOf: alikeOne } : y)); setRun([i + 1, jobs.length])
    }
    setRun(null); b.reload()
  }
  const all = [...st, ...pay], ready = all.filter(x => x.state === 'ready').length, wrong = all.filter(x => x.state === 'wrong'), done = all.filter(x => x.state === 'done').length, skip = all.filter(x => x.state === 'skip').length
  if (!b.data) return <Bones />
  return <><Link to="/students" className="-mb-4 w-fit font-semibold text-blue">← {t('Students', 'छात्र')}</Link><Head title={t('Add from Excel', 'Excel से जोड़ें')} sub={t('For the old register. Nothing is saved until you press Add.', 'पुराने रजिस्टर के लिए। "जोड़ें" दबाने से पहले कुछ सेव नहीं होता।')} />
    <Section title={t('1. Fill the Excel file', '1. Excel फ़ाइल भरें')}><p>{t('Download the empty file, fill it and keep the headings as they are. One sheet is for students, one for old receipts.', 'खाली फ़ाइल डाउनलोड करें और भरें। हेडिंग न बदलें। एक शीट छात्रों की है, एक पुरानी रसीदों की।')}</p>{!b.data.some(x => x.active) && <Empty>{t('Add the batches first. The file needs their names.', 'पहले बैच जोड़ें। फ़ाइल में उनके नाम चाहिए।')}</Empty>}<div><Button busy={s.busy} onClick={template}>{t('Download empty file', 'खाली फ़ाइल डाउनलोड करें')}</Button></div></Section>
    <Section title={t('2. Choose the filled file', '2. भरी हुई फ़ाइल चुनें')}><div className="flex flex-wrap items-center gap-3"><Button disabled={!!run} kind={all.length ? 'plain' : 'main'} onClick={() => pick.current!.click()}>{t('Choose file', 'फ़ाइल चुनें')}</Button><span className="break-all">{file}</span><input ref={pick} type="file" accept=".xlsx" hidden onChange={e => { open(e.target.files?.[0]); e.target.value = '' }} /></div>{problem && <p role="alert" className="rounded-xl bg-badb px-4 py-3 font-medium text-bad">{problem}</p>}</Section>
    {all.length > 0 && <Section title={t('3. Check and add', '3. जाँचें और जोड़ें')}><p className="flex flex-wrap gap-2" aria-live="polite">{ready > 0 && <Tag>{ready} {t('ready', 'तैयार')}</Tag>}{done > 0 && <Tag tone="ok">{done} {t('added', 'जुड़ गए')}</Tag>}{skip > 0 && <Tag>{skip} {t('were already there', 'पहले से थे')}</Tag>}{wrong.length > 0 && <Tag tone="bad">{wrong.length} {t('to fix', 'ठीक करने हैं')}</Tag>}</p>
      {run ? <div className="grid gap-2"><progress className="h-3 w-full accent-btn" value={run[0]} max={run[1]} /><span className="flex items-center justify-between gap-3"><span className="tabular-nums">{run[0]} / {run[1]}. {t('Keep this page open.', 'यह पेज खुला रखें।')}</span><Button onClick={() => { stop.current = true }}>{t('Stop', 'रोकें')}</Button></span></div> : ready > 0 && <div><Button kind="main" onClick={go}>{t(`Add ${ready} rows`, `${ready} लाइनें जोड़ें`)}</Button></div>}
      {wrong.length > 0 && <><p>{t('Fix these rows in Excel and choose the file again. Rows already added are not added twice.', 'इन लाइनों को Excel में ठीक करके फ़ाइल फिर चुनें। जो जुड़ चुकी हैं वे दोबारा नहीं जुड़ेंगी।')}</p>{([[t('Students', 'छात्र'), st], [t('Payments', 'भुगतान'), pay]] as const).map(([title, l]) => { const w = l.filter(x => x.state === 'wrong'); return w.length > 0 && <div key={title}><b>{title}</b><ul className="mt-1 divide-y divide-line border-y border-line">{w.slice(0, 100).map(x => <li key={x.at} className="grid gap-x-4 py-2 sm:grid-cols-[90px_200px_1fr]"><span className="text-mut">{t('Row', 'लाइन')} {x.at}</span><b className="truncate">{x.label}</b><span className="text-bad">{x.why.map(m => { const [k, ...r] = m.split(': '); return r.length ? `${k}: ${t(r.join(': '))}` : t(m) }).join(' · ')}{x.twinOf && <span className="mt-2 block"><Button onClick={() => setSt(l => l.map(y => y.at === x.at ? { ...y, state: 'ready', why: [], sure: true } : y))}>{t('This is another student, add', 'यह दूसरा छात्र है, जोड़ दें')}</Button></span>}</span></li>)}</ul></div> })}</>}</Section>}</>
}

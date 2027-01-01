// Brings in the Excel file of the OMR app: read it, join each sheet with a student, save as a draft.
import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { matchNames, nameKey, type OmrFile, type Person, readOmr } from '../../shared/names.ts'
import { errorsOf, testForm, today } from '../../shared/rules.ts'
import { api, useData } from '../api.ts'
import { useT } from '../lang.tsx'
import type { Batch, Test } from '../types.ts'
import { Bones, Button, cx, Empty, Failed, Field, Head, Section, Select, Tag, useSave, useToast } from '../ui/kit.tsx'
import { readExcel } from '../ui/excel.ts'

type Roster = { people: (Person & { father?: string })[]; same: { id: number; name: string; outOf: number; publishedAt: string | null } | null }
export function Omr() {
  const t = useT(), b = useData<Batch[]>('/batches'), pick = useRef<HTMLInputElement>(null), [omr, setOmr] = useState<OmrFile | null>(null), [n, setN] = useState(0), [problem, setProblem] = useState(''), list = (b.data ?? []).filter(x => x.active)
  const open = async (f?: File) => {
    if (!f) return
    setProblem(''); setOmr(null)
    try { const o = readOmr(await readExcel(f), f.name, list); if (o) { setOmr(o); setN(n + 1) } else setProblem(t('This is not a result file of the OMR app. Choose the Excel from "Download Excel" there.', 'यह OMR ऐप की रिज़ल्ट फ़ाइल नहीं है। वहाँ "Download Excel" से मिली फ़ाइल चुनें।')) }
    catch { setProblem(t('This file could not be opened. Choose the .xlsx file, not the PDF.', 'यह फ़ाइल नहीं खुली। .xlsx फ़ाइल चुनें, PDF नहीं।')) }
  }
  if (b.error) return <Failed error={b.error} retry={b.reload} />
  if (!b.data) return <Bones />
  return <><Link to="/tests" className="-mb-4 w-fit font-semibold text-blue">← {t('Tests', 'टेस्ट')}</Link><Head title={t('Add an OMR result', 'OMR का रिज़ल्ट जोड़ें')} sub={t('Choose the Excel from the OMR app. Students see nothing until you publish.', 'OMR ऐप की Excel चुनें। पब्लिश करने से पहले छात्रों को कुछ नहीं दिखेगा।')}><input ref={pick} type="file" accept=".xlsx" hidden onChange={e => { open(e.target.files?.[0]); e.target.value = '' }} /><Button kind={omr ? 'plain' : 'main'} onClick={() => pick.current!.click()}>{omr ? t('Choose another file', 'दूसरी फ़ाइल चुनें') : t('Choose Excel file', 'Excel फ़ाइल चुनें')}</Button></Head>
    {problem && <p role="alert" className="rounded-xl bg-badb px-4 py-3 font-medium text-bad">{problem}</p>}
    {omr ? <Fill key={n} omr={omr} batches={list} /> : !problem && <Empty>{t('In the OMR app: open the test, Results, Download Excel.', 'OMR ऐप में: टेस्ट खोलें, Results, Download Excel।')}</Empty>}</>
}

function Fill({ omr, batches }: { omr: OmrFile; batches: Batch[] }) {
  const t = useT(), [f, set] = useState({ name: omr.name, heldOn: omr.heldOn || today(), subject: omr.subject, outOf: String(omr.outOf || 100) }), [ids, setIds] = useState<number[]>(omr.batchId ? [omr.batchId] : []), s = useSave(), up = (k: keyof typeof f) => (v: string) => { s.clear(k === 'subject' ? 'papers.0.subject' : k === 'outOf' ? 'papers.0.outOf' : k); set(o => ({ ...o, [k]: v })) }
  const subjects = [...new Set(batches.filter(b => ids.includes(b.id)).flatMap(b => b.subjects.map(x => x.subject)))], [typing, setTyping] = useState(false), d = useData<Roster>(ids.length && f.heldOn ? '/tests/roster?' + new URLSearchParams({ batches: ids.join(), on: f.heldOn, subject: f.subject }) : null)
  return <><Section title={t('1. Which test is this?', '1. यह कौन सा टेस्ट है?')}><p className="text-mut">{t('Filled from the file', 'फ़ाइल से भरा गया')}: <b className="text-ink">{omr.title}</b> · {omr.rows.length} {t('sheets', 'शीट')}. {t('Check it once.', 'एक बार जाँच लें।')}</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('Batches', 'बैच')}>{batches.map(b => { const on = ids.includes(b.id); return <button key={b.id} type="button" aria-pressed={on} onClick={() => { s.clear('batchIds'); setIds(on ? ids.filter(x => x !== b.id) : [...ids, b.id]) }} className={cx('min-h-11 rounded-full border px-4 text-[15px] font-semibold', on ? 'border-btn bg-btn text-white' : 'border-line hover:bg-soft')}>{on && '✓ '}{b.code}</button> })}</div>
      {(s.errors.batchIds || !ids.length) && <p role="alert" className="text-sm font-medium text-bad">{t(s.errors.batchIds ?? 'Choose the batch|बैच चुनें')}</p>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Field must label={t('Name', 'नाम')} value={f.name} error={s.errors.name} onChange={up('name')} /><Field must label={t('Date', 'तारीख')} type="date" max={today()} value={f.heldOn} error={s.errors.heldOn} onChange={up('heldOn')} />
        {typing ? <Field must label={t('Subject', 'विषय')} value={f.subject} error={s.errors['papers.0.subject']} onChange={up('subject')} /> : <Select must label={t('Subject', 'विषय')} value={f.subject} error={s.errors['papers.0.subject']} onChange={v => v === '+' ? (setTyping(true), up('subject')('')) : up('subject')(v)} items={[['', t('Choose', 'चुनें')], ...[...new Set([...subjects, ...(f.subject ? [f.subject] : [])])].map(x => [x, x] as [string, string]), ['+', t('Another subject', 'दूसरा विषय')]]} />}
        <Field must label={t('Full marks', 'पूर्णांक')} inputMode="numeric" value={f.outOf} error={s.errors['papers.0.outOf']} onChange={up('outOf')} /></div></Section>
    {ids.length > 0 && (d.error ? <Failed error={d.error} retry={d.reload} /> : !d.data || d.stale ? <Bones /> : !d.data.people.length ? <Empty>{t('No student was in this batch on this day. Check the batch and the date.', 'इस दिन इस बैच में कोई छात्र नहीं था। बैच और तारीख जाँचें।')}</Empty>
      : <Join key={ids.join() + f.heldOn} omr={omr} roster={d.data} form={{ ...f, batchIds: ids }} save={s} />)}</>
}

type Choice = number | 'out' | null
function Join({ omr, roster, form, save: s }: { omr: OmrFile; roster: Roster; form: { name: string; heldOn: string; subject: string; outOf: string; batchIds: number[] }; save: ReturnType<typeof useSave> }) {
  const t = useT(), go = useNavigate(), toast = useToast(), people = roster.people, who = useMemo(() => new Map(people.map(p => [p.id, p])), [people]), match = useMemo(() => matchNames(omr.rows.map(r => r.name), people), [])
  const [pick, setPick] = useState<Choice[]>(() => match.map(m => m.id)), [yes, setYes] = useState<boolean[]>(() => match.map(m => m.how === 'sure')), [all, setAll] = useState(false), made = useRef(0), [fresh, setFresh] = useState(false), same = fresh ? null : roster.same
  const count = new Map<number, number>(); for (const p of pick) if (typeof p === 'number') count.set(p, (count.get(p) ?? 0) + 1)
  const twice = (i: number) => typeof pick[i] === 'number' && count.get(pick[i] as number)! > 1, done = (i: number) => yes[i] && pick[i] !== null && !twice(i), open = omr.rows.flatMap((_, i) => done(i) ? [] : [i]), hints = open.filter(i => pick[i] !== null && !twice(i)), missing = people.filter(p => !count.has(p.id)), outOf = Number(form.outOf)
  // The rows to look at stay on top until they are settled together, so nothing jumps while choosing.
  const [first] = useState(() => match.flatMap((m, i) => m.how === 'sure' ? [] : [i])), rest = omr.rows.flatMap((_, i) => first.includes(i) ? [] : [i])
  const choose = (i: number, v: string) => { setPick(l => l.map((x, j) => j === i ? v === 'out' ? 'out' : v ? +v : null : x)); setYes(l => l.map((x, j) => j === i ? !!v : x)) }
  const label = (p: Roster['people'][number]) => `${p.name} · ${p.no}${p.father ? ` · ${p.father}` : ''}`
  const save = async () => {
    const r = testForm.safeParse({ name: form.name, heldOn: form.heldOn, batchIds: form.batchIds, papers: [{ subject: form.subject, outOf: form.outOf }] }); if (!r.success) return s.fail(errorsOf(r.error))
    const rows = omr.rows.flatMap((x, i) => typeof pick[i] === 'number' ? [{ i, id: pick[i] as number, m: x.marks }] : []), over = rows.find(x => x.m > outOf); if (over) return s.fail({ 'papers.0.outOf': `Someone already has ${over.m} marks|किसी के ${over.m} अंक पहले से हैं` })
    if (await s.run(async () => {
      const id = same?.id ?? (made.current ||= (await api<{ id: number }>('/tests', 'POST', r.data)).id), test = await api<Test>('/tests/' + id), paper = test.papers.find(p => p.subject.toLowerCase() === form.subject.trim().toLowerCase())!
      await api(`/tests/${id}/marks`, 'PUT', { paperId: paper.id, rows: rows.map(({ id, m }) => ({ id, m })), names: rows.filter(x => nameKey(omr.rows[x.i].name) !== nameKey(who.get(x.id)!.name)).map(x => ({ id: x.id, name: omr.rows[x.i].name })) .filter(x => nameKey(x.name)) })
      made.current = id
    })) { toast(t(`${rows.length} marks added. Look once and publish`, `${rows.length} अंक जुड़ गए। एक बार देखकर पब्लिश करें`)); go('/tests/' + (same?.id ?? made.current)) }
  }
  const line = (i: number) => { const r = omr.rows[i], p = pick[i], best = match[i].best, ok = done(i); return <li key={i} className="grid items-center gap-x-4 gap-y-2 py-3 sm:grid-cols-[1fr_1.4fr_auto] sm:px-2"><span className="flex items-baseline justify-between gap-3 sm:block"><b className="break-words">{r.name || t('No name on the sheet', 'शीट पर नाम नहीं')}</b><span className="block text-sm whitespace-nowrap text-mut"><b className="text-ink tabular-nums">{r.marks}</b>/{omr.outOf}{r.doubt > 0 && <span className="text-warn"> · {r.doubt} {t('unclear', 'साफ़ नहीं')}</span>}</span></span>
    <span><select aria-label={`${r.name}: ${t('student', 'छात्र')}`} aria-invalid={twice(i)} value={p === null ? '' : String(p)} onChange={e => choose(i, e.target.value)} className={cx('min-h-11 w-full rounded-lg border bg-panel px-3 py-2', twice(i) ? 'border-bad' : ok ? 'border-ok' : 'border-warn')}><option value="">{t('Choose the student', 'छात्र चुनें')}</option>{best.length > 0 && <optgroup label={t('Close names', 'मिलते-जुलते नाम')}>{best.map(id => <option key={id} value={id}>{label(who.get(id)!)}</option>)}</optgroup>}<optgroup label={t('Everyone in the batch', 'बैच के सभी')}>{people.filter(x => !best.includes(x.id)).map(x => <option key={x.id} value={x.id}>{label(x)}</option>)}</optgroup><option value="out">{t('Not in this batch, leave out', 'इस बैच का नहीं, छोड़ दें')}</option></select>{twice(i) && <span role="alert" className="text-sm font-medium text-bad">{t('This student is chosen for two sheets', 'यह छात्र दो शीट में चुना गया है')}</span>}</span>
    <span className="w-24 text-end">{ok ? <Tag tone={p === 'out' ? 'soft' : 'ok'}>{p === 'out' ? t('Left out', 'छोड़ा') : t('Joined', 'जुड़ गया')}</Tag> : p !== null && !twice(i) ? <Button kind="main" onClick={() => setYes(l => l.map((x, j) => j === i || x))}>{t('Yes', 'हाँ')}</Button> : <Tag tone="warn">{t('Choose', 'चुनें')}</Tag>}</span></li> }
  const doubt = omr.rows.reduce((n, r) => n + (r.doubt ? 1 : 0), 0)
  return <><Section title={t('2. Whose sheet is it?', '2. किसकी शीट है?')} side={hints.length > 1 && <Button onClick={() => setYes(l => l.map((x, i) => x || hints.includes(i)))}>{t(`All ${hints.length} suggestions are right`, `सभी ${hints.length} सुझाव सही हैं`)}</Button>}>
      <p className="flex flex-wrap gap-2" aria-live="polite"><Tag tone="ok">{omr.rows.length - open.length} {t('joined', 'जुड़ गए')}</Tag>{open.length > 0 && <Tag tone="warn">{open.length} {t('to look at', 'देखने हैं')}</Tag>}<Tag>{missing.length} {t('students without a sheet', 'छात्रों की शीट नहीं')}</Tag></p>
      {first.length > 0 && <><p>{t('These names were not exactly the same. Press Yes, or choose another student. The app remembers it for next time.', 'ये नाम बिल्कुल एक जैसे नहीं थे। "हाँ" दबाएँ या दूसरा छात्र चुनें। ऐप अगली बार के लिए याद रखेगा।')}</p><ul className="divide-y divide-line border-y border-line">{first.map(line)}</ul></>}
      {rest.length > 0 && <div><Button aria-expanded={all} onClick={() => setAll(!all)}>{all ? t('Hide the names joined by the app', 'ऐप के जोड़े नाम छुपाएँ') : t(`See ${rest.length} names joined by the app`, `ऐप के जोड़े ${rest.length} नाम देखें`)}</Button>{all && <ul className="mt-3 divide-y divide-line border-y border-line">{rest.map(line)}</ul>}</div>}
      {missing.length > 0 && <details><summary className="min-h-11 content-center font-semibold text-blue">{t(`${missing.length} students have no sheet. They become absent when you publish`, `${missing.length} छात्रों की शीट नहीं है। पब्लिश करने पर वे अनुपस्थित माने जाएँगे`)}</summary><p>{missing.map(p => `${p.name} (${p.no})`).join(', ')}</p></details>}</Section>
    <Section title={t('3. Save', '3. सेव करें')}>
      {doubt > 0 && <p className="rounded-xl bg-warnb px-4 py-3 text-warn">{t(`${doubt} sheets still have unclear answers in the OMR app. Settle them there and download the Excel again, or the marks may be low.`, `OMR ऐप में ${doubt} शीट के कुछ जवाब अभी साफ़ नहीं हैं। वहाँ ठीक करके Excel फिर डाउनलोड करें, वरना अंक कम हो सकते हैं।`)}</p>}
      {roster.same && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-soft px-4 py-3"><span>{fresh ? t('A second test will be made.', 'दूसरा टेस्ट बनेगा।') : <>{t('This test is already in the app', 'यह टेस्ट ऐप में पहले से है')}: <b>{roster.same.name}</b>. {roster.same.publishedAt ? t('Its result is out, so students will see the new marks at once.', 'इसका रिज़ल्ट निकल चुका है, इसलिए छात्रों को नए अंक तुरंत दिखेंगे।') : t('Its marks will be filled.', 'उसी में अंक भरे जाएँगे।')}</>}</span><Button onClick={() => setFresh(!fresh)}>{fresh ? t('Use the old one', 'पुराने में भरें') : t('Make a new test', 'नया टेस्ट बनाएँ')}</Button></div>}
      {same && same.outOf !== outOf && <p role="alert" className="font-medium text-bad">{t(`That test is out of ${same.outOf}, this file is out of ${outOf}. Edit the test first, or make a new one.`, `वह टेस्ट ${same.outOf} अंक का है, यह फ़ाइल ${outOf} की है। पहले टेस्ट बदलें, या नया बनाएँ।`)}</p>}
      <div className="flex flex-wrap items-center gap-3"><Button kind="main" busy={s.busy} disabled={open.length > 0 || (!!same && same.outOf !== outOf) || !pick.some(p => typeof p === 'number')} onClick={save}>{t('Save marks', 'अंक सेव करें')}</Button>{open.length > 0 && <span className="text-mut">{t(`First settle ${open.length} names above.`, `पहले ऊपर के ${open.length} नाम तय करें।`)}</span>}</div></Section></>
}

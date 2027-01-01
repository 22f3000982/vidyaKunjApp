import { useState } from 'react'
import { cashForm, errorsOf } from '../../shared/rules.ts'
import { api, useData } from '../api.ts'
import { day as dayName, rs, useT } from '../lang.tsx'
import { Bones, Button, cx, Dialog, Failed, Field, Form, Section, Tag, useSave, useToast } from '../ui/kit.tsx'

type Count = { expected: number; counted: number; handed: number; by: string }
type Box = { day: string; from: string; opening: number | null; in: number; out: number; late: number; locked: boolean; done: (Count & { opening: number; remark: string; at: string }) | null; old: (Count & { day: string; note: string })[] }
/** Green when it is right, red when money is short, yellow when there is too much. */
function Off({ n }: { n: number }) { const t = useT(); return n ? <Tag tone={n < 0 ? 'bad' : 'warn'}>{n < 0 ? t(`${rs(-n)} short`, `${rs(-n)} कम`) : t(`${rs(n)} extra`, `${rs(n)} ज़्यादा`)}</Tag> : <Tag tone="ok">{t('Exactly right', 'बिल्कुल सही')}</Tag> }
const isNum = (v: string) => /^\d+$/.test(v.trim())

/** Does the cash in the box match the app? Counted once in the evening. */
export function CashBox({ day }: { day: string }) {
  const t = useT(), d = useData<Box>('/money/cash?day=' + day), [open, setOpen] = useState(false), x = d.data
  const should = x ? (x.opening ?? x.done?.opening ?? 0) + x.in - x.out + x.late : 0, moved = !!x?.done && x.done.expected !== should
  return <Section title={t('Evening cash count', 'शाम का नकद मिलान')}>{d.error ? <Failed error={d.error} retry={d.reload} /> : !x ? <Bones rows={2} /> : <div className="grid max-w-xl gap-4">
    {x.done ? <div className="grid gap-1"><div className="flex flex-wrap items-center gap-3"><b className="text-lg">{t('Counted', 'गिना')} {rs(x.done.counted)}</b><Off n={x.done.counted - x.done.expected} /></div><p className="text-sm text-mut">{[t(`Should be ${rs(x.done.expected)}`, `होना चाहिए ${rs(x.done.expected)}`), x.done.handed > 0 && t(`${rs(x.done.handed)} handed over`, `${rs(x.done.handed)} दे दिए`), x.done.by, x.done.remark].filter(Boolean).join(' · ')}</p></div>
      : <p>{t('By the app there should be', 'ऐप के हिसाब से नकद होना चाहिए')} <b className="text-lg tabular-nums">{rs(should)}</b></p>}
    {moved && <p className="rounded-xl bg-warnb px-4 py-3 font-medium text-warn">{t(`A cash entry changed after this count. Now it should be ${rs(should)}.`, `इस मिलान के बाद नकद की कोई एंट्री बदली है। अब ${rs(should)} होना चाहिए।`)}{!x.locked && ` ${t('Count again.', 'फिर से मिलाएँ।')}`}</p>}
    {!x.locked && <div><Button kind={x.done && !moved ? 'plain' : 'main'} onClick={() => setOpen(true)}>{x.done ? t('Count again', 'फिर से मिलाएँ') : t('Count the cash', 'नकद मिलाएँ')}</Button></div>}
    {x.old.length > 0 && <details><summary className="min-h-11 cursor-pointer content-center font-semibold text-blue">{t('Earlier counts', 'पिछले मिलान')}</summary><ul className="divide-y divide-line border-y border-line">{x.old.map(o => <li key={o.day} className="flex flex-wrap items-center justify-between gap-2 py-2.5"><span><b>{dayName(o.day)}</b><span className="block text-sm text-mut">{[`${t('Counted', 'गिना')} ${rs(o.counted)}`, o.by, o.note].filter(Boolean).join(' · ')}</span></span><Off n={o.counted - o.expected} /></li>)}</ul></details>}
    {open && <CountDialog x={x} onClose={() => setOpen(false)} onDone={d.reload} />}</div>}</Section>
}
function CountDialog({ x, onClose, onDone }: { x: Box; onClose: () => void; onDone: () => void }) {
  const t = useT(), toast = useToast(), s = useSave(), [f, set] = useState({ opening: x.opening === null ? String(x.done?.opening ?? '') : '', counted: '', handed: '', note: '' }), up = (k: keyof typeof f) => (v: string) => { s.clear(k); set(o => ({ ...o, [k]: v })) }
  const start = x.opening ?? (isNum(f.opening) ? +f.opening : 0), should = start + x.in - x.out + x.late, off = isNum(f.counted) ? +f.counted - should : null
  const line = (name: string, n: number, sign = '') => <div className="flex justify-between gap-4 py-2"><span>{name}</span><b className="flex-none whitespace-nowrap tabular-nums">{sign}{rs(n)}</b></div>
  const save = async () => { const r = cashForm.safeParse({ ...f, day: x.day }); if (!r.success) return s.fail(errorsOf(r.error)); if (await s.run(() => api('/money/cash', 'POST', r.data))) { toast(t('Count saved', 'मिलान सेव हुआ')); onDone(); onClose() } }
  return <Dialog title={`${t('Count the cash', 'नकद मिलाएँ')} · ${dayName(x.day)}`} dirty={!!f.counted && !s.busy} onClose={onClose}><Form save={s} onSubmit={save} submit={t('Save the count', 'मिलान सेव करें')}>
    {x.opening === null && <Field label={t('Cash already in the box this morning (₹)', 'सुबह से दराज़ में पहले से कितना था (₹)')} inputMode="numeric" value={f.opening} error={s.errors.opening} onChange={up('opening')} hint={t('Asked only the first time. Leave empty if none.', 'सिर्फ़ पहली बार पूछा जाता है। कुछ नहीं था तो खाली छोड़ें।')} />}
    <div className="divide-y divide-line border-y border-line">{line(x.opening === null ? t('In the box this morning', 'सुबह दराज़ में') : t('Left in the box from last time', 'पिछली बार दराज़ में बचा'), start)}{line(x.from === x.day ? t('Fees in cash today', 'इस दिन की नकद फीस') : t(`Fees in cash since ${dayName(x.from)}`, `${dayName(x.from)} से नकद फीस`), x.in, '+ ')}{line(t('Spent in cash (expenses, salary)', 'नकद खर्च और वेतन'), x.out, '− ')}{x.late !== 0 && line(t('Entries changed for older days', 'पुरानी तारीख की बदली एंट्री'), Math.abs(x.late), x.late < 0 ? '− ' : '+ ')}<div className="flex justify-between gap-4 py-2.5 text-lg font-bold"><span>{t('There should be', 'इतना होना चाहिए')}</span><span className="tabular-nums">{rs(should)}</span></div></div>
    <Field must autoFocus label={t('How much did you count? (₹)', 'गिनने पर कितना निकला? (₹)')} inputMode="numeric" value={f.counted} error={s.errors.counted} onChange={up('counted')} />
    {off !== null && <div aria-live="polite" className={cx('pop flex items-center justify-between gap-3 rounded-xl px-4 py-3 font-semibold', !off ? 'bg-okb text-ok' : off < 0 ? 'bg-badb text-bad' : 'bg-warnb text-warn')}><span>{!off ? t('It matches', 'मिलान सही है') : t('It does not match. Count once more, or write the reason below', 'मेल नहीं खाया। एक बार फिर गिनें, या नीचे कारण लिखें')}</span><span className="flex-none"><Off n={off} /></span></div>}
    <Field label={t('Handed over or taken to the bank (₹)', 'इसमें से कितना दे दिया या बैंक में डाला (₹)')} inputMode="numeric" value={f.handed} error={s.errors.handed} onChange={up('handed')} hint={isNum(f.counted) && +(f.handed || 0) <= +f.counted ? `${t('Stays in the box for tomorrow', 'कल के लिए दराज़ में रहेगा')}: ${rs(+f.counted - +(f.handed || 0))}` : undefined} />
    <Field label={t('Note', 'नोट')} value={f.note} error={s.errors.note} onChange={up('note')} /></Form></Dialog>
}

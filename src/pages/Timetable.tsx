import { useState } from 'react'
import { COACHING } from '../../shared/coaching.ts'
import { errorsOf, lessonForm, today } from '../../shared/rules.ts'
import { api, useData } from '../api.ts'
import { useT } from '../lang.tsx'
import type { Batch, Lesson } from '../types.ts'
import { Bones, Button, Chips, Confirm, cx, Dialog, Empty, Failed, Field, Form, Head, Select, useSave, useToast } from '../ui/kit.tsx'
import { Print } from '../ui/print.tsx'

const DAYS = [['Mon', 'सोम'], ['Tue', 'मंगल'], ['Wed', 'बुध'], ['Thu', 'गुरु'], ['Fri', 'शुक्र'], ['Sat', 'शनि'], ['Sun', 'रवि']] as const
export const weekday = () => (new Date(today() + 'T00:00:00Z').getUTCDay() + 6) % 7 + 1
/** 16:30 is shown as 4:30 pm. */
export const clock = (v: string) => { const h = +v.slice(0, 2); return `${h % 12 || 12}:${v.slice(3)} ${h < 12 ? 'am' : 'pm'}` }
export const Slot = ({ l, who }: { l: Lesson; who: 'teacher' | 'batch' | 'both' }) => <><b className="block break-words">{l.subject}</b><span className="block text-sm tabular-nums">{clock(l.startsAt)} – {clock(l.endsAt)}</span><span className="block text-sm break-words text-mut">{[who !== 'teacher' && l.code, who !== 'batch' && l.teacher, l.room && `Room ${l.room}`].filter(Boolean).join(' · ')}</span></>

/** A week: seven columns on a computer, one day at a time on a phone. */
function Week({ list, who, onPick }: { list: Lesson[]; who: 'teacher' | 'batch' | 'both'; onPick?: (l: Lesson) => void }) {
  const t = useT(), [d, setD] = useState(String(weekday())), last = list.some(l => l.day === 7) ? 7 : 6, item = (l: Lesson) => <li key={l.id}>{onPick ? <button type="button" onClick={() => onPick(l)} className="w-full rounded-lg border border-line px-3 py-2 text-start hover:bg-soft"><Slot l={l} who={who} /></button> : <div className="rounded-lg border border-line px-3 py-2"><Slot l={l} who={who} /></div>}</li>, none = <li className="py-2 text-sm text-mut">{t('No class', 'कोई क्लास नहीं')}</li>
  const day = (n: number) => { const l = list.filter(x => x.day === n); return l.length ? l.map(item) : none }
  return <><div className={cx('hidden gap-3 lg:grid', last === 7 ? 'grid-cols-7' : 'grid-cols-6')}>{DAYS.slice(0, last).map(([en, hi], i) => <section key={en}><h2 className={cx('mb-2 border-b-2 pb-1 text-base', i + 1 === weekday() ? 'border-btn text-blue' : 'border-line')}>{t(en, hi)}</h2><ul className="grid gap-2">{day(i + 1)}</ul></section>)}</div>
    <div className="grid gap-4 lg:hidden"><Chips value={d} onChange={setD} items={DAYS.map(([en, hi], i) => [String(i + 1), t(en, hi)] as [string, string])} /><ul className="grid gap-2">{day(+d)}</ul></div></>
}
function WeekPaper({ list, title, who, onDone }: { list: Lesson[]; title: string; who: 'teacher' | 'batch' | 'both'; onDone: () => void }) {
  const t = useT(), last = list.some(l => l.day === 7) ? 7 : 6
  return <Print paper="a4wide" title={`Timetable ${title}`} onDone={onDone}><div className="grid gap-3"><b className="text-center text-xl">{COACHING.name} · {t('Timetable', 'टाइमटेबल')} · {title}</b><table className="w-full table-fixed border-collapse"><thead><tr>{DAYS.slice(0, last).map(([en, hi]) => <th key={en} className="border border-neutral-500 p-1.5">{t(en, hi)}</th>)}</tr></thead><tbody><tr>{DAYS.slice(0, last).map(([en], i) => <td key={en} className="border border-neutral-500 p-1.5 align-top">{list.filter(l => l.day === i + 1).map(l => <div key={l.id} className="mb-2.5 break-inside-avoid"><Slot l={l} who={who} /></div>)}</td>)}</tr></tbody></table></div></Print>
}

/** Teachers and students read their own week. */
export function MyWeek({ who }: { who: 'both' | 'batch' }) {
  const t = useT(), d = useData<Lesson[]>('/timetable'), [out, setOut] = useState(false)
  return <><Head title={t('Timetable', 'टाइमटेबल')}><Button disabled={!d.data?.length} onClick={() => setOut(true)}>{t('Print or save as PDF', 'छापें या PDF बनाएँ')}</Button></Head>{d.error ? <Failed error={d.error} retry={d.reload} /> : !d.data ? <Bones /> : d.data.length ? <Week list={d.data} who={who} /> : <Empty>{t('No classes yet. The office will add them.', 'अभी कोई क्लास नहीं। कार्यालय जोड़ेगा।')}</Empty>}{out && d.data && <WeekPaper list={d.data} title="" who={who} onDone={() => setOut(false)} />}</>
}
/** Today's classes, for a home page. */
export function TodayClasses({ who }: { who: 'both' | 'batch' }) {
  const t = useT(), d = useData<Lesson[]>('/timetable'), list = d.data?.filter(l => l.day === weekday())
  if (!d.data?.length) return null
  return <section className="grid gap-3"><h2>{t("Today's classes", 'आज की क्लास')}</h2>{list!.length ? <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{list!.map(l => <li key={l.id} className="rounded-lg border border-line px-4 py-3"><Slot l={l} who={who} /></li>)}</ul> : <p className="text-mut">{t('No class today.', 'आज कोई क्लास नहीं।')}</p>}</section>
}

/** The office makes the week. */
export function Timetable() {
  const t = useT(), d = useData<Lesson[]>('/timetable'), b = useData<Batch[]>('/batches'), [pick, setPick] = useState(''), [open, setOpen] = useState<Lesson | 'new' | null>(null), [out, setOut] = useState(false), batches = (b.data ?? []).filter(x => x.active)
  const teachers = [...new Map(batches.flatMap(x => x.subjects).filter(s => s.teacherId).map(s => [s.teacherId!, s.teacher!])).entries()], key = pick || (batches[0] ? 'b' + batches[0].id : ''), byBatch = key[0] === 'b', n = +key.slice(1), list = (d.data ?? []).filter(l => byBatch ? l.batchId === n : l.teacherId === n), title = byBatch ? batches.find(x => x.id === n)?.code ?? '' : teachers.find(x => x[0] === n)?.[1] ?? ''
  // Changing a batch's teacher can bring two classes together, so it is checked here too.
  const clash = (d.data ?? []).flatMap((l, i, a) => a.slice(i + 1).filter(m => m.day === l.day && l.teacherId && m.teacherId === l.teacherId && m.startsAt < l.endsAt && m.endsAt > l.startsAt).map(m => t(`${l.teacher}: ${l.code} and ${m.code} on ${DAYS[l.day - 1][0]}, ${clock(m.startsAt)}`, `${l.teacher}: ${DAYS[l.day - 1][1]}, ${clock(m.startsAt)} पर ${l.code} और ${m.code}`)))
  return <><Head title={t('Timetable', 'टाइमटेबल')}><Button disabled={!list.length} onClick={() => setOut(true)}>{t('Print', 'छापें')}</Button><Button kind="main" disabled={!batches.length} onClick={() => setOpen('new')}>{t('Add class', 'क्लास जोड़ें')}</Button></Head>
    {clash.length > 0 && <div role="alert" className="rounded-xl bg-warnb px-4 py-3 text-warn"><b>{t('One teacher has two classes at the same time:', 'एक शिक्षक की एक ही समय दो क्लास हैं:')}</b><ul>{clash.map(c => <li key={c}>{c}</li>)}</ul></div>}
    {d.error || b.error ? <Failed error={(d.error ?? b.error)!} retry={() => { d.reload(); b.reload() }} /> : !d.data || !b.data ? <Bones /> : !batches.length ? <Empty>{t('Add a batch first.', 'पहले बैच जोड़ें।')}</Empty> : <><Select className="max-w-xs" label={t('Show', 'किसका देखें')} value={key} onChange={setPick} items={[...batches.map(x => ['b' + x.id, x.code] as [string, string]), ...teachers.map(([id, name]) => ['t' + id, name] as [string, string])]} />
      {list.length ? <Week key={key} list={list} who={byBatch ? 'teacher' : 'batch'} onPick={setOpen} /> : <Empty action={<Button kind="main" onClick={() => setOpen('new')}>{t('Add class', 'क्लास जोड़ें')}</Button>}>{t(`${title} has no classes yet.`, `${title} की अभी कोई क्लास नहीं।`)}</Empty>}</>}
    {open && <LessonForm batches={batches} old={open === 'new' ? undefined : open} first={byBatch ? n : batches[0].id} onClose={() => setOpen(null)} onDone={d.reload} />}{out && <WeekPaper list={list} title={title} who={byBatch ? 'teacher' : 'batch'} onDone={() => setOut(false)} />}</>
}
function LessonForm({ batches, old, first, onClose, onDone }: { batches: Batch[]; old?: Lesson; first: number; onClose: () => void; onDone: () => void }) {
  const t = useT(), toast = useToast(), s = useSave(), [f, set] = useState({ batchId: String(old?.batchId ?? first), subject: old?.subject ?? '', startsAt: old?.startsAt ?? '', endsAt: old?.endsAt ?? '', room: old?.room ?? '' }), [days, setDays] = useState<number[]>(old ? [old.day] : []), [gone, setGone] = useState(false), e = s.errors, up = (k: keyof typeof f) => (v: string) => { s.clear(k); set(o => ({ ...o, [k]: v })) }
  const subs = batches.find(b => String(b.id) === f.batchId)?.subjects ?? [], [typing, setTyping] = useState(!!old && !subs.some(x => x.subject === old.subject)), who = subs.find(x => x.subject.toLowerCase() === f.subject.trim().toLowerCase())
  if (gone && old) return <Confirm bad title={t('Remove this class?', 'यह क्लास हटाएँ?')} text={`${old.code}, ${old.subject}, ${t(...(DAYS[old.day - 1] as unknown as [string, string]))}, ${clock(old.startsAt)}`} yes={t('Remove', 'हटाएँ')} onYes={async () => { await api('/timetable/' + old.id, 'DELETE'); toast(t('Class removed', 'क्लास हटाई')); onDone() }} onClose={onClose} />
  const save = async () => { const r = lessonForm.safeParse({ ...f, days }); if (!r.success) return s.fail(errorsOf(r.error)); if (await s.run(() => api('/timetable' + (old ? '/' + old.id : ''), old ? 'PUT' : 'POST', r.data))) { toast(t('Saved', 'सेव हुआ')); onDone(); onClose() } }
  return <Dialog title={old ? t('Change class', 'क्लास बदलें') : t('Add class', 'क्लास जोड़ें')} onClose={onClose}><Form save={s} onSubmit={save} submit={t('Save', 'सेव करें')}>
    <Select must label={t('Batch', 'बैच')} value={f.batchId} error={e.batchId} onChange={v => { set({ ...f, batchId: v, subject: '' }); setTyping(false) }} items={batches.map(b => [b.id, b.code] as [number, string])} />
    <div className="grid gap-1">{typing ? <Field must autoFocus={!old} label={t('Subject', 'विषय')} placeholder={t('Doubt class', 'डाउट क्लास')} value={f.subject} error={e.subject} onChange={up('subject')} /> : <Select must label={t('Subject', 'विषय')} value={f.subject} error={e.subject} onChange={v => v === '+' ? (setTyping(true), up('subject')('')) : up('subject')(v)} items={[['', t('Choose', 'चुनें')], ...subs.map(x => [x.subject, x.subject] as [string, string]), ['+', t('Something else', 'कुछ और')]]} />}{f.subject && !e.subject && <p className="text-sm text-mut">{who?.teacher ?? t('No teacher is set for this subject in this batch.', 'इस बैच में इस विषय का शिक्षक तय नहीं है।')}</p>}</div>
    <fieldset><legend className="mb-2 text-sm font-semibold">{old ? t('Day', 'दिन') : t('Days', 'दिन')}<span className="text-bad" aria-hidden> *</span></legend><div className="flex flex-wrap gap-2">{DAYS.map(([en, hi], i) => { const on = days.includes(i + 1); return <button key={en} type="button" aria-pressed={on} onClick={() => { s.clear('days'); setDays(old ? [i + 1] : on ? days.filter(x => x !== i + 1) : [...days, i + 1]) }} className={cx('min-h-11 rounded-full border px-3.5 text-[15px] font-semibold', on ? 'border-btn bg-btn text-white' : 'border-line hover:bg-soft')}>{t(en, hi)}</button> })}</div>{e.days && <p role="alert" className="mt-1 text-sm font-medium text-bad">{t(e.days)}</p>}</fieldset>
    <div className="grid grid-cols-2 gap-3"><Field must label={t('Starts', 'शुरू')} type="time" value={f.startsAt} error={e.startsAt} onChange={v => { up('startsAt')(v); if (!f.endsAt && v) { const h = +v.slice(0, 2) + 1; if (h < 24) up('endsAt')(String(h).padStart(2, '0') + v.slice(2)) } }} /><Field must label={t('Ends', 'खत्म')} type="time" value={f.endsAt} error={e.endsAt} onChange={up('endsAt')} /></div>
    <Field label={t('Room', 'कमरा')} value={f.room} error={e.room} onChange={up('room')} />{old && <Button kind="bad" className="w-fit" onClick={() => setGone(true)}>{t('Remove this class', 'यह क्लास हटाएँ')}</Button>}</Form></Dialog>
}

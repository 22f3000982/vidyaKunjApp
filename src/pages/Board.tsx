// Notices for everyone, and the discipline register.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { errorsOf, INCIDENTS, incidentClose, incidentForm, noticeForm, today } from '../../shared/rules.ts'
import { api, useData } from '../api.ts'
import { day, useT } from '../lang.tsx'
import type { Batch, Incident, Notice, Page, Row } from '../types.ts'
import { Bones, Button, Chips, Confirm, cx, Dialog, Empty, Failed, Field, Form, Head, Section, Select, Tag, TextBox, useSave, useToast } from '../ui/kit.tsx'
import { Small } from './feeForms.tsx'
import { BatchPick, Pager, StudentList, useFilters } from './shared.tsx'

/** The newest notice this phone has shown, so later ones can say "New". */
const seen = () => { try { return +(localStorage.vkNotice ?? 0) } catch { return 0 } }
export function Notices({ office, student }: { office?: boolean; student?: boolean }) {
  const t = useT(), toast = useToast(), { p, put } = useFilters(), d = useData<Page<Notice>>('/notices?' + p), b = useData<Batch[]>(office ? '/batches' : null), [add, setAdd] = useState(false), [gone, setGone] = useState<Notice | null>(null), [was] = useState(seen), top = d.data?.rows[0]?.id ?? 0
  useEffect(() => { try { if (top > seen()) localStorage.vkNotice = String(top) } catch {} }, [top])
  return <><Head title={t('Notices', 'सूचनाएँ')}>{office && <Button kind="main" onClick={() => setAdd(true)}>{t('Send notice', 'सूचना भेजें')}</Button>}</Head>
    {d.error ? <Failed error={d.error} retry={d.reload} /> : !d.data ? <Bones /> : !d.data.rows.length ? <Empty>{t('No notice yet.', 'अभी कोई सूचना नहीं।')}</Empty> : <div className={cx('grid gap-4 transition-opacity', d.stale && 'opacity-50')}><ul className="divide-y divide-line border-y border-line">{d.data.rows.map(n => <li key={n.id} className="grid gap-1.5 py-4 sm:px-2"><span className="flex flex-wrap items-center gap-2"><b className="text-lg break-words">{n.title}</b>{!office && n.id > was && <Tag tone="warn">{t('New', 'नई')}</Tag>}</span><p className="max-w-[70ch] break-words whitespace-pre-line">{n.body}</p>
      <span className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm text-mut">{[day(n.createdAt), !student && (n.codes ?? t('Everyone', 'सभी')), n.by].filter(Boolean).join(' · ')}</span>{office && <span className="flex flex-wrap gap-2"><a href={`https://wa.me/?text=${encodeURIComponent(`*${n.title}*\n${n.body}`)}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center rounded-lg border border-line px-3 text-[15px] font-semibold hover:bg-soft">{t('Send on WhatsApp too', 'WhatsApp पर भी भेजें')}</a><Button kind="bad" onClick={() => setGone(n)}>{t('Remove', 'हटाएँ')}</Button></span>}</span></li>)}</ul><Pager d={d.data} put={put} /></div>}
    {student && <Discipline />}
    {add && b.data && <AddNotice batches={b.data.filter(x => x.active)} onClose={() => setAdd(false)} onDone={d.reload} />}
    {gone && <Confirm bad title={t('Remove this notice?', 'यह सूचना हटाएँ?')} text={`${gone.title}. ${t('Nobody will see it any more.', 'यह अब किसी को नहीं दिखेगी।')}`} yes={t('Remove', 'हटाएँ')} onClose={() => setGone(null)} onYes={async () => { await api('/notices/' + gone.id, 'DELETE'); toast(t('Removed', 'हटाई')); d.reload() }} />}</>
}
function AddNotice({ batches, onClose, onDone }: { batches: Batch[]; onClose: () => void; onDone: () => void }) {
  const t = useT(), toast = useToast(), s = useSave(), [f, set] = useState({ title: '', body: '' }), [who, setWho] = useState<'all' | 'some'>('all'), [ids, setIds] = useState<number[]>([]), e = s.errors
  return <Dialog title={t('Send notice', 'सूचना भेजें')} dirty={!!(f.title || f.body) && !s.busy} onClose={onClose}><Form save={s} submit={t('Send notice', 'सूचना भेजें')} onSubmit={async () => { const r = noticeForm.safeParse({ ...f, batchIds: who === 'all' ? [] : ids }), more: Record<string, string> = who === 'some' && !ids.length ? { batchIds: 'Choose a batch|बैच चुनें' } : {}; if (!r.success || Object.keys(more).length) return s.fail({ ...(r.success ? {} : errorsOf(r.error)), ...more }); if (await s.run(() => api('/notices', 'POST', r.data))) { toast(t('Notice sent', 'सूचना भेजी गई')); onDone(); onClose() } }}>
    <Field must autoFocus label={t('Title', 'शीर्षक')} value={f.title} error={e.title} onChange={v => { s.clear('title'); set({ ...f, title: v }) }} /><TextBox must label={t('Message', 'संदेश')} rows={5} value={f.body} error={e.body} onChange={v => { s.clear('body'); set({ ...f, body: v }) }} />
    <Chips value={who} onChange={v => { s.clear('batchIds'); setWho(v) }} items={[['all', t('Everyone', 'सभी')], ['some', t('Some batches', 'कुछ बैच')]]} />{who === 'some' && <BatchPick must batches={batches} ids={ids} error={e.batchIds} onChange={v => { s.clear('batchIds'); setIds(v) }} />}<p className="text-sm text-mut">{t('It shows inside the app when a student or teacher opens it. The phone does not ring.', 'यह ऐप खोलने पर दिखेगी। फ़ोन पर घंटी नहीं बजेगी।')}</p></Form></Dialog>
}
/** The newest notices, for the first page of students and teachers. */
export function Latest() {
  const t = useT(), d = useData<Page<Notice>>('/notices'), [was] = useState(seen), rows = d.data?.rows.slice(0, 2) ?? []
  return rows.length ? <Section title={t('Notices', 'सूचनाएँ')} side={<Link to="/notices" className="font-semibold text-blue">{t('See all', 'सब देखें')}</Link>}><ul className="divide-y divide-line border-y border-line">{rows.map(n => <li key={n.id}><Link to="/notices" className="block rounded-lg py-3 hover:bg-soft sm:px-2"><span className="flex items-center gap-2"><b className="min-w-0 truncate">{n.title}</b>{n.id > was && <Tag tone="warn">{t('New', 'नई')}</Tag>}</span><span className="line-clamp-2 text-[15px]">{n.body}</span><span className="block text-sm text-mut">{day(n.createdAt)}</span></Link></li>)}</ul></Section> : null
}

const useKind = () => { const t = useT(); return (k: string) => { const x = INCIDENTS.find(([en]) => en === k); return x ? t(...x) : k } }
function IncidentRows({ rows, who, close }: { rows: Incident[]; who?: boolean; close?: (r: Incident) => void }) {
  const t = useT(), kind = useKind()
  return <ul className="divide-y divide-line border-y border-line">{rows.map(r => <li key={r.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 py-3 sm:px-2"><span className="grid min-w-0 flex-1 basis-64 gap-1"><span className="flex flex-wrap items-center gap-x-2 gap-y-1"><b>{who ? `${r.who} · ${r.no}` : kind(r.category)}</b>{who && <Tag>{kind(r.category)}</Tag>}{r.state === 'settled' ? <Tag tone="ok">{t('Settled', 'सुलझ गया')}</Tag> : r.state === 'wrong' ? <Tag tone="bad">{t('Wrong entry', 'गलत एंट्री')}</Tag> : null}</span>
    <p className={cx('break-words whitespace-pre-line', r.state === 'wrong' && 'text-mut line-through')}>{r.body}</p>{r.action && <p className="text-[15px]"><b className="font-semibold">{t('Action', 'कार्रवाई')}:</b> {r.action}</p>}{r.closeNote && <p className="text-[15px] text-mut">{r.closeNote}</p>}<span className="text-sm text-mut">{[day(r.happenedOn), who && r.codes, r.by].filter(Boolean).join(' · ')}</span></span>{close && r.state === 'open' && <Button onClick={() => close(r)}>{t('Close', 'बंद करें')}</Button>}</li>)}</ul>
}
/** Every record the office, or this teacher, may see. */
export function Incidents({ office }: { office?: boolean }) {
  const t = useT(), { p, q, setQ, put } = useFilters(), d = useData<Page<Incident>>('/incidents?' + p), [add, setAdd] = useState(false), [end, setEnd] = useState<Incident | null>(null), any = p.toString() !== ''
  return <><Head title={t('Discipline', 'अनुशासन')} sub={t('Records are kept and never deleted. The student sees own records.', 'रिकॉर्ड हमेशा रहते हैं, मिटते नहीं। छात्र को अपने रिकॉर्ड दिखते हैं।')}><Button kind="main" onClick={() => setAdd(true)}>{t('Write a record', 'रिकॉर्ड लिखें')}</Button></Head>
    {(any || (d.data?.total ?? 0) > 0) && <div className="grid gap-3"><Chips value={p.get('show') ?? ''} onChange={v => put('show', v)} items={[['', t('All', 'सभी')], ['open', t('Open', 'खुले हुए')]]} /><Field label={t('Search', 'खोजें')} type="search" value={q} onChange={setQ} placeholder={t('Name or roll no.', 'नाम या रोल नं.')} /></div>}
    {d.error ? <Failed error={d.error} retry={d.reload} /> : !d.data ? <Bones /> : !d.data.rows.length ? <Empty>{any ? t('Nothing matches this.', 'ऐसा कुछ नहीं मिला।') : t('No records. That is good.', 'कोई रिकॉर्ड नहीं। अच्छी बात है।')}</Empty> : <div className={cx('grid gap-4 transition-opacity', d.stale && 'opacity-50')}><IncidentRows who rows={d.data.rows} close={office ? setEnd : undefined} /><Pager d={d.data} put={put} /></div>}
    {add && <AddIncident onClose={() => setAdd(false)} onDone={d.reload} />}{end && <CloseIncident x={end} onClose={() => setEnd(null)} onDone={d.reload} />}</>
}
function CloseIncident({ x, onClose, onDone }: { x: Incident; onClose: () => void; onDone: () => void }) {
  const t = useT()
  return <Small title={`${x.who} · ${day(x.happenedOn)}`} submit={t('Close record', 'रिकॉर्ड बंद करें')} first={{ state: 'settled', note: '' }} check={f => incidentClose.safeParse(f)} send={f => api(`/incidents/${x.id}/close`, 'POST', f)} onClose={onClose} onDone={onDone}>{(f, up, e) => <><Chips value={f.state} onChange={up('state')} items={[['settled', t('Settled', 'सुलझ गया')], ['wrong', t('Entered by mistake', 'गलती से लिखा गया')]]} /><p>{f.state === 'wrong' ? t('The student stops seeing it. The office still does.', 'छात्र को दिखना बंद होगा, कार्यालय को दिखता रहेगा।') : t('The record stays, marked as settled.', 'रिकॉर्ड रहेगा, "सुलझ गया" लिखा होगा।')}</p><Field must={f.state === 'wrong'} label={f.state === 'wrong' ? t('Reason', 'कारण') : t('Note', 'नोट')} value={f.note} error={e.note} onChange={up('note')} /></>}</Small>
}
function AddIncident({ one, onClose, onDone }: { one?: { id: number; name: string }; onClose: () => void; onDone: () => void }) {
  const t = useT(), toast = useToast(), s = useSave(), [who, setWho] = useState(one ?? null), [q, setQ] = useState(''), [term, setTerm] = useState(''), l = useData<Page<Row>>(!who && term.trim() ? '/students?q=' + encodeURIComponent(term) : null), [f, set] = useState({ happenedOn: today(), category: 'Misconduct', body: '', action: '' }), e = s.errors, up = (k: keyof typeof f) => (v: string) => { s.clear(k); set(o => ({ ...o, [k]: v })) }
  useEffect(() => { const x = setTimeout(() => setTerm(q), 250); return () => clearTimeout(x) }, [q])
  return <Dialog title={t('Discipline record', 'अनुशासन का रिकॉर्ड')} dirty={!!f.body && !s.busy} onClose={onClose}>{!who ? <div className="grid gap-4"><Field autoFocus label={t('Which student', 'कौन सा छात्र')} type="search" value={q} onChange={setQ} placeholder={t('Name or roll no.', 'नाम या रोल नं.')} />{l.error ? <Failed error={l.error} retry={l.reload} /> : term.trim() && (!l.data ? <Bones rows={3} /> : l.data.rows.length ? <StudentList rows={l.data.rows.slice(0, 6)} onPick={id => setWho({ id, name: l.data!.rows.find(r => r.id === id)!.name })} /> : <p>{t('No student matches this.', 'ऐसा कोई छात्र नहीं मिला।')}</p>)}</div>
    : <Form save={s} submit={t('Save record', 'रिकॉर्ड सेव करें')} onSubmit={async () => { const r = incidentForm.safeParse({ ...f, studentId: who.id }); if (!r.success) return s.fail(errorsOf(r.error)); if (await s.run(() => api('/incidents', 'POST', r.data))) { toast(t('Record saved', 'रिकॉर्ड सेव हुआ')); onDone(); onClose() } }}>
      <p className="flex flex-wrap items-center justify-between gap-2"><b className="text-lg">{who.name}</b>{!one && <Button onClick={() => setWho(null)}>{t('Another student', 'दूसरा छात्र')}</Button>}</p><div className="grid grid-cols-2 gap-3"><Select label={t('What kind', 'किस तरह का')} value={f.category} onChange={up('category')} items={INCIDENTS.map(x => [x[0], t(...x)] as [string, string])} /><Field must label={t('Date', 'तारीख')} type="date" max={today()} value={f.happenedOn} error={e.happenedOn} onChange={up('happenedOn')} /></div>
      <TextBox must label={t('What happened', 'क्या हुआ')} rows={4} value={f.body} error={e.body} onChange={up('body')} /><Field label={t('What was done', 'क्या कार्रवाई हुई')} placeholder={t('Parents called', 'अभिभावक को बुलाया')} value={f.action} error={e.action} onChange={up('action')} /><p className="text-sm text-mut">{t('The student can read this. It cannot be edited later.', 'छात्र इसे पढ़ सकेगा। बाद में इसे बदला नहीं जा सकता।')}</p></Form>}</Dialog>
}
/** One student's records: on the student's own page, and for the student. */
export function Discipline({ of, office }: { of?: { id: number; name: string }; office?: boolean }) {
  const t = useT(), d = useData<Page<Incident>>('/incidents' + (of ? '?student=' + of.id : '')), [add, setAdd] = useState(false), [end, setEnd] = useState<Incident | null>(null)
  if (!of && !d.data?.rows.length) return null
  return <Section title={t('Discipline', 'अनुशासन')} side={of && <Button onClick={() => setAdd(true)}>{t('Write a record', 'रिकॉर्ड लिखें')}</Button>}>{d.error ? <Failed error={d.error} retry={d.reload} /> : !d.data ? <Bones rows={2} /> : d.data.rows.length ? <><IncidentRows rows={d.data.rows} close={office ? setEnd : undefined} />{d.data.total > d.data.rows.length && <Link to="/discipline" className="font-semibold text-blue">{t('See all', 'सब देखें')}</Link>}</> : <p className="text-mut">{t('No records.', 'कोई रिकॉर्ड नहीं।')}</p>}
    {add && of && <AddIncident one={of} onClose={() => setAdd(false)} onDone={d.reload} />}{end && <CloseIncident x={end} onClose={() => setEnd(null)} onDone={d.reload} />}</Section>
}

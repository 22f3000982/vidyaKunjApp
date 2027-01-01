import { useState } from 'react'
import { Link, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { errorsOf, mySelf, nameError, titleCase, today } from '../../shared/rules.ts'
import { api, useData } from '../api.ts'
import { day, rs, useT } from '../lang.tsx'
import type { Account, Charge, Enrol, MyResult, Payment, Report, Student } from '../types.ts'
import { Bones, Button, Chips, cx, Dialog, Empty, Face, Facts, Failed, Field, Form, Head, Section, Stat, Tag, useSave, useToast } from '../ui/kit.tsx'
import { PhotoDialog } from '../ui/files.tsx'
import { DueLine, left, monthName, owing, ReceiptDialog, slipNo, Statement, useChargeName, useLate, useMethod } from './money.tsx'
import { cards, mk, pct, Performance, ReportPaper, useRank } from './results.tsx'
import { Latest, Notices } from './Board.tsx'
import { CardDialog } from './IdCard.tsx'
import { Notes } from './Notes.tsx'
import { OnlineNow, OnlineTest, OnlineTests } from './Online.tsx'
import { Coming } from './shared.tsx'
import { MyWeek, TodayClasses } from './Timetable.tsx'
import { EmailField, MobileField, History, Lost, Progress } from './shared.tsx'

type My = { student: Student; batches: Enrol[] }
/** What a student sees: only their own record. */
export default function Mine({ active }: { active: boolean }) {
  const d = useData<My>('/my')
  if (d.error) return <Failed error={d.error} retry={d.reload} />
  if (!d.data) return <Bones />
  return <Routes><Route index element={<Home d={d.data} active={active} />} /><Route path="fees" element={<MyFees />} /><Route path="results" element={<MyResults />} /><Route path="results/:id" element={<OneResult />} /><Route path="timetable" element={<MyWeek who="both" />} />{active && <><Route path="online" element={<OnlineTests />} /><Route path="notes" element={<Notes student />} /></>}<Route path="online/:id" element={<OnlineTest />} /><Route path="notices" element={<Notices student />} /><Route path="profile" element={<Profile d={d.data} active={active} reload={d.reload} />} /><Route path="*" element={<Lost />} /></Routes>
}
/** Answers three things at a glance: what is left, what is paid, and when it was paid. */
function MyFees() {
  const t = useT(), name = useChargeName(), how = useMethod(), late = useLate(), d = useData<Account>('/my/fees'), [show, setShow] = useState<'all' | 'paid' | 'open'>('all'), [open, setOpen] = useState<Payment | 'all' | null>(null), [fee, setFee] = useState<Charge | null>(null), a = d.data
  if (d.error) return <Failed error={d.error} retry={d.reload} />
  if (!a) return <Bones />
  const now = today(), due = owing(a), pays = a.payments.filter(p => !p.cancelledAt && p.amount > 0), of = (c: Charge) => a.payments.filter(p => !p.cancelledAt && p.lines.some(l => l.chargeId === c.id)), paidOn = (c: Charge) => of(c).find(p => p.amount > 0)?.paidOn
  const soon = [...a.charges.filter(c => left(c) > 0 && c.dueOn > now).map(c => ({ name: name(c), amount: left(c), dueOn: c.dueOn })), ...a.ahead.map(m => ({ name: monthName(m.month), amount: m.amount, dueOn: m.dueOn }))].sort((x, y) => x.dueOn < y.dueOn ? -1 : 1)[0]
  const done = a.charges.filter(c => left(c) === 0), unpaid = a.charges.filter(c => left(c) > 0), list = [...(show === 'paid' ? done : show === 'open' ? unpaid : a.charges)].reverse()
  const tag = (c: Charge) => left(c) > 0 ? c.dueOn < now ? <Tag tone="bad">{c.paid ? t('Part paid', 'कुछ जमा') : t('Overdue', 'बाकी')}</Tag> : c.dueOn === now ? <Tag tone="warn">{t('Due today', 'आज')}</Tag> : <Tag>{t('Upcoming', 'आगे')}</Tag> : c.paid ? <Tag tone="ok">{t('Paid', 'जमा')}</Tag> : <Tag>{c.amount ? t('Let off', 'माफ़') : t('No fee', 'फीस नहीं')}</Tag>
  return <><Head title={t('My fees', 'मेरी फीस')} sub={a.plan && `${t('Session', 'सत्र')} ${a.plan.session}`}><Button onClick={() => setOpen('all')}>{t('Download fee statement', 'फीस का पूरा हिसाब')}</Button></Head>
    <div className="grid grid-cols-2 gap-x-4 border-y border-line sm:grid-cols-4"><Stat n={<span className={a.due ? 'text-bad' : 'text-ok'}>{rs(a.due)}</span>} label={t('Outstanding', 'बकाया')} /><Stat n={rs(a.paid)} label={t('Total paid', 'कुल जमा')} />{a.plan && <Stat n={rs(a.plan.amount)} label={a.plan.type === 'month' ? t('Monthly fee', 'महीने की फीस') : t('Fee for the year', 'साल की फीस')} />}<Stat n={pays.length} label={t('Payments', 'भुगतान')} /></div>
    <Section title={t('Current due', 'अभी का बकाया')}>{due.length ? <div className="grid gap-3 rounded-2xl bg-badb px-5 py-4 text-bad">{due.map(c => <div key={c.id} className="flex items-baseline justify-between gap-4"><span><b>{name(c)}</b><span className="block text-sm">{t('Due date', 'आख़िरी तारीख')} {day(c.dueOn)} · <b>{late(c.dueOn)}</b></span></span><b className="text-xl tabular-nums">{rs(left(c))}</b></div>)}<p className="border-t border-current/25 pt-3 text-sm">{t('Pay at the office, in cash or by QR.', 'कार्यालय में नकद या QR से जमा करें।')}</p></div> : <p className="rounded-2xl bg-okb px-5 py-4 font-semibold text-ok">{t('Nothing is due. All paid.', 'कोई बकाया नहीं। सब जमा है।')}</p>}
      {soon && <p className="text-mut">{t('Next fee', 'अगली फीस')}: <b className="text-ink">{soon.name}, {rs(soon.amount)}</b>, {t('due', 'आख़िरी तारीख')} {day(soon.dueOn)}</p>}</Section>
    <Section title={t('Fee ledger', 'फीस का खाता')}><Chips value={show} onChange={setShow} items={[['all', t('All', 'सभी')], ['paid', `${t('Paid', 'जमा')} ${done.length}`], ['open', `${t('Pending', 'बाकी')} ${unpaid.length}`]]} />
      {list.length ? <ul className="divide-y divide-line border-y border-line">{list.map(c => <li key={c.id}><button type="button" onClick={() => setFee(c)} className="grid w-full grid-cols-[1fr_auto_84px_12px] items-center gap-3 rounded-lg py-3 text-start hover:bg-soft sm:px-2"><span><b>{name(c)}</b><span className="block text-sm text-mut">{left(c) === 0 && paidOn(c) ? `${t('Paid', 'जमा')} ${day(paidOn(c))}` : `${t('Due', 'तारीख')} ${day(c.dueOn)}`}</span></span><b className="tabular-nums">{rs(c.amount)}</b><span className="text-end">{tag(c)}</span><span aria-hidden className="text-xl text-blue">›</span></button></li>)}</ul> : <Empty>{t('Nothing here.', 'यहाँ कुछ नहीं।')}</Empty>}</Section>
    <Section title={t('Payment history', 'कब-कब जमा किया')}>{a.payments.length ? <ul className="divide-y divide-line border-y border-line">{a.payments.map(p => { const x = <><span className="min-w-0 flex-1"><b className={cx('text-lg tabular-nums', p.cancelledAt && 'line-through')}>{rs(Math.abs(p.amount))}</b><span className="block text-sm text-mut">{day(p.paidOn)} · {how(p.method)}{slipNo(p) && ` · ${t('Receipt', 'रसीद')} ${slipNo(p)}`}</span><span className="block text-[15px]">{p.lines.flatMap(l => { const c = a.charges.find(c => c.id === l.chargeId); return c ? [name(c)] : [] }).join(', ')}</span></span>{p.cancelledAt ? <Tag tone="bad">{t('Cancelled', 'रद्द')}</Tag> : p.amount < 0 ? <Tag>{t('Given back', 'लौटाया')}</Tag> : <Tag tone="ok">{t('Received', 'मिल गया')}</Tag>}</>
      return <li key={p.id}>{p.amount > 0 ? <button type="button" onClick={() => setOpen(p)} className="flex w-full items-center gap-3 rounded-lg py-3 text-start hover:bg-soft sm:px-2">{x}<span className="font-semibold whitespace-nowrap text-blue">{t('Receipt', 'रसीद')} ›</span></button> : <div className="flex items-center gap-3 py-3 sm:px-2">{x}</div>}</li> })}</ul> : <Empty>{t('No payment yet.', 'अभी कोई भुगतान नहीं।')}</Empty>}</Section>
    {fee && <Dialog title={name(fee)} onClose={() => setFee(null)}><div className="grid gap-5"><Facts rows={[[t('Fee', 'फीस'), rs(fee.amount)], ...(fee.waived ? [[t('Let off', 'माफ़'), rs(fee.waived)] as [string, string]] : []), [t('Paid', 'जमा'), rs(fee.paid)], [t('Left to pay', 'बाकी'), rs(left(fee))], [t('Due date', 'आख़िरी तारीख'), day(fee.dueOn)], [t('Status', 'स्थिति'), tag(fee)]]} />{of(fee).filter(p => p.amount > 0).map(p => <Button key={p.id} onClick={() => { setFee(null); setOpen(p) }}>{day(p.paidOn)} · {how(p.method)} · {t('Receipt', 'रसीद')} {slipNo(p)}</Button>)}</div></Dialog>}
    {open === 'all' ? <Statement a={a} onDone={() => setOpen(null)} /> : open && <ReceiptDialog a={a} p={open} onClose={() => setOpen(null)} />}</>
}
function MyResults() {
  const t = useT(), go = useNavigate(), d = useData<Report>('/my/results'), [out, setOut] = useState(false), c = d.data && cards(d.data)[0]
  if (d.error) return <Failed error={d.error} retry={d.reload} />
  if (!c) return <Bones />
  return <><Head title={t('My results', 'मेरे रिज़ल्ट')}><Button disabled={!c.lines.length} onClick={() => setOut(true)}>{t('Save as PDF', 'PDF बनाएँ')}</Button></Head><Performance lines={c.lines} onOpen={id => go('/results/' + id)} />{out && <ReportPaper list={[c]} title={`Test performance ${c.student.name}`} onDone={() => setOut(false)} />}</>
}
function OneResult() {
  const t = useT(), { id } = useParams(), rank = useRank(), d = useData<MyResult>('/my/results/' + id), x = d.data
  if (d.error) return d.error.status === 404 ? <Lost /> : <Failed error={d.error} retry={d.reload} />
  if (!x) return <Bones />
  return <><Link to="/results" className="-mb-4 w-fit font-semibold text-blue">← {t('My results', 'मेरे रिज़ल्ट')}</Link><Head title={x.name} sub={day(x.heldOn)} />
    <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 rounded-2xl bg-soft px-5 py-4"><span><b className="text-3xl tabular-nums">{x.marks === null ? t('Absent', 'अनुपस्थित') : mk(x.marks)}</b>{x.marks !== null && <b> / {x.outOf} · {pct(x.marks, x.outOf)}%</b>}</span>{x.rank !== null && <span>{t('Rank', 'रैंक')} <b>{rank(x.rank, x.takers)}</b></span>}</div>
    {x.papers.length > 1 && <Section title={t('Subjects', 'विषय')}><ul className="divide-y divide-line border-y border-line">{x.papers.map(p => <li key={p.subject} className="flex justify-between gap-3 py-2.5"><span>{p.subject}</span><b className="tabular-nums">{p.marks === null ? t('Absent', 'अनुपस्थित') : `${mk(p.marks)} / ${p.outOf}`}</b></li>)}</ul></Section>}
    <p>{t('Class average', 'क्लास का औसत')} <b className="tabular-nums">{mk(x.average)}</b> · {t('Highest', 'सबसे ज़्यादा')} <b className="tabular-nums">{mk(x.highest)}</b></p>
    {!!x.online && <Link to={'/online/' + id} className="w-fit font-semibold text-blue">{t('See my answers', 'मेरे उत्तर देखें')} ›</Link>}
    <Section title={t('Top 10', 'पहले 10')}><ol className="divide-y divide-line border-y border-line">{x.top.map((p, i) => <li key={i} className={cx('flex items-center gap-3 px-2 py-2.5', p.me && 'bg-soft font-bold')}><b className="w-8 tabular-nums">{p.rank}</b><span className="min-w-0 flex-1 truncate">{p.name}{p.me && ` (${t('me', 'मैं')})`}</span><b className="tabular-nums">{mk(p.marks)}</b></li>)}</ol></Section></>
}
function Home({ d, active }: { d: My; active: boolean }) {
  const t = useT(), fee = useData<Account>('/my/fees').data, s = d.student, now = d.batches.filter(b => !b.endOn)
  return <><div className="flex items-center gap-4 rounded-2xl bg-navy p-5 text-white sm:p-7"><Face big id={s.photo} name={s.name} /><div className="min-w-0"><p className="text-[#cfdcff]">{t('Hello', 'नमस्ते')}</p><h1 className="break-words">{s.name}</h1><p className="mt-1 text-[#cfdcff]">{t('Roll no.', 'रोल नं.')} {s.no}</p><p className="mt-2 text-lg font-bold">{now.map(b => b.code).join(' + ')}</p></div></div>
    {fee && <Link to="/fees" className="block"><DueLine a={fee} /></Link>}
    {active && s.missing.length > 0 && <div className="grid gap-4 rounded-2xl border border-line p-5"><Progress missing={s.missing} /><div><Link to="/profile" className="inline-flex min-h-11 items-center rounded-lg bg-btn px-4 font-semibold text-white">{t('Finish my profile', 'प्रोफ़ाइल पूरी करें')}</Link></div></div>}
    {active && <OnlineNow />}{active && <Latest />}{active && <TodayClasses who="both" />}{active && <Coming from="/my/coming" />}
    <Section title={t('My batch', 'मेरा बैच')}><History list={d.batches} /></Section></>
}
function Profile({ d, active, reload }: { d: My; active: boolean; reload: () => void }) {
  const t = useT(), s = d.student, [open, setOpen] = useState<'' | 'photo' | 'fill' | 'card'>('')
  return <><div className="flex flex-wrap items-center gap-5"><Face big id={s.photo} name={s.name} /><div className="grid min-w-0 flex-1 basis-64 gap-4"><Head title={s.name} sub={`${t('Roll no.', 'रोल नं.')} ${s.no}`} /><Progress missing={s.missing} />{active && <div className="flex flex-wrap gap-2"><Button kind={s.photo ? 'plain' : 'main'} onClick={() => setOpen('photo')}>{s.photo ? t('Change photo', 'फोटो बदलें') : t('Add photo', 'फोटो लगाएँ')}</Button><Button kind={s.photo && s.missing.length ? 'main' : 'plain'} onClick={() => setOpen('fill')}>{t('Fill my details', 'अपनी जानकारी भरें')}</Button><Button onClick={() => setOpen('card')}>{t('My ID card', 'मेरा ID कार्ड')}</Button></div>}</div></div>
    <Section title={t('I can change', 'मैं बदल सकता हूँ')}><Facts rows={[[t('My mobile', 'मेरा मोबाइल'), s.mobile2], [t('Email', 'ईमेल'), s.email], [t("Mother's name", 'माता का नाम'), s.mother], [t('School', 'स्कूल'), s.school], [t('Address', 'पता'), s.address]]} /></Section>
    <Section title={t('Only the office can change', 'सिर्फ़ कार्यालय बदल सकता है')}><Facts rows={[[t('Name', 'नाम'), s.name], [t("Father's name", 'पिता का नाम'), s.father], [t('Date of birth', 'जन्मतिथि'), day(s.dob)], [t("Parent's mobile", 'अभिभावक का मोबाइल'), s.mobile], [t('Aadhaar', 'आधार'), s.aadhaar]]} /></Section>
    {open === 'card' && <CardDialog from="/my/card" title={`ID card ${s.no}`} onClose={() => setOpen('')} />}{open === 'photo' && <PhotoDialog to="/my/photo" onDone={reload} onClose={() => setOpen('')} />}{open === 'fill' && <Fill s={s} onClose={() => setOpen('')} onDone={() => { setOpen(''); reload() }} />}</>
}
function Fill({ s, onClose, onDone }: { s: Student; onClose: () => void; onDone: () => void }) {
  const t = useT(), toast = useToast(), save = useSave(), [first] = useState({ mother: s.mother, school: s.school, mobile2: s.mobile2, email: s.email, address: s.address }), [f, set] = useState(first), e = save.errors, up = (k: keyof typeof f) => (v: string) => { save.clear(k); set(o => ({ ...o, [k]: v })) }
  return <Dialog title={t('Fill my details', 'अपनी जानकारी भरें')} dirty={JSON.stringify(f) !== JSON.stringify(first) && !save.busy} onClose={onClose}><Form save={save} submit={t('Save', 'सेव करें')} onSubmit={async () => { const r = mySelf.safeParse(f); if (!r.success) return save.fail(errorsOf(r.error)); if (await save.run(() => api('/my', 'PATCH', f))) { toast(t('Profile saved', 'प्रोफ़ाइल सेव हुई')); onDone() } }}>
    <Field label={t("Mother's name", 'माता का नाम')} value={f.mother} error={e.mother} check={nameError} onChange={up('mother')} onBlur={() => up('mother')(titleCase(f.mother))} /><Field label={t('School', 'स्कूल')} value={f.school} error={e.school} onChange={up('school')} /><Field label={t('Full address', 'पूरा पता')} value={f.address} error={e.address} autoComplete="street-address" onChange={up('address')} />
    <MobileField label={t('My mobile', 'मेरा मोबाइल')} value={f.mobile2} error={e.mobile2} onChange={up('mobile2')} /><EmailField value={f.email} error={e.email} onChange={up('email')} />
  </Form></Dialog>
}

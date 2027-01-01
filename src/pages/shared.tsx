import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { cleanMobile, digits, dobError, readDate, typeDate, gmailError, mobileError, suggestEmail } from '../../shared/rules.ts'
import { useData } from '../api.ts'
import { nameKey } from '../../shared/names.ts'
import { day, rs, useT } from '../lang.tsx'
import type { ComingTest, Enrol, Row } from '../types.ts'
import { Button, cx, Face, Field, initials, Tag } from '../ui/kit.tsx'

/** Date of birth typed as DDMMYYYY. The slashes come by themselves; the form gets 2011-05-15. */
export function BirthField({ value, error, onChange }: { value: string; error?: string; onChange: (v: string) => void }) {
  const t = useT(), [text, setText] = useState(() => typeDate(value))
  return <Field must label={t('Date of birth (DDMMYYYY)', 'जन्मतिथि (DDMMYYYY)')} inputMode="numeric" autoComplete="off" placeholder="15052011" count={8} value={text} error={error} check={v => { const n = digits(v).length; return n < 8 ? `${8 - n} digits missing. Write it like 15052011|${8 - n} अंक कम हैं। 15052011 जैसा लिखें` : !readDate(v) ? 'This date is not possible. Day, month, year|यह तारीख नहीं होती। दिन, महीना, साल' : dobError(readDate(v)!) }} onChange={v => { const x = typeDate(v); setText(x); onChange(readDate(x) ?? '') }} hint={readDate(text) && day(readDate(text))} />
}
/** Green is active, red is inactive. The word is there for people who cannot tell the colours apart. */
export function Dot({ on, word }: { on: boolean; word?: boolean }) { const t = useT(), l = on ? t('Active', 'Active') : t('Inactive', 'Inactive'); return <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><span role="img" aria-label={l} title={l} className={cx('inline-block size-2.5 flex-none rounded-full', on ? 'bg-[#16a34a]' : 'bg-[#dc2626]')} />{word && <span aria-hidden className={cx('text-sm font-semibold', on ? 'text-ok' : 'text-bad')}>{l}</span>}</span> }
export function Lost() { const t = useT(); return <div className="grid justify-items-start gap-4"><h1>{t('This page is not here', 'यह पेज नहीं है')}</h1><Link to="/" className="font-semibold text-blue">{t('Go to home', 'होम पर जाएँ')}</Link></div> }
export function StudentList({ rows, to = true, onPick }: { rows: Row[]; to?: boolean | string; onPick?: (id: number) => void }) {
  const t = useT()
  return <ul className="divide-y divide-line border-y border-line">{rows.map(r => { const x = <><Face id={r.photo} name={r.name} /><span className="min-w-0 flex-1"><b className="flex items-center gap-2"><Dot on={r.active} /><span className="truncate">{r.name}</span></b><span className="block truncate text-sm text-mut">{r.no}{r.father ? ` · ${r.father}` : ''}{r.booklet ? ` · ${r.booklet}` : ''}</span></span><span className="hidden w-32 tabular-nums sm:block">{r.mobile}</span><span className="flex max-w-[40%] flex-wrap justify-end gap-1.5">{r.batches.map(b => <Tag key={b.id}>{b.code}</Tag>)}{r.incomplete && <Tag tone="warn">{t('Incomplete', 'अधूरी')}</Tag>}</span></>
    return <li key={r.id}>{onPick ? <button type="button" onClick={() => onPick(r.id)} className="flex min-h-16 w-full items-center gap-3 rounded-lg py-2 text-start hover:bg-soft sm:px-2">{x}</button> : to ? <Link to={`/students/${r.id}${to === true ? '' : to}`} className="flex min-h-16 items-center gap-3 rounded-lg py-2 hover:bg-soft sm:px-2">{x}</Link> : <div className="flex min-h-16 items-center gap-3 py-2 sm:px-2">{x}<a href={'tel:+91' + r.mobile} className="font-semibold text-blue sm:hidden">{t('Call', 'कॉल')}</a></div>}</li> })}</ul>
}
/** Students to choose from when money is involved: nothing is cut off, and two with the same name cannot be mixed up. */
export function PickList({ rows, on = -1, onPick }: { rows: Row[]; on?: number; onPick: (r: Row) => void }) {
  const t = useT(), same = (r: Row) => rows.some(x => x.id !== r.id && nameKey(x.name) === nameKey(r.name))
  return <div className="grid gap-3">{rows.some(same) && <p className="rounded-xl bg-warnb px-4 py-3 font-semibold text-warn">{t("Some students have the same name. Check the father's name and roll number.", 'एक ही नाम के कई छात्र हैं। पिता का नाम और रोल नंबर मिला लें।')}</p>}
    <ul className="grid gap-2">{rows.map((r, i) => <li key={r.id}><button type="button" onClick={() => onPick(r)} className={cx('flex w-full items-center gap-3 rounded-xl border p-2.5 text-start hover:bg-soft', i === on ? 'border-btn bg-soft' : 'border-line')}>
      {r.photo ? <img src={`/api/files/${r.photo}`} alt="" className="h-16 w-[50px] flex-none rounded-lg bg-soft object-cover" /> : <span aria-hidden className="grid h-16 w-[50px] flex-none place-items-center rounded-lg bg-soft font-bold text-blue">{initials(r.name)}</span>}
      <span className="min-w-0 flex-1"><b className="block text-[17px] leading-tight break-words">{r.name}</b><span className={cx('block break-words', same(r) && 'font-semibold')}>{t('Father', 'पिता')}: {r.father}</span><span className="block text-sm text-mut">{t('Roll no.', 'रोल नं.')} {r.no} · {r.batches.map(b => b.code).join(' + ') || '–'}{!r.active && ` · ${t('Inactive', 'Inactive')}`}</span></span>
      {r.due !== undefined && <span className="flex-none text-end">{r.due > 0 ? <><b className="block text-bad tabular-nums">{rs(r.due)}</b><span className="block text-sm text-mut">{t('due', 'बाकी')}</span></> : <span className="text-sm font-semibold text-ok">{t('No dues', 'बकाया नहीं')}</span>}</span>}</button></li>)}</ul></div>
}
/** Nothing matched exactly, so names that sound alike are shown. */
export const Near = ({ on }: { on?: boolean }) => { const t = useT(); return on ? <p className="text-sm font-medium text-mut">{t('No exact match. These names sound alike:', 'बिल्कुल वही नाम नहीं मिला। मिलते-जुलते नाम:')}</p> : null }
/** A search box and filters that live in the address, so Back returns to the same list. */
export function useFilters() {
  const [p, setP] = useSearchParams(), [q, setQ] = useState(p.get('q') ?? ''), put = (k: string, v: string) => setP(o => { const n = new URLSearchParams(o); v ? n.set(k, v) : n.delete(k); if (k !== 'page') n.delete('page'); return n }, { replace: true })
  useEffect(() => { const x = setTimeout(() => { if (q !== (p.get('q') ?? '')) put('q', q) }, 250); return () => clearTimeout(x) }, [q])
  return { p, q, setQ, put }
}
export function useStudentSearch() { const f = useFilters(); return { ...f, d: useData<{ total: number; page: number; size: number; near?: boolean; rows: Row[] }>('/students?' + f.p.toString()) } }
export function Pager({ d, put }: { d: { total: number; page: number; size: number }; put: (k: string, v: string) => void }) {
  const t = useT(), last = Math.ceil(d.total / d.size)
  return last > 1 ? <div className="flex items-center justify-between gap-3"><span className="text-sm text-mut tabular-nums">{(d.page - 1) * d.size + 1}–{Math.min(d.total, d.page * d.size)} / {d.total}</span><span className="flex gap-2"><Button disabled={d.page <= 1} onClick={() => put('page', String(d.page - 1))}>{t('Previous', 'पिछला')}</Button><Button disabled={d.page >= last} onClick={() => put('page', String(d.page + 1))}>{t('Next', 'अगला')}</Button></span></div> : null
}
const MISSING: Record<string, [string, string]> = { photo: ['photo', 'फोटो'], mother: ["mother's name", 'माता का नाम'], address: ['address', 'पता'], school: ['school', 'स्कूल'], email: ['email', 'ईमेल'], mobile: ['mobile', 'मोबाइल'] }
export function Progress({ missing }: { missing: string[] }) {
  const t = useT(), p = Math.round((6 - missing.length) / 6 * 100)
  return <div className="grid gap-1.5"><b>{t('Profile', 'प्रोफ़ाइल')} {p}% {t('complete', 'पूरी')}</b><div className="h-3 overflow-hidden rounded-full bg-soft"><div className={cx('h-full rounded-full transition-all duration-500', p === 100 ? 'bg-ok' : 'bg-btn')} style={{ width: p + '%' }} /></div>{missing.length > 0 && <p className="text-sm text-mut">{t('Still missing', 'बाकी है')}: {missing.map(k => t(...MISSING[k])).join(', ')}</p>}</div>
}
export const History = ({ list }: { list: Enrol[] }) => { const t = useT(); return <ul className="divide-y divide-line border-y border-line">{list.map(h => <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><span><b>{h.code}</b> {h.className && <span className="text-mut">· {h.className}</span>}<span className="block text-sm text-mut">{day(h.startOn)}{h.endOn ? ` – ${day(h.endOn)}` : ''}</span></span>{h.endOn ? <Tag>{t('Finished', 'पूरा')}</Tag> : <Tag tone="ok">{t('Now', 'अभी')}</Tag>}</li>)}</ul> }

/** Email with a one-tap "@gmail.com" and a fix for common slips. */
export function EmailField({ value, onChange, error, label }: { value: string; onChange: (v: string) => void; error?: string; label?: string }) {
  const t = useT(), s = value ? suggestEmail(value) : null
  return <Field label={label ?? t('Email', 'ईमेल')} type="email" inputMode="email" autoCapitalize="none" autoComplete="off" value={value} error={error} check={gmailError} onChange={onChange} hint={s && <button type="button" className="min-h-8 font-semibold text-blue" onMouseDown={e => e.preventDefault()} onClick={() => onChange(s)}>{s} ✓</button>} />
}
/** Takes +91 and a leading 0, and tidies them away when the person moves on. */
export const MobileField = ({ value, onChange, error, label, must }: { value: string; onChange: (v: string) => void; error?: string; label: string; must?: boolean }) =>
  <Field must={must} label={label} type="tel" inputMode="numeric" maxLength={16} count={10} value={value} error={error} check={mobileError} onChange={onChange} onBlur={() => { const c = cleanMobile(value); if (value.trim() && c !== value) onChange(c) }} autoComplete="off" />

/** Tests that are still to come. Nothing is shown when there are none. */
export function Coming({ from, list, links }: { from?: string; list?: ComingTest[]; links?: boolean }) {
  const t = useT(), d = useData<ComingTest[]>(list ? null : from ?? null), rows = list ?? d.data
  if (!rows?.length) return null
  return <section className="grid content-start gap-3"><h2>{t('Upcoming tests', 'आने वाले टेस्ट')}</h2><ul className="divide-y divide-line border-y border-line">{rows.map(x => { const c = <><span className="min-w-0"><b className="block truncate">{x.name}</b><span className="block text-sm text-mut">{x.codes} · {x.subjects}</span></span><b className="flex-none whitespace-nowrap">{day(x.heldOn)}</b></>, k = 'flex items-center justify-between gap-4 py-2.5'; return <li key={x.id}>{links ? <Link to={'/tests/' + x.id} className={cx(k, 'hover:text-blue')}>{c}</Link> : <div className={k}>{c}</div>}</li> })}</ul></section>
}
/** Choose one or more batches by tapping. */
export function BatchPick({ batches, ids, onChange, error, must }: { batches: { id: number; code: string }[]; ids: number[]; onChange: (v: number[]) => void; error?: string; must?: boolean }) {
  const t = useT()
  return <fieldset className="grid gap-2"><legend className="mb-2 text-sm font-semibold">{t('Batches', 'बैच')}{must && <span className="text-bad" aria-hidden> *</span>}</legend><div className="flex flex-wrap gap-2">{batches.map((b, i) => { const on = ids.includes(b.id); return <button key={b.id} type="button" aria-pressed={on} aria-invalid={!!error && !i} onClick={() => onChange(on ? ids.filter(x => x !== b.id) : [...ids, b.id])} className={cx('min-h-11 rounded-full border px-4 text-[15px] font-semibold', on ? 'border-btn bg-btn text-white' : 'border-line hover:bg-soft')}>{on && '✓ '}{b.code}</button> })}</div>{error && <p role="alert" className="text-sm font-medium text-bad">{t(error)}</p>}</fieldset>
}
/** A day and time in India: "6 Jan, 4:00 pm". */
export const useWhen = () => { useT(); return (n: number) => new Date(n).toLocaleString(document.documentElement.lang === 'hi' ? 'hi-IN' : 'en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) }

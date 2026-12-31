import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { cleanMobile, gmailError, mobileError, suggestEmail } from '../../shared/rules.ts'
import { useData } from '../api.ts'
import { day, useT } from '../lang.tsx'
import type { Enrol, Row } from '../types.ts'
import { Button, cx, Face, Field, Tag } from '../ui/kit.tsx'

export function Lost() { const t = useT(); return <div className="grid justify-items-start gap-4"><h1>{t('This page is not here', 'यह पेज नहीं है')}</h1><Link to="/" className="font-semibold text-blue">{t('Go to home', 'होम पर जाएँ')}</Link></div> }
export function StudentList({ rows, to = true, onPick }: { rows: Row[]; to?: boolean; onPick?: (id: number) => void }) {
  const t = useT()
  return <ul className="divide-y divide-line border-y border-line">{rows.map(r => { const x = <><Face id={r.photo} name={r.name} /><span className="min-w-0 flex-1"><b className="block truncate">{r.name}</b><span className="block truncate text-sm text-mut">{t('No.', 'नं.')} {r.no}{r.booklet ? ` · ${r.booklet}` : ''}{r.father ? ` · ${r.father}` : ''}</span></span><span className="hidden w-32 tabular-nums sm:block">{r.mobile}</span><span className="flex max-w-[40%] flex-wrap justify-end gap-1.5">{r.batches.map(b => <Tag key={b.id}>{b.code}</Tag>)}{r.incomplete && <Tag tone="warn">{t('Incomplete', 'अधूरी')}</Tag>}</span></>
    return <li key={r.id}>{onPick ? <button type="button" onClick={() => onPick(r.id)} className="flex min-h-16 w-full items-center gap-3 rounded-lg py-2 text-start hover:bg-soft sm:px-2">{x}</button> : to ? <Link to={`/students/${r.id}`} className="flex min-h-16 items-center gap-3 rounded-lg py-2 hover:bg-soft sm:px-2">{x}</Link> : <div className="flex min-h-16 items-center gap-3 py-2 sm:px-2">{x}<a href={'tel:+91' + r.mobile} className="font-semibold text-blue sm:hidden">{t('Call', 'कॉल')}</a></div>}</li> })}</ul>
}
/** A search box and filters that live in the address, so Back returns to the same list. */
export function useFilters() {
  const [p, setP] = useSearchParams(), [q, setQ] = useState(p.get('q') ?? ''), put = (k: string, v: string) => setP(o => { const n = new URLSearchParams(o); v ? n.set(k, v) : n.delete(k); if (k !== 'page') n.delete('page'); return n }, { replace: true })
  useEffect(() => { const x = setTimeout(() => { if (q !== (p.get('q') ?? '')) put('q', q) }, 250); return () => clearTimeout(x) }, [q])
  return { p, q, setQ, put }
}
export function useStudentSearch() { const f = useFilters(); return { ...f, d: useData<{ total: number; page: number; size: number; rows: Row[] }>('/students?' + f.p.toString()) } }
export function Pager({ d, put }: { d: { total: number; page: number; size: number }; put: (k: string, v: string) => void }) {
  const t = useT(), last = Math.ceil(d.total / d.size)
  return last > 1 ? <div className="flex items-center justify-between gap-3"><span className="text-sm text-mut tabular-nums">{(d.page - 1) * d.size + 1}–{Math.min(d.total, d.page * d.size)} / {d.total}</span><span className="flex gap-2"><Button disabled={d.page <= 1} onClick={() => put('page', String(d.page - 1))}>{t('Previous', 'पिछला')}</Button><Button disabled={d.page >= last} onClick={() => put('page', String(d.page + 1))}>{t('Next', 'अगला')}</Button></span></div> : null
}
const MISSING: Record<string, [string, string]> = { photo: ['photo', 'फोटो'], mother: ["mother's name", 'माता का नाम'], address: ['address', 'पता'], school: ['school', 'स्कूल'], email: ['email', 'ईमेल'], mobile: ['mobile', 'मोबाइल'] }
export function Progress({ missing }: { missing: string[] }) {
  const t = useT(), p = Math.round((6 - missing.length) / 6 * 100)
  return <div className="grid gap-1.5"><b>{t('Profile', 'प्रोफ़ाइल')} {p}% {t('complete', 'पूरी')}</b><div className="h-3 overflow-hidden rounded-full bg-soft"><div className={cx('h-full rounded-full transition-all duration-500', p === 100 ? 'bg-ok' : 'bg-btn')} style={{ width: p + '%' }} /></div>{missing.length > 0 && <p className="text-sm text-mut">{t('Still missing', 'बाकी है')}: {missing.map(k => t(...MISSING[k])).join(', ')}</p>}</div>
}
export const History = ({ list }: { list: Enrol[] }) => { const t = useT(); return <ul className="divide-y divide-line border-y border-line">{list.map(h => <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><span><b>{h.code}</b> {h.className && <span className="text-mut">· {h.className}</span>}<span className="block text-sm text-mut">{h.session} · {day(h.startOn)}{h.endOn ? ` – ${day(h.endOn)}` : ''}</span></span>{h.endOn ? <Tag>{t('Finished', 'पूरा')}</Tag> : <Tag tone="ok">{t('Now', 'अभी')}</Tag>}</li>)}</ul> }

/** Email with a one-tap "@gmail.com" and a fix for common slips. */
export function EmailField({ value, onChange, error, label }: { value: string; onChange: (v: string) => void; error?: string; label?: string }) {
  const t = useT(), s = value ? suggestEmail(value) : null
  return <Field label={label ?? t('Email', 'ईमेल')} type="email" inputMode="email" autoCapitalize="none" autoComplete="off" value={value} error={error} check={gmailError} onChange={onChange} hint={s && <button type="button" className="min-h-8 font-semibold text-blue" onMouseDown={e => e.preventDefault()} onClick={() => onChange(s)}>{s} ✓</button>} />
}
/** Takes +91 and a leading 0, and tidies them away when the person moves on. */
export const MobileField = ({ value, onChange, error, label, must }: { value: string; onChange: (v: string) => void; error?: string; label: string; must?: boolean }) =>
  <Field must={must} label={label} type="tel" inputMode="numeric" maxLength={16} count={10} value={value} error={error} check={mobileError} onChange={onChange} onBlur={() => { const c = cleanMobile(value); if (value.trim() && c !== value) onChange(c) }} autoComplete="off" />

// Fee pieces that the student and the office both use.
import { type ReactNode, useState } from 'react'
import { COACHING } from '../../shared/coaching.ts'
import { today } from '../../shared/rules.ts'
import { day, rs, useT } from '../lang.tsx'
import type { Account, Charge, Payment } from '../types.ts'
import { Button, cx, Dialog, Empty, Tag } from '../ui/kit.tsx'
import { type Paper, Print } from '../ui/print.tsx'

const KIND = { part: ['Instalment', 'किस्त'], admission: ['Admission fee', 'प्रवेश शुल्क'], test: ['Test fee', 'टेस्ट फीस'], old: ['Old dues', 'पुराना बकाया'], other: ['Other', 'अन्य'], month: ['Month', 'महीना'] } as const
/** Reasons the app writes by itself. */
const REASON: Record<string, [string, string]> = { Left: ['left the coaching', 'कोचिंग छोड़ी'], 'Fee changed': ['fee changed', 'फीस बदली'] }
export const monthName = (m: string) => new Date(m + '-01T00:00:00').toLocaleDateString(document.documentElement.lang === 'hi' ? 'hi-IN' : 'en-IN', { month: 'short', year: 'numeric' })
export function useChargeName() { const t = useT(); return (c: Pick<Charge, 'kind' | 'month' | 'title'>) => c.month ? monthName(c.month) : c.title || t(...KIND[c.kind] as unknown as [string, string]) }
export const slipNo = (p: { receipt: number | null; book: string | null }) => p.receipt ? `${p.receipt}/${p.book}` : ''
export const left = (c: Charge) => c.amount - c.waived - c.paid
export const useMethod = () => { const t = useT(); return (m: 'cash' | 'qr') => m === 'cash' ? t('Cash', 'नकद') : 'QR' }

export function ChargeList({ a, action }: { a: Account; action?: (c: Charge) => ReactNode }) {
  const t = useT(), name = useChargeName(), now = today()
  if (!a.charges.length) return <Empty>{t('No fee yet.', 'अभी कोई फीस नहीं।')}</Empty>
  return <ul className="divide-y divide-line border-y border-line">{a.charges.map(c => { const l = left(c)
    return <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5"><span className="min-w-0 flex-1 basis-36"><b>{name(c)}</b><span className="block text-sm text-mut">{c.kind === 'old' ? '' : `${t('Due', 'तारीख')} ${day(c.dueOn)}`}{c.waived > 0 && ` · ${rs(c.waived)} ${t('let off', 'माफ़')}`}{c.reason && ` (${REASON[c.reason] ? t(...REASON[c.reason]) : c.reason})`}</span></span>
      <span className="text-end tabular-nums"><b className="block">{rs(c.amount)}</b>{c.paid > 0 && l > 0 && <span className="block text-sm text-mut">{rs(c.paid)} {t('paid', 'जमा')}</span>}</span>
      <span className="w-28 text-end">{l > 0 ? c.dueOn <= now ? <Tag tone="bad">{rs(l)} {t('due', 'बाकी')}</Tag> : <Tag>{t('Later', 'आगे')}</Tag> : c.paid > 0 ? <Tag tone="ok">{t('Paid', 'जमा')}</Tag> : <Tag>{c.amount ? t('Let off', 'माफ़') : t('No fee', 'फीस नहीं')}</Tag>}</span>{action && <span className="w-24 text-end">{action(c)}</span>}</li> })}</ul>
}
export function PayList({ a, action, onOpen }: { a: Account; action?: (p: Payment) => ReactNode; onOpen: (p: Payment) => void }) {
  const t = useT(), name = useChargeName(), how = useMethod(), by = new Map(a.charges.map(c => [c.id, c]))
  if (!a.payments.length) return <Empty>{t('No payment yet.', 'अभी कोई भुगतान नहीं।')}</Empty>
  return <ul className="divide-y divide-line border-y border-line">{a.payments.map(p => <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3"><span className="min-w-0 flex-1 basis-52"><b className={cx('tabular-nums', p.cancelledAt && 'line-through')}>{p.amount < 0 ? `${t('Given back', 'लौटाया')} ${rs(-p.amount)}` : rs(p.amount)}</b> {p.cancelledAt && <Tag tone="bad">{t('Cancelled', 'रद्द')}</Tag>}
      <span className="block text-sm text-mut">{[day(p.paidOn), how(p.method), slipNo(p) && `${t('Receipt', 'रसीद')} ${slipNo(p)}`, p.by].filter(Boolean).join(' · ')}</span><span className="block text-[15px] break-words">{p.lines.map(l => by.get(l.chargeId)).filter(c => !!c).map(name).join(', ')}{p.note && ` · ${p.note}`}{p.cancelReason && ` · ${p.cancelReason}`}</span></span>
    <span className="flex flex-wrap gap-2">{p.amount > 0 && <Button onClick={() => onOpen(p)}>{t('Receipt', 'रसीद')}</Button>}{action?.(p)}</span></li>)}</ul>
}

const Top = ({ title, small }: { title: string; small?: boolean }) => <div className="text-center"><img src="/logo.png" alt="" className={cx('mx-auto object-contain', small ? 'h-14' : 'h-20')} /><b className={cx('block', small ? 'text-lg' : 'text-2xl')}>{COACHING.name}</b><span className="block">{COACHING.address}</span>{COACHING.phone && <span className="block">{COACHING.phone}</span>}<b className="mt-2 block border-y border-dashed border-current py-1 uppercase">{title}</b></div>
const Line = ({ k, v, strong }: { k: ReactNode; v: ReactNode; strong?: boolean }) => <div className={cx('flex justify-between gap-3', strong && 'font-bold')}><span>{k}</span><span className="text-end tabular-nums">{v}</span></div>

const Blank = ({ k, v, wide }: { k: string; v: ReactNode; wide?: boolean }) => <span className={cx('flex min-w-0 flex-auto items-baseline gap-2', wide && 'basis-full flex-wrap')}><span className="whitespace-nowrap">{k}</span><b className={cx('min-w-12 border-b', wide ? 'flex-[1_1_9rem]' : 'flex-1', 'border-dotted border-black px-1 break-words')}>{v || '\u00a0'}</b></span>
/** The coaching's own yellow money receipt. On a narrow slip or a phone the same lines fold under each other. */
export function ReceiptPaper({ a, p, slip }: { a: Account; p: Payment; slip?: boolean }) {
  const name = useChargeName(), by = new Map(a.charges.map(c => [c.id, c])), s = a.student, lines = p.lines.flatMap(l => { const c = by.get(l.chargeId); return c ? [{ c, amount: l.amount }] : [] }), tuition = lines.filter(l => l.c.kind === 'month' || l.c.kind === 'part'), owed = a.charges.filter(c => left(c) > 0 && c.dueOn <= today()), same = p.batch === s.batches
  return <div className={cx('@container text-[13px] leading-snug text-black', slip ? 'bg-white' : 'bg-[#fdf25a] [print-color-adjust:exact]')}><div className={cx('grid gap-2.5', !slip && 'p-4 @lg:p-6')}>
    <header className="grid items-center gap-x-4 gap-y-1 text-center @lg:grid-cols-[92px_1fr_92px]"><span><img src="/logo.png" alt="" className="mx-auto h-16 object-contain @lg:h-24" />{COACHING.regNo && <span className="block text-[9px]">Reg. No. {COACHING.regNo}</span>}</span>
      <span><b className="flex justify-center gap-x-5 text-[11px] @lg:gap-x-10">{COACHING.courses.map(c => <span key={c}>{c}</span>)}</b><span className="block text-[12px]" lang="hi">{COACHING.recognised}</span><b className="block text-[30px] leading-none tracking-tight uppercase @lg:text-[46px]">{COACHING.name}</b><span className="mt-1 block text-[12px] font-semibold">{COACHING.address}</span></span><b className="self-start text-[12px] whitespace-nowrap @lg:-ml-8">Mob. {COACHING.phone}</b></header>
    <b className="mx-auto rounded-full bg-black px-4 py-1 text-[13px] text-white [print-color-adjust:exact]">{p.cancelledAt ? 'CANCELLED' : 'MONEY RECEIPT'}</b>
    <div className="flex flex-wrap gap-x-4 gap-y-2"><Blank k="SI. No." v={p.receipt && String(p.receipt).padStart(3, '0')} /><Blank k="Vol. No." v={p.book} /><Blank k="Date" v={p.paidOn.split('-').reverse().join('/')} /></div>
    <div className="flex flex-wrap gap-x-4 gap-y-2"><Blank wide k="Received with thanks from Mr./Mrs." v={s.name} /><Blank k="Father" v={s.father} /><Blank k="Serial No." v={s.booklet ? `${s.booklet} · Roll ${s.no}` : s.no} /></div>
    <div className="flex flex-wrap gap-x-4 gap-y-2"><Blank k="Class" v={same && s.className} /><Blank k="Subject" v={same && s.subjects} /><Blank k="Year" v={a.plan?.session} /></div>
    <div className="flex flex-wrap gap-x-4 gap-y-2"><Blank k="Batch Code" v={p.batch} /><Blank k="Tuition Fee for the Month" v={tuition.map(l => name(l.c)).join(', ')} /></div>
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2"><span className="flex items-center gap-2">a sum of Rupees <b className="rounded-full border-2 border-black px-4 py-1 text-lg tabular-nums">Rs. {p.amount.toLocaleString('en-IN')}/-</b></span><span>by <b>{p.method === 'cash' ? 'Cash' : 'QR'}</b></span></div>
    {(lines.length > 1 || lines.some(l => !tuition.includes(l))) && <p>{lines.map(l => `${name(l.c)} ${rs(l.amount)}`).join(' + ')}</p>}
    {owed.length > 0 && !p.cancelledAt && <p>Dues on {day(today(), 'en')}: <b>{owed.map(c => `${name(c)} ${rs(left(c))}`).join(', ')}</b></p>}
    <p className="mt-5 text-end font-semibold">{COACHING.signs}</p></div></div>
}
/** Shows a receipt and prints it on a small slip or A4. The last choice is remembered on this device. */
export function ReceiptDialog({ a, p, onClose }: { a: Account; p: Payment; onClose: () => void }) {
  const t = useT(), [out, setOut] = useState<Paper | null>(null), [like] = useState<Paper>(() => { try { return localStorage.vkPaper === 'slip' ? 'slip' : 'a4' } catch { return 'a4' } })
  const go = (x: Paper) => { try { localStorage.vkPaper = x } catch {} setOut(x) }
  return <Dialog wide title={t('Receipt', 'रसीद')} onClose={onClose}><div className="grid gap-4"><div className="overflow-hidden rounded-lg border border-line"><ReceiptPaper a={a} p={p} /></div>
    <div className="flex flex-wrap gap-2"><Button kind={like === 'slip' ? 'main' : 'plain'} onClick={() => go('slip')}>{t('Print small slip', 'छोटी पर्ची छापें')}</Button><Button kind={like === 'a4' ? 'main' : 'plain'} onClick={() => go('a4')}>{t('Save as PDF or print', 'PDF बनाएँ या छापें')}</Button></div></div>
    {out && <Print paper={out} title={`Receipt ${slipNo(p).replace('/', '-')} ${a.student.name}`} onDone={() => setOut(null)}><ReceiptPaper a={a} p={p} slip={out === 'slip'} /></Print>}</Dialog>
}
/** Everything paid till now, on A4. */
export function Statement({ a, onDone }: { a: Account; onDone: () => void }) {
  const t = useT(), name = useChargeName(), how = useMethod(), by = new Map(a.charges.map(c => [c.id, c])), s = a.student, pays = a.payments.filter(p => !p.cancelledAt).reverse(), owed = a.charges.filter(c => left(c) > 0 && c.dueOn <= today()), td = 'border border-neutral-400 px-2 py-1 align-top'
  return <Print paper="a4" title={`Fee statement ${s.name}`} onDone={onDone}><div className="grid gap-4 text-[14px]"><Top title={t('Fee statement', 'फीस का पूरा हिसाब')} />
    <div className="grid grid-cols-2 gap-x-8"><Line k={t('Name', 'नाम')} v={s.name} strong /><Line k={t('Roll no.', 'रोल नं.')} v={s.no + (s.booklet ? ` (${s.booklet})` : '')} /><Line k={t('Father', 'पिता')} v={s.father} /><Line k={t('Batch', 'बैच')} v={s.batches || '–'} /><Line k={t('Session', 'सत्र')} v={a.plan?.session ?? '–'} /><Line k={t('Made on', 'बनाया')} v={day(today())} /></div>
    <table className="w-full border-collapse"><caption className="pb-1 text-start font-bold">{t('Fees', 'फीस')}</caption><thead><tr>{[t('Fee', 'फीस'), t('Due on', 'कब तक'), t('Amount', 'राशि'), t('Let off', 'माफ़'), t('Paid', 'जमा'), t('Left', 'बाकी')].map((h, i) => <th key={h} className={cx(td, i > 1 ? 'text-end' : 'text-start')}>{h}</th>)}</tr></thead><tbody>{a.charges.map(c => <tr key={c.id} className="break-inside-avoid"><td className={td}>{name(c)}</td><td className={td}>{day(c.dueOn)}</td>{[c.amount, c.waived, c.paid, left(c)].map((n, i) => <td key={i} className={cx(td, 'text-end tabular-nums')}>{rs(n)}</td>)}</tr>)}</tbody></table>
    <table className="w-full border-collapse"><caption className="pb-1 text-start font-bold">{t('Payments', 'भुगतान')}</caption><thead><tr>{[t('Date', 'तारीख'), t('Receipt', 'रसीद'), t('For', 'किसका'), t('Paid by', 'भुगतान'), t('Amount', 'राशि')].map((h, i) => <th key={h} className={cx(td, i === 4 ? 'text-end' : 'text-start')}>{h}</th>)}</tr></thead><tbody>{pays.map(p => <tr key={p.id} className="break-inside-avoid"><td className={cx(td, 'whitespace-nowrap')}>{day(p.paidOn)}</td><td className={td}>{slipNo(p) || '–'}</td><td className={td}>{p.amount < 0 && t('Given back: ', 'लौटाया: ')}{p.lines.map(l => by.get(l.chargeId)).filter(c => !!c).map(name).join(', ')}</td><td className={td}>{how(p.method)}</td><td className={cx(td, 'text-end tabular-nums')}>{rs(p.amount)}</td></tr>)}</tbody>
      <tfoot><tr className="font-bold"><td className={td} colSpan={4}>{t('Total paid', 'कुल जमा')}</td><td className={cx(td, 'text-end tabular-nums')}>{rs(a.paid)}</td></tr></tfoot></table>
    <div>{owed.length ? <><Line strong k={t('Outstanding', 'बकाया')} v={rs(a.due)} /><p>{owed.map(c => `${name(c)} ${rs(left(c))}`).join(', ')}</p></> : <b>{t('Nothing is due.', 'कोई बकाया नहीं।')}</b>}</div></div></Print>
}
/** How late the oldest unpaid fee is. */
export function useLate() { const t = useT(); return (dueOn: string) => { const n = Math.round((Date.parse(today()) - Date.parse(dueOn)) / 86400_000); return n > 0 ? t(`Overdue by ${n} day${n > 1 ? 's' : ''}`, `${n} दिन से बाकी`) : n === 0 ? t('Due today', 'आज आख़िरी तारीख') : t(`Due in ${-n} day${n < -1 ? 's' : ''}`, `${-n} दिन बाद`) } }
export const owing = (a: Account) => a.charges.filter(c => left(c) > 0 && c.dueOn <= today())
/** The big line at the top of a fee account. */
export const DueLine = ({ a }: { a: Account }) => { const t = useT(), late = useLate(), o = owing(a)[0]; return <div className={cx('flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 rounded-2xl px-5 py-4', a.due ? 'bg-badb text-bad' : 'bg-okb text-ok')}><span><b className="text-3xl tabular-nums">{rs(a.due)}</b> <b>{a.due ? t('outstanding', 'बकाया') : t('outstanding. All paid', 'बकाया। सब जमा है')}</b>{o && <span className="block text-sm font-semibold">{late(o.dueOn)}</span>}</span><span>{t('Total paid', 'कुल जमा')} <b className="tabular-nums">{rs(a.paid)}</b></span></div> }

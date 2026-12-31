// Fee pieces that the student and the office both use.
import { type ReactNode, useState } from 'react'
import { COACHING } from '../../shared/coaching.ts'
import { today } from '../../shared/rules.ts'
import { day, rs, useT } from '../lang.tsx'
import type { Account, Charge, Payment } from '../types.ts'
import { Button, cx, Dialog, Empty, Tag } from '../ui/kit.tsx'
import { type Paper, Print } from '../ui/print.tsx'

const KIND = { part: ['Instalment', 'किस्त'], admission: ['Admission fee', 'प्रवेश शुल्क'], test: ['Test fee', 'टेस्ट फीस'], old: ['Old dues', 'पुराना बकाया'], other: ['Other', 'अन्य'], month: ['Month', 'महीना'] } as const
export const monthName = (m: string) => new Date(m + '-01T00:00:00').toLocaleDateString(document.documentElement.lang === 'hi' ? 'hi-IN' : 'en-IN', { month: 'short', year: 'numeric' })
export function useChargeName() { const t = useT(); return (c: Pick<Charge, 'kind' | 'month' | 'title'>) => c.month ? monthName(c.month) : c.title || t(...KIND[c.kind] as unknown as [string, string]) }
export const slipNo = (p: { receipt: number | null; book: string | null }) => p.receipt ? `${p.receipt}/${p.book}` : ''
export const left = (c: Charge) => c.amount - c.waived - c.paid
export const useMethod = () => { const t = useT(); return (m: 'cash' | 'qr') => m === 'cash' ? t('Cash', 'नकद') : 'QR' }

export function ChargeList({ a, action }: { a: Account; action?: (c: Charge) => ReactNode }) {
  const t = useT(), name = useChargeName(), now = today()
  if (!a.charges.length) return <Empty>{t('No fee yet.', 'अभी कोई फीस नहीं।')}</Empty>
  return <ul className="divide-y divide-line border-y border-line">{a.charges.map(c => { const l = left(c)
    return <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5"><span className="min-w-0 flex-1 basis-36"><b>{name(c)}</b><span className="block text-sm text-mut">{c.kind === 'old' ? '' : `${t('Due', 'तारीख')} ${day(c.dueOn)}`}{c.waived > 0 && ` · ${rs(c.waived)} ${t('let off', 'माफ़')}`}{c.reason && ` (${c.reason})`}</span></span>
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

export function ReceiptPaper({ a, p }: { a: Account; p: Payment }) {
  const t = useT(), name = useChargeName(), how = useMethod(), by = new Map(a.charges.map(c => [c.id, c])), s = a.student
  return <div className="mx-auto grid max-w-[74mm] gap-2 bg-white text-[13px] leading-snug text-black"><Top small title={t('Fee receipt', 'फीस की रसीद')} />
    {p.cancelledAt && <b className="border-2 border-current py-1 text-center text-base uppercase">{t('Cancelled', 'रद्द')}</b>}
    <div><Line k={t('Receipt no.', 'रसीद नं.')} v={slipNo(p) || '–'} strong /><Line k={t('Date', 'तारीख')} v={day(p.paidOn)} /><Line k={t('Name', 'नाम')} v={s.name} strong /><Line k={t('Father', 'पिता')} v={s.father} /><Line k={t('Student no.', 'छात्र नं.')} v={s.no + (s.booklet ? ` (${s.booklet})` : '')} /><Line k={t('Batch', 'बैच')} v={p.batch || '–'} /></div>
    <div className="border-y border-dashed border-current py-1.5">{p.lines.map(l => { const c = by.get(l.chargeId); return c && <Line key={l.chargeId} k={name(c)} v={rs(l.amount)} /> })}</div>
    <div className="text-base"><Line k={t('Total paid', 'कुल जमा')} v={rs(p.amount)} strong /></div><Line k={t('Paid by', 'भुगतान')} v={how(p.method)} />
    <p className="mt-6 border-t border-current pt-1 text-end">{t('Signature', 'हस्ताक्षर')}</p></div>
}
/** Shows a receipt and prints it on a small slip or A4. The last choice is remembered on this device. */
export function ReceiptDialog({ a, p, onClose }: { a: Account; p: Payment; onClose: () => void }) {
  const t = useT(), [out, setOut] = useState<Paper | null>(null), [like] = useState<Paper>(() => { try { return localStorage.vkPaper === 'a4' ? 'a4' : 'slip' } catch { return 'slip' } })
  const go = (x: Paper) => { try { localStorage.vkPaper = x } catch {} setOut(x) }
  return <Dialog title={t('Receipt', 'रसीद')} onClose={onClose}><div className="grid gap-4"><div className="rounded-lg border border-line bg-white p-4"><ReceiptPaper a={a} p={p} /></div>
    <div className="flex flex-wrap gap-2"><Button kind={like === 'slip' ? 'main' : 'plain'} onClick={() => go('slip')}>{t('Print small slip', 'छोटी पर्ची छापें')}</Button><Button kind={like === 'a4' ? 'main' : 'plain'} onClick={() => go('a4')}>{t('Print or save as PDF', 'छापें या PDF बनाएँ')}</Button></div></div>
    {out && <Print paper={out} title={`Receipt ${slipNo(p).replace('/', '-')} ${a.student.name}`} onDone={() => setOut(null)}><ReceiptPaper a={a} p={p} /></Print>}</Dialog>
}
/** Everything paid till now, on A4. */
export function Statement({ a, onDone }: { a: Account; onDone: () => void }) {
  const t = useT(), name = useChargeName(), how = useMethod(), by = new Map(a.charges.map(c => [c.id, c])), s = a.student, pays = a.payments.filter(p => !p.cancelledAt).reverse(), owed = a.charges.filter(c => left(c) > 0 && c.dueOn <= today()), td = 'border border-neutral-400 px-2 py-1 align-top'
  return <Print paper="a4" title={`Fee statement ${s.name}`} onDone={onDone}><div className="grid gap-4 text-[14px]"><Top title={t('Fee paid till now', 'अब तक जमा फीस')} />
    <div className="grid grid-cols-2 gap-x-8"><Line k={t('Name', 'नाम')} v={s.name} strong /><Line k={t('Student no.', 'छात्र नं.')} v={s.no + (s.booklet ? ` (${s.booklet})` : '')} /><Line k={t('Father', 'पिता')} v={s.father} /><Line k={t('Batch', 'बैच')} v={s.batches || '–'} /><Line k={t('Session', 'सत्र')} v={a.plan?.session ?? '–'} /><Line k={t('Made on', 'बनाया')} v={day(today())} /></div>
    <table className="w-full border-collapse"><thead><tr>{[t('Date', 'तारीख'), t('Receipt', 'रसीद'), t('For', 'किसका'), t('Paid by', 'भुगतान'), t('Amount', 'राशि')].map((h, i) => <th key={h} className={cx(td, i === 4 ? 'text-end' : 'text-start')}>{h}</th>)}</tr></thead><tbody>{pays.map(p => <tr key={p.id} className="break-inside-avoid"><td className={cx(td, 'whitespace-nowrap')}>{day(p.paidOn)}</td><td className={td}>{slipNo(p) || '–'}</td><td className={td}>{p.amount < 0 && t('Given back: ', 'लौटाया: ')}{p.lines.map(l => by.get(l.chargeId)).filter(c => !!c).map(name).join(', ')}</td><td className={td}>{how(p.method)}</td><td className={cx(td, 'text-end tabular-nums')}>{rs(p.amount)}</td></tr>)}</tbody>
      <tfoot><tr className="font-bold"><td className={td} colSpan={4}>{t('Total paid', 'कुल जमा')}</td><td className={cx(td, 'text-end tabular-nums')}>{rs(a.paid)}</td></tr></tfoot></table>
    <div>{owed.length ? <><Line strong k={t('Due today', 'आज का बकाया')} v={rs(a.due)} /><p>{owed.map(c => `${name(c)} ${rs(left(c))}`).join(', ')}</p></> : <b>{t('Nothing is due.', 'कोई बकाया नहीं।')}</b>}</div></div></Print>
}
/** The big "how much is due" line at the top of a fee account. */
export const DueLine = ({ a }: { a: Account }) => { const t = useT(); return <div className={cx('flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 rounded-2xl px-5 py-4', a.due ? 'bg-badb text-bad' : 'bg-okb text-ok')}><span><b className="text-3xl tabular-nums">{rs(a.due)}</b> <b>{a.due ? t('due today', 'आज का बकाया') : t('due. All clear', 'बकाया। सब जमा है')}</b></span><span>{t('Paid till now', 'अब तक जमा')} <b className="tabular-nums">{rs(a.paid)}</b></span></div> }

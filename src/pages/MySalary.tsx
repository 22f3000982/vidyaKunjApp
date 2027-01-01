import { useData } from '../api.ts'
import { day, rs, useT } from '../lang.tsx'
import type { By, Salary } from '../types.ts'
import { Bones, Empty, Failed, Head, Tag } from '../ui/kit.tsx'
import { monthName } from './money.tsx'

type Mine = { type: 'month' | 'lecture'; rate: number; months: (Pick<Salary, 'type' | 'rate' | 'lectures' | 'amount' | 'extra' | 'note' | 'paid'> & { month: string; payments: { spentOn: string; amount: number; method: By }[] })[] }
/** What a teacher sees about own salary. */
export function MySalary() {
  const t = useT(), d = useData<Mine>('/money/mine'), by = (m: By) => m === 'cash' ? t('Cash', 'नकद') : m === 'bank' ? t('Bank', 'बैंक') : 'QR / UPI'
  return <><Head title={t('My salary', 'मेरा वेतन')} sub={d.data ? d.data.rate ? `${rs(d.data.rate)} ${d.data.type === 'month' ? t('a month', 'महीना') : t('per lecture', 'प्रति लेक्चर')}` : t('Only you and the office can see this.', 'इसे सिर्फ़ आप और कार्यालय देख सकते हैं।') : ' '} />
    {d.error ? <Failed error={d.error} retry={d.reload} /> : !d.data ? <Bones /> : d.data.months.some(m => m.amount !== null || m.paid) ? <ul className="divide-y divide-line border-y border-line">{d.data.months.filter(m => m.amount !== null || m.paid || m.type === 'lecture').map(m => { const all = m.amount === null ? null : m.amount + m.extra, rest = all === null ? null : all - m.paid; return <li key={m.month} className="flex flex-wrap items-start justify-between gap-x-5 gap-y-1 py-3.5"><span className="min-w-0 flex-1 basis-52"><b className="text-lg">{monthName(m.month)}</b><span className="block text-sm text-mut">{[m.lectures !== null && `${m.lectures} ${t('lectures', 'लेक्चर')} × ${rs(m.rate)}`, m.extra !== 0 && `${m.extra > 0 ? t('Bonus', 'बोनस') : t('Cut', 'कटौती')} ${rs(Math.abs(m.extra))}`, m.note].filter(Boolean).join(' · ')}</span>{m.payments.map((p, i) => <span key={i} className="block text-[15px]">{rs(p.amount)} · {day(p.spentOn)} · {by(p.method)}</span>)}</span>
      <span className="text-end"><b className="block text-lg tabular-nums">{all === null ? '–' : rs(all)}</b>{all === null ? <Tag>{m.paid ? `${t('Advance', 'एडवांस')} ${rs(m.paid)}` : t('Lectures not written yet', 'लेक्चर अभी नहीं लिखे')}</Tag> : rest! > 0 ? <Tag tone="warn">{rs(rest!)} {t('left', 'बाकी')}</Tag> : <Tag tone="ok">{t('Paid', 'मिल गया')}</Tag>}</span></li> })}</ul> : <Empty>{t('Nothing is written yet.', 'अभी कुछ नहीं लिखा गया।')}</Empty>}</>
}

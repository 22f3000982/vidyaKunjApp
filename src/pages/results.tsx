// Test results as a student, a parent and the office read them.
import { useMemo } from 'react'
import { COACHING } from '../../shared/coaching.ts'
import { today } from '../../shared/rules.ts'
import { day, useT } from '../lang.tsx'
import type { Report } from '../types.ts'
import { cx, Empty, Section, Stat } from '../ui/kit.tsx'
import { Print } from '../ui/print.tsx'

/** Marks travel in hundredths. */
export const mk = (m: number | null | undefined) => m == null ? '–' : String(m / 100)
export const pct = (m: number, outOf: number) => Math.round(m / outOf)
export const nth = (n: number, hi: boolean) => hi ? `${n}वाँ` : n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')
export function useRank() { const t = useT(); return (r: number | null, of: number | null) => r == null ? t('Absent', 'अनुपस्थित') : t(`${nth(r, false)} of ${of}`, `${of} में ${nth(r, true)}`) }

export type Line = { id: number; name: string; heldOn: string; outOf: number; takers: number | null; average: number | null; highest: number | null; m: number | null; r: number | null; papers: { subject: string; outOf: number; m: number | null }[] }
export type Card = { student: Report['students'][number]; lines: Line[] }
/** Puts the server's rows together: one card for each student, tests in order of date. */
export function cards(d: Report): Card[] {
  const tests = new Map(d.tests.map(t => [t.id, { ...t, papers: d.papers.filter(p => p.t === t.id) }])), mark = new Map(d.marks.map(m => [m.s + ':' + m.p, m.m])), by = new Map<number, Line[]>()
  for (const r of d.results) { const t = tests.get(r.t); if (t) by.set(r.s, [...(by.get(r.s) ?? []), { ...t, m: r.m, r: r.r, papers: t.papers.map(p => ({ subject: p.subject, outOf: p.outOf, m: mark.get(r.s + ':' + p.id) ?? null })) }]) }
  return d.students.map(student => ({ student, lines: (by.get(student.id) ?? []).sort((a, b) => a.heldOn < b.heldOn ? -1 : a.heldOn > b.heldOn ? 1 : a.id - b.id) }))
}
function sums(lines: Line[]) {
  const sat = lines.filter(l => l.m !== null), subjects = new Map<string, { m: number; of: number; n: number }>()
  for (const l of lines) for (const p of l.papers) if (p.m !== null) { const s = subjects.get(p.subject) ?? { m: 0, of: 0, n: 0 }; subjects.set(p.subject, { m: s.m + p.m, of: s.of + p.outOf, n: s.n + 1 }) }
  return { sat: sat.length, away: lines.length - sat.length, average: sat.length ? pct(sat.reduce((n, l) => n + l.m!, 0), sat.reduce((n, l) => n + l.outOf, 0)) : null, best: sat.reduce<number | null>((b, l) => b === null || l.r! < b ? l.r : b, null), subjects: [...subjects].map(([name, s]) => ({ name, pct: pct(s.m, s.of), n: s.n })) }
}

/** How a student is doing: numbers, subjects, then every test, newest first. */
export function Performance({ lines, onOpen }: { lines: Line[]; onOpen?: (id: number) => void }) {
  const t = useT(), rank = useRank(), s = useMemo(() => sums(lines), [lines])
  if (!lines.length) return <Empty>{t('No result yet. It will show here after the first test.', 'अभी कोई रिज़ल्ट नहीं। पहले टेस्ट के बाद यहाँ दिखेगा।')}</Empty>
  return <><div className="grid grid-cols-3 border-y border-line"><Stat n={s.average === null ? '–' : s.average + '%'} label={t('Average', 'औसत')} /><Stat n={s.best ?? '–'} label={t('Best rank', 'सबसे अच्छी रैंक')} /><Stat n={`${s.sat}/${lines.length}`} label={t('Tests taken', 'टेस्ट दिए')} /></div>
    {s.subjects.length > 0 && <Section title={t('Subjects', 'विषय')}><div className="grid gap-2">{s.subjects.map(x => <div key={x.name} className="grid grid-cols-[110px_1fr_48px] items-center gap-3"><b className="truncate">{x.name}</b><span className="h-4 overflow-hidden rounded bg-soft"><span className="block h-full rounded bg-btn" style={{ width: Math.max(0, x.pct) + '%' }} /></span><span className="text-end tabular-nums">{x.pct}%</span></div>)}</div></Section>}
    <Section title={t('Tests', 'टेस्ट')}><ul className="divide-y divide-line border-y border-line">{[...lines].reverse().map(l => { const x = <><span className="min-w-0 flex-1"><b className="block truncate">{l.name}</b><span className="block text-sm text-mut">{day(l.heldOn)}</span><span className="block text-sm text-mut">{l.papers.map(p => `${p.subject} ${p.m === null ? t('absent', 'अनुपस्थित') : `${mk(p.m)}/${p.outOf}`}`).join(' · ')}</span></span><span className="text-end"><b className="block text-lg tabular-nums">{l.m === null ? '–' : `${mk(l.m)}/${l.outOf}`}</b><span className={cx('text-sm', l.r !== null && l.r <= 3 ? 'font-semibold text-ok' : 'text-mut')}>{rank(l.r, l.takers)}</span></span>{onOpen && <span aria-hidden className="text-xl text-blue">›</span>}</>
      return <li key={l.id}>{onOpen ? <button type="button" onClick={() => onOpen(l.id)} className="flex w-full items-center gap-4 rounded-lg py-3 text-start hover:bg-soft sm:px-2">{x}</button> : <div className="flex items-center gap-4 py-3">{x}</div>}</li> })}</ul></Section></>
}

/** One A4 page for each student, to save as a PDF or to hand to parents. */
export function ReportPaper({ list, title, period, onDone }: { list: Card[]; title: string; period?: string; onDone: () => void }) {
  const t = useT(), rank = useRank(), td = 'border border-neutral-400 px-2 py-1 align-top', num = cx(td, 'text-end tabular-nums whitespace-nowrap')
  return <Print paper="a4" title={title} onDone={onDone}>{list.map(({ student: s, lines }, i) => { const x = sums(lines)
    return <section key={s.id} className={cx('grid gap-4 text-[13px]', i < list.length - 1 && 'break-after-page')}>
      <header className="flex items-center gap-4 border-b-2 border-black pb-3"><img src="/logo.png" alt="" className="h-20 object-contain" /><div className="flex-1"><b className="block text-2xl">{COACHING.name}</b>{COACHING.address}</div><b className="text-lg">{t('Test performance', 'टेस्ट का प्रदर्शन')}</b></header>
      <div className="grid grid-cols-2 gap-x-8 gap-y-1">{([[t('Name', 'नाम'), s.name], [t('Roll no.', 'रोल नं.'), s.no], ...(s.father ? [[t('Father', 'पिता'), s.father]] : []), [t('Batch', 'बैच'), s.codes ?? '–'], [t('Average', 'औसत'), x.average === null ? '–' : x.average + '%'], [t('Best rank', 'सबसे अच्छी रैंक'), x.best ?? '–'], [t('Tests taken', 'टेस्ट दिए'), `${x.sat} / ${lines.length}`], [t('Period', 'अवधि'), period ?? (lines.length ? `${day(lines[0].heldOn)} – ${day(lines[lines.length - 1].heldOn)}` : '–')]] as [string, string | number][]).map(([k, v]) => <div key={k} className="flex justify-between gap-3"><span>{k}</span><b className="text-end">{v}</b></div>)}</div>
      {lines.length ? <table className="w-full border-collapse"><thead><tr>{[t('Date', 'तारीख'), t('Test', 'टेस्ट'), t('Subjects', 'विषय'), t('Marks', 'अंक'), '%', t('Rank', 'रैंक'), t('Class average', 'क्लास औसत'), t('Highest', 'सबसे ज़्यादा')].map((h, j) => <th key={h} className={cx(td, j > 2 ? 'text-end' : 'text-start')}>{h}</th>)}</tr></thead>
        <tbody>{lines.map(l => <tr key={l.id} className="break-inside-avoid"><td className={cx(td, 'whitespace-nowrap')}>{day(l.heldOn)}</td><td className={td}>{l.name}</td><td className={td}>{l.papers.map(p => `${p.subject} ${p.m === null ? t('absent', 'अनुपस्थित') : `${mk(p.m)}/${p.outOf}`}`).join(', ')}</td><td className={num}>{l.m === null ? '–' : `${mk(l.m)}/${l.outOf}`}</td><td className={num}>{l.m === null ? '–' : pct(l.m, l.outOf)}</td><td className={num}>{rank(l.r, l.takers)}</td><td className={num}>{mk(l.average)}</td><td className={num}>{mk(l.highest)}</td></tr>)}</tbody></table> : <p>{t('No result in this period.', 'इस अवधि में कोई रिज़ल्ट नहीं।')}</p>}
      {x.subjects.length > 0 && <div className="break-inside-avoid"><b>{t('Average in each subject', 'हर विषय का औसत')}</b><div className="mt-1 grid gap-1.5">{x.subjects.map(y => <div key={y.name} className="grid grid-cols-[120px_1fr_44px] items-center gap-3"><span>{y.name}</span><span className="h-3 border border-neutral-500"><span className="block h-full bg-neutral-600 [print-color-adjust:exact]" style={{ width: Math.max(0, y.pct) + '%' }} /></span><span className="text-end tabular-nums">{y.pct}%</span></div>)}</div></div>}
      <div className="break-inside-avoid"><b>{t('Remarks', 'टिप्पणी')}</b><div className="mt-6 border-b border-neutral-500" /><div className="mt-7 border-b border-neutral-500" /></div>
      <footer className="mt-10 flex justify-between break-inside-avoid">{[t('Teacher', 'शिक्षक'), t('Parent', 'अभिभावक')].map(n => <span key={n} className="w-48 border-t border-black pt-1 text-center">{n}</span>)}</footer><p className="text-end text-[11px]">{day(today())}</p></section> })}</Print>
}

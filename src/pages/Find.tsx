import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData } from '../api.ts'
import { useT } from '../lang.tsx'
import type { Row } from '../types.ts'
import { Bones, cx, Dialog, Failed, Field } from '../ui/kit.tsx'
import { Near, PickList } from './shared.tsx'

/** One search for the whole office: students, and the pages of the menu. */
export default function Find({ pages, onClose }: { pages: [to: string, en: string, hi: string][]; onClose: () => void }) {
  const t = useT(), go = useNavigate(), [q, setQ] = useState(''), [term, setTerm] = useState(''), [left, setLeft] = useState(false), [at, setAt] = useState(0)
  useEffect(() => { const x = setTimeout(() => { setTerm(q.trim()); setAt(0) }, 200); return () => clearTimeout(x) }, [q])
  const d = useData<{ total: number; near?: boolean; rows: Row[] }>(term.length > 1 || /^\d+$/.test(term) ? `/students?due=1&show=${left ? 'all' : ''}&q=${encodeURIComponent(term)}` : null)
  const l = term.toLowerCase(), menu = l.length > 1 ? pages.filter(p => p[1].toLowerCase().includes(l) || p[2].includes(term)).slice(0, 4) : [], rows = term && !d.stale ? d.data?.rows.slice(0, 8) ?? [] : [], open = (to: string) => { onClose(); go(to) }
  return <Dialog title={t('Search', 'खोजें')} onClose={onClose}><div className="grid gap-4" onKeyDown={e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt(x => Math.max(0, Math.min(rows.length - 1, x + (e.key === 'ArrowDown' ? 1 : -1)))) } else if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT' && q.trim() === term) { if (rows[at]) open('/students/' + rows[at].id); else if (menu[0]) open(menu[0][0]) } }}>
    <Field autoFocus type="search" label={t('Student or page', 'छात्र या पेज')} placeholder={t('Name, roll no., mobile or Aadhaar', 'नाम, रोल नं., मोबाइल या आधार')} value={q} onChange={setQ} autoComplete="off" />
    {menu.length > 0 && <ul className="flex flex-wrap gap-2">{menu.map(p => <li key={p[0]}><button type="button" onClick={() => open(p[0])} className="min-h-11 rounded-full border border-line px-4 font-semibold hover:bg-soft">{t(p[1], p[2])} ›</button></li>)}</ul>}
    {!term ? <p className="text-sm text-mut">{t('You can write in Hindi or English. Small spelling mistakes are fine.', 'हिंदी या English, दोनों में लिख सकते हैं। थोड़ी गलत spelling भी चलेगी।')}</p> : d.error ? <Failed error={d.error} retry={d.reload} /> : !d.data ? (term.length > 1 && <Bones rows={3} />) : <div className={cx('grid gap-3 transition-opacity', d.stale && 'opacity-50')}>
      <Near on={d.data.near} />{d.data.rows.length ? <PickList rows={d.data.rows.slice(0, 8)} on={at} onPick={r => open('/students/' + r.id)} /> : <p className="text-mut">{t('No student matches this.', 'ऐसा कोई छात्र नहीं मिला।')}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">{d.data.total > 8 ? <button type="button" className="min-h-11 font-semibold text-blue" onClick={() => open(`/students?q=${encodeURIComponent(term)}${left ? '&show=all' : ''}`)}>{t(`See all ${d.data.total}`, `सभी ${d.data.total} देखें`)} ›</button> : <span />}<label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm"><input type="checkbox" className="size-5 accent-btn" checked={left} onChange={e => setLeft(e.target.checked)} />{t('Also those who left', 'जो छोड़ गए, वे भी')}</label></div></div>}</div></Dialog>
}

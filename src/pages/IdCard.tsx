import { useState } from 'react'
import { COACHING } from '../../shared/coaching.ts'
import { useData } from '../api.ts'
import { useT } from '../lang.tsx'
import type { Card } from '../types.ts'
import { Bones, Button, cx, Dialog, Empty, Failed } from '../ui/kit.tsx'
import { Print } from '../ui/print.tsx'

/** The size of a bank card, 85.6 × 54 mm. It stays in English, like the receipts. */
function OneCard({ c }: { c: Card }) {
  const row = (k: string, v: string) => <span className="flex gap-1 leading-[1.25]"><span className="w-[13mm] flex-none text-[#4a5670]">{k}</span><b className="min-w-0 break-words">{v || '–'}</b></span>
  return <div className="flex h-[54mm] w-[85.6mm] flex-none flex-col overflow-hidden rounded-[2.5mm] border border-[#0f2657] bg-white text-[2.9mm] text-black [print-color-adjust:exact]">
    <div className="flex h-[13mm] flex-none items-center gap-[2mm] bg-[#0f2657] px-[2.5mm] text-white"><span className="grid h-[11mm] w-[10mm] flex-none grid-rows-[minmax(0,1fr)] rounded-[1mm] bg-white p-[.5mm]"><img src="/logo.png" alt="" className="h-full w-full object-contain" /></span><span className="min-w-0"><b className="block text-[5mm] leading-none">{COACHING.name}</b><span className="mt-[.8mm] block truncate text-[2.1mm]">{COACHING.address}</span></span></div>
    <div className="flex min-h-0 flex-1 gap-[3mm] px-[2.5mm] pt-[2mm]"><span className="grid h-[28mm] w-[22mm] flex-none place-items-center overflow-hidden rounded-[1mm] border border-[#9aa6c0] bg-[#eef2fb] text-center text-[2.5mm] text-[#4a5670]">{c.photo ? <img src={`/api/files/${c.photo}`} alt="" className="h-full w-full object-cover" /> : 'Photo'}</span>
      <span className="grid min-w-0 flex-1 content-start gap-[.6mm]"><b className="line-clamp-2 text-[4mm] leading-[1.1]">{c.name}</b>{row('Roll no.', String(c.no))}{row('Batch', c.codes ?? '')}{c.className && row('Class', c.className)}{row('Father', c.father)}{row('Mobile', c.mobile)}</span></div>
    <div className="flex items-end justify-between px-[2.5mm] pb-[1.2mm] text-[2.3mm]"><span>Session <b>{c.session}</b> · If found, call {COACHING.phone}</span><span className="border-t border-black px-[1mm]">Signature</span></div></div>
}
/** Shows the cards, then prints ten on a page. `from` is where the cards are read. */
export function CardDialog({ from, title, onClose }: { from: string; title: string; onClose: () => void }) {
  const t = useT(), d = useData<Card[]>(from), [out, setOut] = useState(false), l = d.data ?? [], bare = l.filter(c => !c.photo).length, pages = Array.from({ length: Math.ceil(l.length / 10) }, (_, i) => l.slice(i * 10, i * 10 + 10))
  return <Dialog title={t('ID card', 'ID कार्ड')} onClose={onClose}>{d.error ? <Failed error={d.error} retry={d.reload} /> : !d.data ? <Bones rows={3} /> : !l.length ? <Empty>{t('No students in this batch yet.', 'इस बैच में अभी कोई छात्र नहीं।')}</Empty> : <div className="grid gap-4"><div className="mx-auto max-sm:[zoom:.86]"><OneCard c={l.find(c => c.photo) ?? l[0]} /></div>
    {l.length > 1 && <p><b>{l.length} {t('cards', 'कार्ड')}</b>, {t(`10 on each A4 page, ${pages.length} pages.`, `हर A4 पेज पर 10, कुल ${pages.length} पेज।`)}</p>}{bare > 0 && <p className="rounded-xl bg-warnb px-4 py-3 text-warn">{l.length === 1 ? t('There is no photo yet, so the card has an empty box for it.', 'अभी फोटो नहीं है, इसलिए कार्ड में उसकी जगह खाली है।') : t(`${bare} students have no photo. Their cards have an empty box.`, `${bare} छात्रों की फोटो नहीं है। उनके कार्ड में जगह खाली रहेगी।`)}</p>}
    <div><Button kind="main" onClick={() => setOut(true)}>{t('Print or save as PDF', 'छापें या PDF बनाएँ')}</Button></div></div>}
    {out && <Print paper="cards" title={title} onDone={() => setOut(false)}>{pages.map((p, i) => <div key={i} className={cx('grid w-fit grid-cols-2 gap-[3mm]', i < pages.length - 1 && 'break-after-page')}>{p.map(c => <OneCard key={c.id} c={c} />)}</div>)}</Print>}</Dialog>
}

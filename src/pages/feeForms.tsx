// Forms the office uses to take money and to change a fee.
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { addMonth, bookError, cancelForm, chargeForm, errorsOf, feePlanForm, months, payForm, refundForm, splitParts, sumOff, today, waiveForm } from '../../shared/rules.ts'
import { api, useData } from '../api.ts'
import { day, rs, useT } from '../lang.tsx'
import type { Account, Charge, Payment, Row } from '../types.ts'
import { Bones, Chips, cx, Dialog, Face, Failed, Field, Form, Select, useSave, useToast } from '../ui/kit.tsx'
import { left, monthName, ReceiptDialog, slipNo, useChargeName } from './money.tsx'
import { Near, PickList } from './shared.tsx'

export const isNum = (v: string) => /^\d+$/.test(v)
export const token = () => { const b = crypto.getRandomValues(new Uint8Array(18)); return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_') }
type Part = { dueOn: string; amount: string }
export const makeParts = (total: string, n: number, first: string, last: string): Part[] => isNum(total) && +total > 0 ? splitParts(+total, n, first, last).map(p => ({ dueOn: p.dueOn, amount: String(p.amount) })) : []

/** Instalments of a yearly fee. Dates and amounts are filled in, and can be changed. */
export function Parts({ total, parts, set, first, last, errors, from = 1 }: { total: string; parts: Part[]; set: (p: Part[]) => void; first: string; last: string; errors: Record<string, string>; from?: number }) {
  const t = useT(), have = parts.reduce((n, p) => n + (isNum(p.amount) ? +p.amount : 0), 0), off = parts.length > 0 && have !== +total, row = (i: number, x: Partial<Part>) => set(parts.map((p, j) => j === i ? { ...p, ...x } : p))
  return <fieldset className="grid gap-2"><legend className="mb-2 font-bold">{t('Instalments', 'किस्तें')}</legend>
    <Chips value={String(parts.length || 1)} onChange={n => set(makeParts(total, +n, first, last))} items={[1, 2, 3, 4, 5].map(n => [String(n), String(n)] as [string, string])} />
    {!parts.length && <p className="text-sm text-mut">{t('Write the fee first.', 'पहले फीस लिखें।')}</p>}
    {parts.map((p, i) => <div key={i} className="grid grid-cols-2 gap-2"><Field label={`${from + i}. ${t('Date', 'तारीख')}`} type="date" value={p.dueOn} error={errors[`parts.${i}.dueOn`]} onChange={v => row(i, { dueOn: v })} /><Field label={t('Amount (₹)', 'राशि (₹)')} inputMode="numeric" value={p.amount} error={errors[`parts.${i}.amount`]} onChange={v => row(i, { amount: v })} /></div>)}
    {(off || errors.parts) && <p role="alert" className="text-sm font-medium text-bad">{t(off ? sumOff(have, +total || 0) : errors.parts)}</p>}</fieldset>
}

type Item = { key: string; name: string; dueOn: string; open: number; chargeId?: number; month?: string }
/** Takes a payment. Type what was received and it fills the oldest dues first; or tick what it is for. */
export function PayDialog({ id, onClose, onDone }: { id: number; onClose: () => void; onDone?: () => void }) {
  const t = useT(), acc = useData<Account>('/fees/students/' + id), next = useData<{ book: string; receipt: number } | null>('/fees/next'), [paid, setPaid] = useState<number | null>(null), a = acc.data
  if (paid !== null && a) { const p = a.payments.find(p => p.id === paid); if (p) return <ReceiptDialog a={a} p={p} onClose={onClose} /> }
  const err = acc.error ?? next.error
  return err ? <Dialog title={t('Take payment', 'फीस जमा करें')} onClose={onClose}><Failed error={err} retry={() => { acc.reload(); next.reload() }} /></Dialog>
    : !a || next.data === undefined || paid !== null ? <Dialog title={t('Take payment', 'फीस जमा करें')} onClose={onClose}><Bones /></Dialog>
    : <PayBox a={a} next={next.data} onClose={onClose} onSaved={p => { setPaid(p); acc.reload(); onDone?.() }} onStale={acc.reload} />
}
function PayBox({ a, next, onClose, onSaved, onStale }: { a: Account; next: { book: string; receipt: number } | null; onClose: () => void; onSaved: (id: number) => void; onStale: () => void }) {
  const t = useT(), toast = useToast(), s = useSave(), name = useChargeName(), now = today()
  const items = useMemo<Item[]>(() => [...a.charges.filter(c => left(c) > 0).map(c => ({ key: 'c' + c.id, name: name(c), dueOn: c.dueOn, open: left(c), chargeId: c.id })), ...a.ahead.map(m => ({ key: 'm' + m.month, name: monthName(m.month), dueOn: m.dueOn, open: m.amount, month: m.month }))].sort((x, y) => x.dueOn < y.dueOn ? -1 : 1), [a])
  const due = items.filter(i => i.dueOn <= now), later = items.filter(i => i.dueOn > now), all = items.reduce((n, i) => n + i.open, 0)
  const fill = (sum: number) => { const o: Record<string, string> = {}; let l = sum; for (const i of [...due, ...later]) { const n = Math.min(l, i.open); if (n > 0) o[i.key] = String(n); l -= n } return o }
  const [pick, setPick] = useState(() => fill(a.due)), [got, setGot] = useState(a.due ? String(a.due) : ''), [f, set] = useState({ paidOn: now, method: 'cash' as 'cash' | 'qr', book: next?.book ?? '', receipt: next ? String(next.receipt) : '', note: '' }), [tok] = useState(token), [touched, setTouched] = useState(false)
  const up = (k: keyof typeof f) => (v: string) => { s.clear(k); setTouched(true); set(o => ({ ...o, [k]: v })) }, sum = (p: Record<string, string>) => Object.values(p).reduce((n, v) => n + (isNum(v) ? +v : 0), 0), total = sum(pick)
  const change = (p: Record<string, string>) => { setTouched(true); setPick(p); setGot(sum(p) ? String(sum(p)) : '') }
  const chosen = items.filter(i => i.key in pick), errAt = (key: string) => s.errors[`lines.${chosen.findIndex(i => i.key === key)}.amount`]
  const bookChanged = async () => { const b = f.book.trim().toUpperCase(); if (!b || bookError(b) || b === next?.book) return; try { const n = await api<{ receipt: number }>('/fees/next?book=' + encodeURIComponent(b)); set(o => ({ ...o, book: b, receipt: String(n.receipt) })) } catch {} }
  const save = async () => {
    if (+got !== total) return s.fail({ got: `₹${all} is all that can be paid now|अभी कुल ₹${all} ही जमा हो सकता है` })
    const body = { ...f, token: tok, lines: chosen.map(i => ({ chargeId: i.chargeId, month: i.month, amount: pick[i.key] })) }, r = payForm.safeParse(body)
    if (!r.success) { const e = errorsOf(r.error); if (e.lines) e.got = e.lines; return s.fail(e) }
    let id = 0
    if (await s.run(async () => { try { id = (await api<{ id: number }>(`/fees/students/${a.student.id}/pay`, 'POST', r.data)).id } catch (e) { if ((e as { status?: number }).status === 409) onStale(); throw e } })) { toast(t(`${rs(total)} saved`, `${rs(total)} जमा हुआ`)); onSaved(id) }
  }
  const line = (i: Item) => { const on = i.key in pick; return <li key={i.key} className="grid grid-cols-[1fr_112px] items-start gap-3 py-2"><label className="flex min-h-11 cursor-pointer items-center gap-3"><input type="checkbox" checked={on} onChange={() => { const p = { ...pick }; if (on) delete p[i.key]; else p[i.key] = String(i.open); change(p) }} className="size-5 flex-none accent-btn" /><span><b>{i.name}</b><span className="block text-sm text-mut">{rs(i.open)} {i.dueOn <= now ? t('due', 'बाकी') : t('later', 'आगे')}</span></span></label>
    {on && <Field label="" aria-label={`${i.name} ₹`} inputMode="numeric" value={pick[i.key]} error={errAt(i.key)} check={v => !isNum(v) || +v < 1 ? 'Write an amount|राशि लिखें' : +v > i.open ? `Only ₹${i.open} is left here|यहाँ सिर्फ़ ₹${i.open} बाकी है` : null} onChange={v => { s.clear(`lines.${chosen.findIndex(c => c.key === i.key)}.amount`); change({ ...pick, [i.key]: v }) }} />}</li> }
  return <Dialog title={t('Take payment', 'फीस जमा करें')} dirty={touched && !s.busy} onClose={onClose}><Form save={s} onSubmit={save} submit={total ? t(`Save ${rs(total)}`, `${rs(total)} जमा करें`) : t('Save payment', 'जमा करें')}>
    <div className="flex items-center gap-3 rounded-xl bg-soft p-3"><Face id={a.student.photo} name={a.student.name} tall /><div className="min-w-0"><b className="block text-lg leading-tight break-words">{a.student.name}</b><span className="block break-words">{t('Father', 'पिता')}: <b>{a.student.father}</b></span><span className="block text-sm text-mut">{t('Roll no.', 'रोल नं.')} {a.student.no} · {a.student.batches || '–'}</span></div></div>
    {!items.length ? <p className="rounded-xl bg-okb px-4 py-3 font-semibold text-ok">{t('Nothing is left to pay.', 'कुछ बाकी नहीं है।')}</p> : <>
      <Field must autoFocus label={t('Amount received (₹)', 'मिली राशि (₹)')} inputMode="numeric" value={got} error={s.errors.got} check={v => !isNum(v) ? 'Write the amount in numbers|राशि अंकों में लिखें' : +v > all ? `₹${all} is all that can be paid now|अभी कुल ₹${all} ही जमा हो सकता है` : null} onChange={v => { s.clear('got'); setTouched(true); setGot(v); setPick(isNum(v) ? fill(+v) : {}) }} hint={t('It fills the oldest dues first. You can change it below.', 'सबसे पुराना बकाया पहले भरता है। नीचे बदल सकते हैं।')} />
      <div>{due.length > 0 && <ul className="divide-y divide-line border-y border-line">{due.map(line)}</ul>}
        {later.length > 0 && <details open={!due.length || later.some(i => i.key in pick) || undefined}><summary className="min-h-11 content-center font-semibold text-blue">{t('Pay later months now', 'आगे के महीने अभी जमा करें')}</summary><ul className="divide-y divide-line">{later.map(line)}</ul></details>}</div>
      <Chips value={f.method} onChange={up('method') as (v: 'cash' | 'qr') => void} items={[['cash', t('Cash', 'नकद')], ['qr', 'QR']]} />
      <div className="grid grid-cols-2 gap-3"><Field must label={t('Receipt no. (SI. No)', 'रसीद नं. (SI. No)')} inputMode="numeric" value={f.receipt} error={s.errors.receipt} onChange={up('receipt')} placeholder="57" /><Field must label={t('Book no. (Vol. No)', 'बुक नं. (Vol. No)')} value={f.book} error={s.errors.book} check={bookError} onChange={up('book')} onBlur={bookChanged} placeholder="36C" autoCapitalize="characters" /><Field must label={t('Date', 'तारीख')} type="date" max={now} value={f.paidOn} error={s.errors.paidOn} onChange={up('paidOn')} /><Field label={t('Note', 'नोट')} value={f.note} error={s.errors.note} onChange={up('note')} /></div></>}
  </Form></Dialog>
}

/** Finds a student first, then takes the payment. */
export function QuickPay({ onClose, onDone }: { onClose: () => void; onDone?: () => void }) {
  const t = useT(), [q, setQ] = useState(''), [term, setTerm] = useState(''), [id, setId] = useState(0), d = useData<{ near?: boolean; rows: Row[] }>(term.length > 1 ? '/students?due=1&q=' + encodeURIComponent(term) : null)
  useEffect(() => { const x = setTimeout(() => setTerm(q.trim()), 250); return () => clearTimeout(x) }, [q])
  if (id) return <PayDialog id={id} onClose={onClose} onDone={onDone} />
  return <Dialog title={t('Take payment', 'फीस जमा करें')} onClose={onClose}><div className="grid gap-4"><Field autoFocus type="search" label={t('Which student?', 'कौन सा छात्र?')} placeholder={t('Name, roll no. or mobile', 'नाम, रोल नं. या मोबाइल')} value={q} onChange={setQ} />
    {term.length > 1 && (d.error ? <Failed error={d.error} retry={d.reload} /> : !d.data ? <Bones rows={3} /> : d.data.rows.length ? <div className={cx('grid gap-3 transition-opacity', d.stale && 'pointer-events-none opacity-50')}><Near on={d.data.near} /><PickList rows={d.data.rows.slice(0, 10)} onPick={r => setId(r.id)} /></div> : <p className="text-mut">{t('No student matches this.', 'ऐसा कोई छात्र नहीं मिला।')}</p>)}</div></Dialog>
}

/** A small form in a window: checks, sends, says Saved and closes. */
export function Small({ title, submit, first, check, send, onClose, onDone, children }: { title: string; submit: string; first: Record<string, string>; check: (f: Record<string, string>) => { success: boolean; error?: any }; send: (f: Record<string, string>) => Promise<unknown>; onClose: () => void; onDone: () => void; children: (f: Record<string, string>, up: (k: string) => (v: string) => void, e: Record<string, string>) => ReactNode }) {
  const t = useT(), toast = useToast(), s = useSave(), [f, set] = useState(first), up = (k: string) => (v: string) => { s.clear(k); set(o => ({ ...o, [k]: v })) }
  return <Dialog title={title} dirty={JSON.stringify(f) !== JSON.stringify(first) && !s.busy} onClose={onClose}><Form save={s} submit={submit} onSubmit={async () => { const r = check(f); if (!r.success) return s.fail(errorsOf(r.error)); if (await s.run(() => send(f))) { toast(t('Saved', 'सेव हुआ')); onDone(); onClose() } }}>{children(f, up, s.errors)}</Form></Dialog>
}
type Done = { onClose: () => void; onDone: () => void }
export function WaiveDialog({ c, onClose, onDone }: { c: Charge } & Done) {
  const t = useT(), name = useChargeName()
  return <Small title={`${t('Let off', 'माफ़ करें')} · ${name(c)}`} submit={t('Save', 'सेव करें')} first={{ amount: String(c.waived || left(c)), reason: c.reason ?? '' }} check={f => waiveForm.safeParse(f)} send={f => api(`/fees/charges/${c.id}/waive`, 'POST', f)} onClose={onClose} onDone={onDone}>{(f, up, e) => <>
    <p>{t('Fee', 'फीस')} <b>{rs(c.amount)}</b>{c.paid > 0 && ` · ${rs(c.paid)} ${t('paid', 'जमा')}`}</p><Field must autoFocus label={t('How much to let off (₹)', 'कितना माफ़ करना है (₹)')} inputMode="numeric" value={f.amount} error={e.amount} check={v => !isNum(v) ? 'Write the amount|राशि लिखें' : +v > c.amount - c.paid ? `The most you can let off is ₹${c.amount - c.paid}|ज़्यादा से ज़्यादा ₹${c.amount - c.paid} माफ़ हो सकता है` : null} onChange={up('amount')} hint={isNum(f.amount) && +f.amount <= c.amount - c.paid ? `${t('Then left to pay', 'फिर बाकी रहेगा')}: ${rs(c.amount - c.paid - +f.amount)}` : t('0 brings the full fee back', '0 लिखने से पूरी फीस वापस आएगी')} />
    <Field label={t('Reason', 'कारण')} value={f.reason} error={e.reason} onChange={up('reason')} /></>}</Small>
}
export function AddFeeDialog({ id, onClose, onDone }: { id: number } & Done) {
  const t = useT()
  return <Small title={t('Add a fee', 'फीस जोड़ें')} submit={t('Add fee', 'फीस जोड़ें')} first={{ kind: 'test', title: '', amount: '', dueOn: today() }} check={f => chargeForm.safeParse(f)} send={f => api(`/fees/students/${id}/charge`, 'POST', f)} onClose={onClose} onDone={onDone}>{(f, up, e) => <>
    <Select label={t('What for', 'किसलिए')} value={f.kind} error={e.kind} onChange={up('kind')} items={[['test', t('Test fee', 'टेस्ट फीस')], ['admission', t('Admission fee', 'प्रवेश शुल्क')], ['old', t('Old dues', 'पुराना बकाया')], ['other', t('Other', 'अन्य')]]} />
    {f.kind === 'other' && <Field must autoFocus label={t('Name of this fee', 'इस फीस का नाम')} placeholder={t('Books', 'किताबें')} value={f.title} error={e.title} onChange={up('title')} />}
    <div className="grid grid-cols-2 gap-3"><Field must label={t('Amount (₹)', 'राशि (₹)')} inputMode="numeric" value={f.amount} error={e.amount} onChange={up('amount')} /><Field must label={t('Due on', 'कब तक')} type="date" value={f.dueOn} error={e.dueOn} onChange={up('dueOn')} /></div></>}</Small>
}
export function CancelDialog({ p, onClose, onDone }: { p: Payment } & Done) {
  const t = useT()
  return <Small title={t('Cancel this payment?', 'यह भुगतान रद्द करें?')} submit={t('Cancel payment', 'भुगतान रद्द करें')} first={{ reason: '' }} check={f => cancelForm.safeParse(f)} send={f => api(`/fees/payments/${p.id}/cancel`, 'POST', f)} onClose={onClose} onDone={onDone}>{(f, up, e) => <>
    <p><b>{rs(Math.abs(p.amount))}</b> · {slipNo(p) || '–'} · {day(p.paidOn)}</p><p>{p.amount > 0 ? t('Use this when it was entered by mistake. The fee becomes due again, and the payment stays in the list as cancelled.', 'गलती से भरा हो तो इसे चुनें। फीस फिर से बकाया होगी, और भुगतान सूची में "रद्द" लिखा रहेगा।') : t('The money given back will count as paid again.', 'लौटाया हुआ पैसा फिर से जमा माना जाएगा।')}</p><Field must autoFocus label={t('Reason', 'कारण')} value={f.reason} error={e.reason} onChange={up('reason')} /></>}</Small>
}
export function RefundDialog({ p, onClose, onDone }: { p: Payment } & Done) {
  const t = useT(), [tok] = useState(token)
  return <Small title={t('Give money back', 'पैसा लौटाएँ')} submit={t('Save', 'सेव करें')} first={{ amount: '', paidOn: today(), method: 'cash', reason: '' }} check={f => refundForm.safeParse({ ...f, token: tok })} send={f => api(`/fees/payments/${p.id}/refund`, 'POST', { ...f, token: tok })} onClose={onClose} onDone={onDone}>{(f, up, e) => <>
    <p>{t('From', 'इसमें से')} <b>{rs(p.amount)}</b> · {slipNo(p) || '–'} · {day(p.paidOn)}</p><p className="text-mut">{t('This amount will not become due again.', 'यह राशि फिर से बकाया नहीं होगी।')}</p><Field must autoFocus label={t('Amount given back (₹)', 'लौटाई गई राशि (₹)')} inputMode="numeric" value={f.amount} error={e.amount} onChange={up('amount')} />
    <Chips value={f.method} onChange={up('method')} items={[['cash', t('Cash', 'नकद')], ['qr', 'QR']]} /><Field must label={t('Date', 'तारीख')} type="date" max={today()} value={f.paidOn} error={e.paidOn} onChange={up('paidOn')} /><Field must label={t('Reason', 'कारण')} value={f.reason} error={e.reason} onChange={up('reason')} /></>}</Small>
}
export function PlanDialog({ a, onClose, onDone }: { a: Account } & Done) {
  const t = useT(), toast = useToast(), s = useSave(), p = a.plan!, now = today().slice(0, 7), last = p.endsOn.slice(0, 7), opts = months(now, last), kept = a.charges.filter(c => c.kind === 'part' && c.paid > 0 && p.type === 'year' && c.dueOn >= p.startOn), keptSum = kept.reduce((n, c) => n + c.amount, 0)
  const [f, set] = useState({ type: p.type as 'month' | 'year', amount: String(p.amount), from: opts.includes(addMonth(now)) ? addMonth(now) : opts[0] ?? now }), [parts, setParts] = useState<Part[]>(() => p.type === 'year' ? a.charges.filter(c => c.kind === 'part' && !c.paid && c.waived < c.amount && c.dueOn >= p.startOn).map(c => ({ dueOn: c.dueOn, amount: String(c.amount) })) : [])
  const rest = isNum(f.amount) ? String(Math.max(0, +f.amount - keptSum)) : '', remake = (amount: string, n = parts.length || 3) => setParts(isNum(amount) ? makeParts(String(Math.max(0, +amount - keptSum)), n, today(), p.endsOn) : [])
  const save = async () => { const b = { ...f, parts: f.type === 'year' ? parts : [] }, r = feePlanForm.safeParse(b); if (!r.success) return s.fail(errorsOf(r.error)); if (await s.run(() => api(`/fees/students/${a.student.id}/plan`, 'PUT', b))) { toast(t('Fee changed', 'फीस बदल गई')); onDone(); onClose() } }
  return <Dialog title={t('Change fee', 'फीस बदलें')} onClose={onClose}><Form save={s} submit={t('Change fee', 'फीस बदलें')} onSubmit={save}>
    <Chips value={f.type} onChange={type => { set({ ...f, type }); if (type === 'year' && !parts.length) remake(f.amount) }} items={[['month', t('Every month', 'हर महीने')], ['year', t('Fixed for the year', 'पूरे साल की')]]} />
    <Field must autoFocus label={f.type === 'month' ? t('New fee each month (₹)', 'हर महीने की नई फीस (₹)') : t('Fee for the year (₹)', 'साल की फीस (₹)')} inputMode="numeric" value={f.amount} error={s.errors.amount} check={v => isNum(v) ? null : 'Write the amount|राशि लिखें'} onChange={v => { s.clear('amount'); set({ ...f, amount: v }); if (f.type === 'year') remake(v) }} />
    {f.type === 'month' ? <Select label={t('From which month', 'किस महीने से')} value={f.from} error={s.errors.from} onChange={v => set({ ...f, from: v })} items={opts.map(m => [m, monthName(m)] as [string, string])} /> : <>{kept.length > 0 && <p className="text-sm">{t('Already paid instalments stay', 'जमा हो चुकी किस्तें रहेंगी')}: {kept.map(c => rs(c.amount)).join(', ')}</p>}<Parts total={rest} parts={parts} set={x => { s.clear('parts'); setParts(x) }} first={today()} last={p.endsOn} errors={s.errors} from={kept.length + 1} /></>}
    <p className={cx('text-sm text-mut')}>{f.type === p.type ? t('Older months and paid money do not change.', 'पुराने महीने और जमा पैसा नहीं बदलेगा।') : t('Paid money stays. Unpaid rows of the old fee from this month on are replaced.', 'जमा पैसा रहेगा। इस महीने से पुरानी फीस की बिना जमा लाइनें बदल जाएँगी।')}</p></Form></Dialog>
}

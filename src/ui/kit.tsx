import { createContext, type ComponentProps, type FormEvent, type ReactNode, useCallback, useContext, useEffect, useId, useRef, useState } from 'react'
import { ApiError } from '../api.ts'
import { useT } from '../lang.tsx'
import type { Errors } from '../../shared/rules.ts'

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ')
const box = 'w-full min-h-11 rounded-lg border bg-panel px-3 py-2 text-base outline-offset-0 transition-colors'

export function Button({ kind = 'plain', busy, className, children, ...p }: ComponentProps<'button'> & { kind?: 'plain' | 'main' | 'bad'; busy?: boolean }) {
  return <button type="button" {...p} disabled={p.disabled || busy} className={cx('inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border px-4 py-2 text-[15px] font-semibold transition active:scale-[.98] disabled:opacity-55', kind === 'main' ? 'border-btn bg-btn text-white hover:brightness-110' : 'border-line bg-panel hover:bg-soft', kind === 'bad' && 'text-bad', className)}>
    {busy && <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}{children}</button>
}
export const Tag = ({ tone = 'soft', children }: { tone?: 'ok' | 'warn' | 'bad' | 'soft'; children: ReactNode }) => <span className={cx('inline-block rounded-full px-2.5 py-0.5 text-[13px] font-semibold whitespace-nowrap', { ok: 'bg-okb text-ok', warn: 'bg-warnb text-warn', bad: 'bg-badb text-bad', soft: 'bg-soft' }[tone])}>{children}</span>
export const Head = ({ title, sub, children }: { title: ReactNode; sub?: ReactNode; children?: ReactNode }) => <div className="flex flex-wrap items-end justify-between gap-3"><div><h1>{title}</h1>{sub && <p className="mt-1 text-mut">{sub}</p>}</div>{children && <div className="flex flex-wrap items-center gap-2">{children}</div>}</div>
export const Section = ({ title, side, children }: { title: ReactNode; side?: ReactNode; children: ReactNode }) => <section className="grid content-start gap-3"><div className="flex items-center justify-between gap-3"><h2>{title}</h2>{side}</div>{children}</section>
export const Bones = ({ rows = 5 }) => <div className="grid gap-3" aria-busy="true">{Array.from({ length: rows }, (_, i) => <div key={i} className="h-12 animate-pulse rounded-lg bg-soft" style={{ width: `${100 - (i % 3) * 9}%` }} />)}</div>
export const Empty = ({ children, action }: { children: ReactNode; action?: ReactNode }) => <div className="grid justify-items-center gap-3 rounded-xl border border-dashed border-line px-4 py-10 text-center text-mut"><p>{children}</p>{action}</div>
export function Failed({ error, retry }: { error: ApiError; retry: () => void }) { const t = useT(); return <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-badb px-4 py-3 text-bad"><b>{t(error.message)}</b><Button onClick={retry}>{t('Try again', 'फिर कोशिश करें')}</Button></div> }
export const Facts = ({ rows }: { rows: [string, ReactNode][] }) => <dl className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-x-6 gap-y-4">{rows.map(([k, v]) => <div key={k}><dt className="text-sm text-mut">{k}</dt><dd className="font-semibold break-words tabular-nums">{v || '–'}</dd></div>)}</dl>
export const Chips = <T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: [T, string][] }) => <div className="flex flex-wrap gap-2" role="group">{items.map(([k, l]) => <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)} className={cx('min-h-11 rounded-full border px-4 text-[15px] font-semibold transition', value === k ? 'border-btn bg-btn text-white' : 'border-line hover:bg-soft')}>{l}</button>)}</div>

/** A labelled box that shows what is wrong as soon as the person leaves it, and a tick when it is right. */
type FieldProps = Omit<ComponentProps<'input'>, 'onChange' | 'value'> & { label: string; value: string; onChange: (v: string) => void; error?: string; check?: (v: string) => string | null; hint?: ReactNode; count?: number; must?: boolean; side?: ReactNode }
export function Field({ label, value, onChange, error, check, hint, count, must, side, className, ...p }: FieldProps) {
  const t = useT(), id = useId(), [left, setLeft] = useState(false), own = value.trim() && check ? check(value) : null
  const show = error ?? (left && own ? own : ''), good = !show && !!value.trim() && !!check && !own
  return <div className={cx('grid content-start gap-1', className)}>
    <label htmlFor={id} className="flex justify-between gap-2 text-sm font-semibold"><span>{label}{must && <span className="text-bad" aria-hidden> *</span>}</span>{count && value ? <span className={cx('font-medium tabular-nums', good ? 'text-ok' : 'text-mut')}>{value.replace(/\D/g, '').length}/{count}</span> : null}</label>
    <div className="relative"><input {...p} id={id} value={value} required={false} aria-required={must} aria-invalid={!!show} aria-describedby={id + 'm'} onChange={e => onChange(e.target.value)} onBlur={e => { setLeft(true); p.onBlur?.(e) }} className={cx(box, show ? 'border-bad' : good ? 'border-ok' : 'border-line', (good || !!side) && 'pr-11')} />
      {side ?? (good && <svg viewBox="0 0 20 20" className="pop pointer-events-none absolute top-3 right-3 size-5 fill-none stroke-ok stroke-[2.5]" aria-hidden><path d="M4 10l4 4 8-9" /></svg>)}</div>
    <div id={id + 'm'} aria-live="polite" className={cx('text-sm empty:hidden', show ? 'font-medium text-bad' : 'text-mut')}>{show && t(show)}{(!show || (hint && typeof hint !== 'string')) && <> {hint}</>}</div>
  </div>
}
export function Select({ label, value, onChange, error, items, must, className }: { label: string; value: string; onChange: (v: string) => void; error?: string; items: [string | number, string][]; must?: boolean; className?: string }) {
  const id = useId(), t = useT()
  return <div className={cx('grid content-start gap-1', className)}><label htmlFor={id} className="text-sm font-semibold">{label}{must && <span className="text-bad" aria-hidden> *</span>}</label><select id={id} value={value} aria-invalid={!!error} onChange={e => onChange(e.target.value)} className={cx(box, error ? 'border-bad' : 'border-line')}>{items.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>{error && <div role="alert" className="text-sm font-medium text-bad">{t(error)}</div>}</div>
}

/** A box for more than one line. */
export function TextBox({ label, value, onChange, error, must, rows = 4, ...p }: Omit<ComponentProps<'textarea'>, 'onChange' | 'value'> & { label: string; value: string; onChange: (v: string) => void; error?: string; must?: boolean }) {
  const id = useId(), t = useT()
  return <div className="grid content-start gap-1"><label htmlFor={id} className="text-sm font-semibold">{label}{must && <span className="text-bad" aria-hidden> *</span>}</label><textarea {...p} id={id} rows={rows} value={value} aria-required={must} aria-invalid={!!error} aria-describedby={id + 'm'} onChange={e => onChange(e.target.value)} className={cx(box, error ? 'border-bad' : 'border-line')} />{error && <div id={id + 'm'} role="alert" className="text-sm font-medium text-bad">{t(error)}</div>}</div>
}

/** Runs a save once at a time, shows server messages in the right boxes, and moves to the first wrong one. */
export function useSave() {
  const t = useT(), toast = useToast(), [busy, setBusy] = useState(false), [errors, setErrors] = useState<Errors>({}), now = useRef(false), form = useRef<HTMLFormElement>(null)
  const fail = useCallback((f: Errors) => { setErrors(f); setTimeout(() => { const e = form.current?.querySelector<HTMLElement>('[aria-invalid=true]'); e?.focus(); e?.parentElement?.classList.add('nudge'); setTimeout(() => e?.parentElement?.classList.remove('nudge'), 300) }) }, [])
  const run = async (work: () => Promise<unknown>) => {
    if (now.current) return false
    now.current = true; setBusy(true); setErrors({})
    try { await work(); return true }
    catch (e) { if (e instanceof ApiError) { fail(e.fields); toast(t(e.message), 'bad') } else { console.error(e); toast(t('Something went wrong|कुछ गड़बड़ हुई'), 'bad') } return false }
    finally { now.current = false; setBusy(false) }
  }
  return { busy, errors, fail, run, form, clear: (k: string) => setErrors(e => { if (!e[k]) return e; const { [k]: _, ...r } = e; return r }) }
}

export function Dialog({ title, onClose, children, dirty, wide }: { title: string; onClose: () => void; children: ReactNode; dirty?: boolean; wide?: boolean }) {
  const r = useRef<HTMLDialogElement>(null), t = useT(), [ask, setAsk] = useState(false)
  useEffect(() => { const d = r.current!; if (!d.open) d.showModal(); return () => d.close() }, [])
  useEffect(() => { if (!dirty) return; const f = (e: BeforeUnloadEvent) => e.preventDefault(); addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f) }, [dirty])
  const leave = () => dirty ? setAsk(true) : onClose()
  return <dialog ref={r} aria-label={title} onCancel={e => { e.preventDefault(); leave() }} className={cx('pop max-h-[calc(100dvh-20px)] w-[calc(100vw-20px)] overflow-y-auto rounded-2xl bg-panel p-5 sm:p-6', wide ? 'max-w-3xl' : 'max-w-lg')}>
    <div className="mb-4 flex items-start justify-between gap-3"><h2 className="text-[22px]">{title}</h2><button type="button" onClick={leave} aria-label={t('Close', 'बंद करें')} className="grid size-11 flex-none place-items-center rounded-lg text-2xl leading-none hover:bg-soft">×</button></div>
    {ask && <div role="alert" className="pop mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-warnb p-3 text-warn"><b>{t('Close without saving?', 'बिना सेव किए बंद करें?')}</b><span className="flex gap-2"><Button onClick={() => setAsk(false)}>{t('Keep writing', 'लिखते रहें')}</Button><Button kind="bad" onClick={onClose}>{t('Close', 'बंद करें')}</Button></span></div>}
    {children}</dialog>
}
export function Form({ save, onSubmit, children, submit, onCancel }: { save: ReturnType<typeof useSave>; onSubmit: () => void; children: ReactNode; submit: string; onCancel?: () => void }) {
  const t = useT()
  return <form ref={save.form} noValidate className="grid gap-4" onSubmit={(e: FormEvent) => { e.preventDefault(); onSubmit() }}>{children}<div className="flex flex-wrap gap-2"><Button kind="main" type="submit" busy={save.busy}>{save.busy ? t('Saving…', 'सेव हो रहा है…') : submit}</Button>{onCancel && <Button onClick={onCancel}>{t('Cancel', 'रद्द')}</Button>}</div></form>
}
export function Confirm({ title, text, yes, onYes, onClose, bad }: { title: string; text: string; yes: string; onYes: () => Promise<unknown>; onClose: () => void; bad?: boolean }) {
  const s = useSave(), t = useT()
  return <Dialog title={title} onClose={onClose}><p className="mb-5">{text}</p><div className="flex gap-2"><Button kind={bad ? 'bad' : 'main'} busy={s.busy} onClick={async () => { if (await s.run(onYes)) onClose() }}>{yes}</Button><Button onClick={onClose}>{t('Cancel', 'रद्द')}</Button></div></Dialog>
}

type Toast = { id: number; text: string; tone: 'ok' | 'bad' }
const TC = createContext<(text: string, tone?: 'ok' | 'bad') => void>(() => {})
export const useToast = () => useContext(TC)
export function Toasts({ children }: { children: ReactNode }) {
  const [l, set] = useState<Toast[]>([]), n = useRef(0), pop = useRef<HTMLDivElement>(null)
  const add = useCallback((text: string, tone: 'ok' | 'bad' = 'ok') => { const id = ++n.current; set(x => [...x.slice(-2), { id, text, tone }]); setTimeout(() => set(x => x.filter(y => y.id !== id)), tone === 'bad' ? 6000 : 3500) }, [])
  // A popover sits above open dialogs; showing it again puts it on top of a dialog opened later.
  useEffect(() => { const p = pop.current; if (!p) return; try { p.hidePopover() } catch {} if (l.length) p.showPopover() }, [l])
  return <TC value={add}>{children}<div ref={pop} popover="manual" role="status" className="fixed inset-x-4 top-auto bottom-24 mx-auto w-fit max-w-[calc(100vw-32px)] overflow-visible border-0 bg-transparent p-0">{l.map(x => <div key={x.id} className={cx('pop mt-2 rounded-xl px-4 py-3 font-medium shadow-lg', x.tone === 'ok' ? 'bg-[#101a33] text-white' : 'bg-[#b4232c] text-white')}>{x.text}</div>)}</div></TC>
}
export const initials = (name: string) => name.split(' ').map(w => [...w][0]).join('').slice(0, 2)
export const Face = ({ id, name, big, tall }: { id: number | null; name: string; big?: boolean; /** Big enough to know the face. */ tall?: boolean }) => { const c = cx('flex-none rounded-lg bg-soft object-cover font-bold text-blue', big ? 'h-36 w-28 text-4xl' : tall ? 'h-20 w-[62px] bg-panel text-xl' : 'h-11 w-[34px] text-sm'); return id ? <img src={`/api/files/${id}`} alt="" className={c} /> : <span aria-hidden className={cx(c, 'grid place-items-center')}>{initials(name)}</span> }
export const Stat = ({ n, label, onClick }: { n: ReactNode; label: string; onClick?: () => void }) => onClick ? <button type="button" onClick={onClick} className="group py-3.5 pr-3 text-start"><b className="block text-[28px] leading-tight tabular-nums group-hover:text-blue">{n}</b><span className="text-sm font-semibold text-blue">{label} ›</span></button> : <div className="py-3.5 pr-3"><b className="block text-[28px] leading-tight tabular-nums">{n}</b><span className="text-sm text-mut">{label}</span></div>

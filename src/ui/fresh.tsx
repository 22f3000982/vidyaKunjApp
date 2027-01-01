// Keeps an open app in step with a new version, and never leaves anyone on a white page.
import { Component, lazy, type ComponentType, type ReactNode, useEffect, useState } from 'react'
import { useT } from '../lang.tsx'
import { Button } from './kit.tsx'

/** After an update the files of the old version are gone. The page then opens again by itself, but not over and over. */
export function part<T extends ComponentType<any>>(get: () => Promise<{ default: T }>) {
  return lazy(() => get().catch(e => {
    let last = 0; try { last = +(sessionStorage.vkAgain ?? 0) } catch {}
    if (!navigator.onLine || Date.now() - last < 30_000) throw e
    try { sessionStorage.vkAgain = String(Date.now()) } catch { throw e }
    location.reload(); return new Promise<never>(() => {})
  }))
}
function Broken() {
  const t = useT()
  return <div role="alert" className="mx-auto grid max-w-lg justify-items-start gap-4 p-6"><h1>{t('This page did not open', 'यह पेज नहीं खुला')}</h1><p>{navigator.onLine ? t('What you saved is safe. Open it again.', 'जो सेव किया था वह सुरक्षित है। फिर से खोलें।') : t('There is no internet. Connect and open it again.', 'Internet नहीं है। जोड़कर फिर से खोलें।')}</p><div className="flex flex-wrap gap-2"><Button kind="main" onClick={() => location.reload()}>{t('Open again', 'फिर से खोलें')}</Button><Button onClick={() => location.assign('/')}>{t('Go to home', 'होम पर जाएँ')}</Button></div></div>
}
/** Shows a way out when something breaks. Going to another page tries again. */
export class Guard extends Component<{ at: string; children: ReactNode }, { bad: string | null }> {
  state = { bad: null as string | null }
  static getDerivedStateFromError() { return { bad: '?' } }
  static getDerivedStateFromProps(p: { at: string }, s: { bad: string | null }) { return s.bad === null ? null : s.bad === '?' ? { bad: p.at } : s.bad !== p.at ? { bad: null } : null }
  componentDidCatch(e: unknown) { console.error(e) }
  render() { return this.state.bad === null ? this.props.children : <Broken /> }
}
const mine = () => document.querySelector<HTMLScriptElement>('script[type=module][src*="/assets/"]')?.getAttribute('src')
/** Looks at the front page when someone comes back to the app. This is a plain file, so it costs nothing of the daily limit. */
export function NewVersion() {
  const t = useT(), [on, setOn] = useState(false)
  useEffect(() => {
    const src = mine(); if (!src || on) return
    let last = Date.now()
    const look = async () => { if (document.hidden || Date.now() - last < 60_000) return; last = Date.now(); try { const r = await fetch('/', { cache: 'no-cache' }), x = await r.text(); if (r.ok && x.includes('/assets/') && !x.includes(src)) setOn(true) } catch {} }
    document.addEventListener('visibilitychange', look); const k = setInterval(look, 10 * 60_000)
    return () => { document.removeEventListener('visibilitychange', look); clearInterval(k) }
  }, [on])
  return on ? <div role="status" className="pop flex flex-wrap items-center justify-between gap-3 border-b border-line bg-okb px-4 py-2 text-ok lg:px-8"><b>{t('A new version of the app is here.', 'ऐप का नया version आया है।')}</b><Button kind="main" onClick={() => location.reload()}>{t('Open it', 'अभी खोलें')}</Button></div> : null
}

import { createContext, type ReactNode, useContext, useEffect, useState } from 'react'

type Lang = 'en' | 'hi'
const C = createContext<{ lang: Lang; flip: () => void }>({ lang: 'en', flip: () => {} })
export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, set] = useState<Lang>(() => { try { return localStorage.vkLang === 'hi' ? 'hi' : 'en' } catch { return 'en' } })
  useEffect(() => { document.documentElement.lang = lang; try { localStorage.vkLang = lang } catch {} }, [lang])
  return <C value={{ lang, flip: () => set(l => l === 'en' ? 'hi' : 'en') }}>{children}</C>
}
/** t('Save', 'सहेजें') or t('Save|सहेजें'). */
export function useT() {
  const { lang } = useContext(C)
  return (en: string, hi?: string) => { const [a, b] = hi === undefined ? en.split('|') : [en, hi]; return lang === 'hi' ? b ?? a : a }
}
export const LangButton = ({ className = '' }) => { const { lang, flip } = useContext(C); return <button type="button" onClick={flip} className={'min-h-11 rounded-lg border border-line px-3 text-[15px] font-semibold ' + className}>{lang === 'hi' ? 'English' : 'हिंदी'}</button> }
export const day = (iso: string | null | undefined, lang = document.documentElement.lang) => iso ? new Date(iso.length === 10 ? iso + 'T00:00:00' : iso).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '–'
export const rs = (n: number) => '₹' + n.toLocaleString('en-IN')

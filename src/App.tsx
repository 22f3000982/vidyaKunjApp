import { lazy, type ReactNode, Suspense, useEffect, useState } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { api, ApiError } from './api.ts'
import { LangButton, useT } from './lang.tsx'
import { Login, NewPassword, Setup } from './pages/Login.tsx'
import { Lost } from './pages/shared.tsx'
import type { Me } from './types.ts'
import { Bones, Button, cx, Failed } from './ui/kit.tsx'

// Each side of the app is its own file, so a student's phone never downloads the office pages.
const Office = lazy(() => import('./pages/Office.tsx')), Mine = lazy(() => import('./pages/Mine.tsx')), Class = lazy(() => import('./pages/Class.tsx')), Top = lazy(() => import('./pages/Top.tsx'))

const ICON: Record<string, string> = { home: 'M3 11l9-7 9 7v9h-6v-6H9v6H3z', students: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c0-4 3-7 7-7s7 3 7 7M17 4a4 4 0 010 7M19 14c2 1 3 4 3 7', batches: 'M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v6H3zM14 15h7v6h-7z', teachers: 'M2 9l10-5 10 5-10 5zM6 11v5c3 3 9 3 12 0v-5', people: 'M6 11h12v10H6zM8 11V8a4 4 0 018 0v3', log: 'M12 7v5l4 2M12 3a9 9 0 100 18 9 9 0 000-18z', fees: 'M7 5h10M7 9h10M7 5c7 0 7 8 0 8l8 7', register: 'M5 3h14v18H5zM9 8h6M9 12h6M9 16h4', profile: 'M12 11a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 3-7 8-7s8 3 8 7', key: 'M15 9a4 4 0 11-8 0 4 4 0 018 0zM11 13v8M11 17h3' }
type Item = [to: string, icon: string, en: string, hi: string]
const OFFICE: Item[] = [['/', 'home', 'Home', 'होम'], ['/students', 'students', 'Students', 'छात्र'], ['/fees', 'fees', 'Fees', 'फीस'], ['/register', 'register', 'Day register', 'रोज़ का रजिस्टर'], ['/batches', 'batches', 'Batches', 'बैच'], ['/teachers', 'teachers', 'Teachers', 'शिक्षक']]
const PASS: Item = ['/password', 'key', 'Password', 'पासवर्ड']
const NAV: Record<Me['role'], Item[]> = {
  owner: [...OFFICE, ['/admins', 'people', 'Admins', 'एडमिन'], ['/activity', 'log', 'Activity log', 'गतिविधि लॉग'], PASS], admin: [...OFFICE, PASS],
  teacher: [['/', 'home', 'My batches', 'मेरे बैच'], ['/students', 'students', 'My students', 'मेरे छात्र'], PASS], student: [['/', 'home', 'Home', 'होम'], ['/fees', 'fees', 'Fees', 'फीस'], ['/profile', 'profile', 'Profile', 'प्रोफ़ाइल']],
}

function Shell({ me, onOut, children }: { me: Me; onOut: () => void; children: ReactNode }) {
  const t = useT(), [open, setOpen] = useState(false), at = useLocation(), items = NAV[me.role]
  useEffect(() => { setOpen(false); scrollTo(0, 0) }, [at.pathname])
  useEffect(() => { if (!open) return; const f = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false); addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [open])
  const link = ([to, icon, en, hi]: Item, low = false) => <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => low ? cx('grid justify-items-center gap-0.5 py-2 text-[13px]', isActive ? 'font-bold text-blue' : 'text-mut') : cx('flex min-h-11 items-center gap-3 rounded-lg px-3 text-[15px] transition-colors', isActive ? 'bg-white font-semibold text-navy' : 'hover:bg-white/10')}>
    <svg viewBox="0 0 24 24" className="size-5 flex-none fill-none stroke-current stroke-[1.8]" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={ICON[icon]} /></svg><span>{t(en, hi)}</span></NavLink>
  const student = me.role === 'student'
  return <div className="min-h-dvh lg:grid lg:grid-cols-[232px_minmax(0,1fr)]">
    {open && <button type="button" aria-label={t('Close menu', 'मेनू बंद करें')} onClick={() => setOpen(false)} className="fixed inset-0 z-20 bg-black/50 lg:hidden" />}
    <nav className={cx('fixed inset-y-0 left-0 z-30 flex w-64 flex-col gap-1 overflow-y-auto bg-navy p-3 text-[#dbe5ff] transition-transform lg:sticky lg:top-0 lg:h-dvh lg:w-auto lg:translate-x-0 lg:visible', open ? 'translate-x-0' : 'invisible -translate-x-full')}>
      <Link to="/" className="mb-3 flex items-center gap-3 px-1 text-lg font-bold text-white"><span className="grid h-14 w-12 flex-none grid-rows-[minmax(0,1fr)] rounded-lg bg-white p-1"><img src="/logo.png" alt="" className="h-full w-full object-contain" /></span>Vidya Kunj</Link>
      {items.map(i => link(i))}
      <button type="button" onClick={onOut} className="mt-auto min-h-11 rounded-lg px-3 text-start text-[15px] hover:bg-white/10">{t('Log out', 'लॉग आउट')}</button>
    </nav>
    <div className={cx('min-w-0', student && 'pb-20 lg:pb-0')}>
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-line bg-bg px-4 py-2.5 lg:px-8">
        <button type="button" aria-label={t('Open menu', 'मेनू खोलें')} aria-expanded={open} onClick={() => setOpen(true)} className="grid size-11 flex-none place-items-center rounded-lg border border-line lg:hidden"><svg viewBox="0 0 24 24" className="size-5 stroke-current stroke-2" aria-hidden><path d="M4 7h16M4 12h16M4 17h16" /></svg></button>
        <b className="mr-auto truncate">{me.name}</b><LangButton />
      </header>
      <main className="mx-auto grid max-w-[1180px] content-start gap-7 px-4 py-6 lg:px-8 lg:py-8"><Suspense fallback={<Bones />}>{children}</Suspense></main>
    </div>
    {student && <nav className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-3 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] lg:hidden">{items.map(i => link(i, true))}</nav>}
  </div>
}

export function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined), [down, setDown] = useState<ApiError | null>(null), go = useNavigate(), at = useLocation()
  const load = () => { setDown(null); return api<Me>('/me').then(setMe, e => e.status === 401 ? setMe(null) : setDown(e)) }
  useEffect(() => { load() }, [])
  if (down) return <div className="mx-auto max-w-lg p-6"><Failed error={down} retry={load} /></div>
  if (me === undefined) return <div className="mx-auto max-w-lg p-6"><Bones /></div>
  const enter = async () => { await load(); go('/', { replace: true }) }
  if (!me) return at.pathname === '/setup' ? <Setup onIn={enter} /> : <Login onIn={enter} />
  const out = async () => { try { await api('/logout', 'POST') } catch {} setMe(null); go('/', { replace: true }) }
  if (me.mustChange) return <div className="mx-auto grid max-w-lg gap-6 p-6"><NewPassword me={me} first onDone={load} /><Button onClick={out}>Log out / लॉग आउट</Button></div>
  const office = me.role === 'owner' || me.role === 'admin'
  return <Shell me={me} onOut={out}><Routes>
    {office && <Route path="/*" element={<Office />} />}
    {me.role === 'owner' && <Route path="/admins" element={<Top page="admins" />} />}
    {me.role === 'owner' && <Route path="/activity" element={<Top page="log" />} />}
    {me.role === 'teacher' && <Route path="/*" element={<Class />} />}
    {me.role === 'student' && <Route path="/*" element={<Mine active={me.active} />} />}
    {me.role !== 'student' && <Route path="/password" element={<NewPassword me={me} onDone={async () => go('/')} />} />}
    <Route path="/setup" element={<Navigate to="/" replace />} />
    <Route path="*" element={<Lost />} />
  </Routes></Shell>
}

import { Fragment, type ReactNode, Suspense, useEffect, useState } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { api, get, ApiError, refresh } from './api.ts'
import { LangButton, useT } from './lang.tsx'
import { Login, NewPassword, Setup } from './pages/Login.tsx'
import { Lost } from './pages/shared.tsx'
import type { Me } from './types.ts'
import { Guard, NewVersion, part } from './ui/fresh.tsx'
import { Bones, Button, cx, Failed } from './ui/kit.tsx'

// Each side of the app is its own file, so a student's phone never downloads the office pages.
const Office = part(() => import('./pages/Office.tsx')), Mine = part(() => import('./pages/Mine.tsx')), Class = part(() => import('./pages/Class.tsx')), Top = part(() => import('./pages/Top.tsx')), Security = part(() => import('./pages/Security.tsx').then(m => ({ default: m.Security }))), Find = part(() => import('./pages/Find.tsx')), QuickPay = part(() => import('./pages/feeForms.tsx').then(m => ({ default: m.QuickPay })))

const ICON: Record<string, string> = { home: 'M3 11l9-7 9 7v9h-6v-6H9v6H3z', students: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c0-4 3-7 7-7s7 3 7 7M17 4a4 4 0 010 7M19 14c2 1 3 4 3 7', batches: 'M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v6H3zM14 15h7v6h-7z', teachers: 'M2 9l10-5 10 5-10 5zM6 11v5c3 3 9 3 12 0v-5', people: 'M6 11h12v10H6zM8 11V8a4 4 0 018 0v3', log: 'M12 7v5l4 2M12 3a9 9 0 100 18 9 9 0 000-18z', fees: 'M7 5h10M7 9h10M7 5c7 0 7 8 0 8l8 7', register: 'M5 3h14v18H5zM9 8h6M9 12h6M9 16h4', spends: 'M12 3v12M7 10l5 5 5-5M4 20h16', salary: 'M3 7h18v11H3zM12 15a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM6 10v5M18 10v5', report: 'M4 20h16M7 17v-5M12 17V6M17 17v-8', review: 'M4 12l5 5L20 6', notes: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7', bell: 'M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4', alert: 'M12 3l10 18H2zM12 10v5M12 18v.1', phone: 'M7 2h10v20H7zM11 18h2', download: 'M12 4v11M7 10l5 5 5-5M5 20h14', tests: 'M6 3h12v18H6zM9 8l1.5 1.5L13 7M9 14l1.5 1.5L13 13M15 9h1M15 15h1', week: 'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4M8 14h3M13 14h3M8 17h3', profile: 'M12 11a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 3-7 8-7s8 3 8 7', key: 'M15 9a4 4 0 11-8 0 4 4 0 018 0zM11 13v8M11 17h3' }
type Item = [to: string, icon: string, en: string, hi: string]
const OFFICE: Item[] = [['/', 'home', 'Home', 'होम'], ['/students', 'students', 'Students', 'छात्र'], ['/teachers', 'teachers', 'Teachers', 'शिक्षक'], ['/batches', 'batches', 'Batches', 'बैच'], ['/timetable', 'week', 'Timetable', 'टाइमटेबल'], ['/tests', 'tests', 'Tests', 'टेस्ट'], ['/notes', 'notes', 'Notes', 'नोट्स'], ['/notices', 'bell', 'Notices', 'सूचनाएँ'], ['/discipline', 'alert', 'Discipline', 'अनुशासन'], ['/fees', 'fees', 'Fees', 'फीस'], ['/register', 'register', 'Day register', 'रोज़ का रजिस्टर'], ['/spends', 'spends', 'Expenses', 'खर्च'], ['/salary', 'salary', 'Salary', 'वेतन'], ['/report', 'report', 'Monthly report', 'महीने की रिपोर्ट']]
/** A heading goes above the page that starts each group. */
const GROUP: Record<string, [string, string]> = { '/students': ['People', 'लोग'], '/batches': ['Studies', 'पढ़ाई'], '/notices': ['Messages', 'संदेश'], '/fees': ['Money', 'पैसा'], '/stats': ['Only you', 'सिर्फ़ आप'], '/password': ['Account', 'खाता'] }
/** What fits in the bar at the bottom of a student's phone. The rest is in the menu. */
const BAR = ['/', '/results', '/notes', '/fees', '/profile'], ACTIVE_ONLY = ['/online', '/notes', '/notices', '/timetable']
/** The same for the office. Taking a payment sits in the middle, and the menu at the end. */
const WORK = ['/', '/students', '/tests']
/** Pages that only show things, so they may load again after a payment. */
const SHOWS = /^\/(|students|fees|register|report|stats|students\/\d+(\/fees)?)$/
const PASS: Item = ['/password', 'key', 'Security', 'सुरक्षा']
const NAV: Record<Me['role'], Item[]> = {
  owner: [...OFFICE.slice(0, 3), ['/admins', 'people', 'Admins', 'एडमिन'], ...OFFICE.slice(3), ['/stats', 'report', 'Numbers and space', 'आँकड़े और जगह'], ['/backup', 'download', 'Backup', 'Backup'], ['/review', 'review', 'Check entries', 'एंट्री जाँचें'], ['/activity', 'log', 'Activity log', 'गतिविधि लॉग'], PASS], admin: [...OFFICE, PASS],
  teacher: [['/', 'home', 'My batches', 'मेरे बैच'], ['/students', 'students', 'My students', 'मेरे छात्र'], ['/tests', 'tests', 'Tests', 'टेस्ट'], ['/timetable', 'week', 'Timetable', 'टाइमटेबल'], ['/notes', 'notes', 'Notes', 'नोट्स'], ['/notices', 'bell', 'Notices', 'सूचनाएँ'], ['/discipline', 'alert', 'Discipline', 'अनुशासन'], ['/salary', 'salary', 'My salary', 'मेरा वेतन'], PASS], student: [['/', 'home', 'Home', 'होम'], ['/results', 'tests', 'Results', 'रिज़ल्ट'], ['/online', 'phone', 'Online tests', 'ऑनलाइन टेस्ट'], ['/notes', 'notes', 'Notes', 'नोट्स'], ['/notices', 'bell', 'Notices', 'सूचनाएँ'], ['/timetable', 'week', 'Classes', 'क्लास'], ['/fees', 'fees', 'Fees', 'फीस'], ['/profile', 'profile', 'Profile', 'प्रोफ़ाइल']],
}

function Shell({ me, onOut, children }: { me: Me; onOut: () => void; children: ReactNode }) {
  const t = useT(), [open, setOpen] = useState(false), [find, setFind] = useState(false), [pay, setPay] = useState(false), at = useLocation(), items = NAV[me.role].filter(i => me.role !== 'student' || me.active || !ACTIVE_ONLY.includes(i[0]))
  useEffect(() => { setOpen(false); scrollTo(0, 0) }, [at.pathname])
  useEffect(() => { if (!open) return; const f = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false); addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [open])
  useEffect(() => { if (me.role !== 'owner' && me.role !== 'admin') return; const f = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) { e.preventDefault(); setFind(true) } }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [me.role])
  const link = ([to, icon, en, hi]: Item, low = false) => <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => low ? cx('grid flex-1 justify-items-center gap-0.5 py-2 text-[13px]', isActive ? 'font-bold text-blue' : 'text-mut') : cx('flex min-h-11 items-center gap-3 rounded-lg px-3 text-[15px] transition-colors', isActive ? 'bg-white font-semibold text-navy' : 'hover:bg-white/10')}>
    <svg viewBox="0 0 24 24" className="size-5 flex-none fill-none stroke-current stroke-[1.8]" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={ICON[icon]} /></svg><span>{t(en, hi)}</span></NavLink>
  const low = 'grid flex-1 content-center justify-items-center gap-0.5 py-2 text-[13px] text-mut', student = me.role === 'student', office = me.role === 'owner' || me.role === 'admin'
  return <div className="min-h-dvh lg:grid lg:grid-cols-[232px_minmax(0,1fr)]">
    {open && <button type="button" aria-label={t('Close menu', 'मेनू बंद करें')} onClick={() => setOpen(false)} className="fixed inset-0 z-20 bg-black/50 lg:hidden" />}
    <nav className={cx('fixed inset-y-0 left-0 z-30 flex w-64 flex-col gap-1 overflow-y-auto bg-navy p-3 text-[#dbe5ff] transition-transform lg:sticky lg:top-0 lg:h-dvh lg:w-auto lg:translate-x-0 lg:visible', open ? 'translate-x-0' : 'invisible -translate-x-full')}>
      <Link to="/" className="mb-3 flex items-center gap-3 px-1 text-lg font-bold text-white"><span className="grid h-14 w-12 flex-none grid-rows-[minmax(0,1fr)] rounded-lg bg-white p-1"><img src="/logo.png" alt="" className="h-full w-full object-contain" /></span>Vidya Kunj</Link>
      {items.map(i => <Fragment key={i[0]}>{office && GROUP[i[0]] && <span className="mt-3 px-3 text-xs font-semibold text-[#9fb4e8]">{t(...GROUP[i[0]])}</span>}{link(i)}</Fragment>)}
      <button type="button" onClick={onOut} className="mt-auto min-h-11 rounded-lg px-3 text-start text-[15px] hover:bg-white/10">{t('Log out', 'लॉग आउट')}</button>
    </nav>
    <div className={cx('min-w-0', (student || office) && 'pb-20 lg:pb-0', office && '[--bar:calc(3.9rem+env(safe-area-inset-bottom))] lg:[--bar:0px]')}>
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-line bg-bg px-4 py-2.5 lg:px-8">
        <button type="button" aria-label={t('Open menu', 'मेनू खोलें')} aria-expanded={open} onClick={() => setOpen(true)} className={cx('size-11 flex-none place-items-center rounded-lg border border-line lg:hidden', office ? 'hidden' : 'grid')}><svg viewBox="0 0 24 24" className="size-5 stroke-current stroke-2" aria-hidden><path d="M4 7h16M4 12h16M4 17h16" /></svg></button>
        <b className="mr-auto truncate">{me.name}</b>
        {office && <button type="button" onClick={() => setFind(true)} aria-label={t('Search', 'खोजें')} className="flex size-11 flex-none items-center justify-center gap-2.5 rounded-lg border border-line text-mut hover:bg-soft sm:w-64 sm:justify-start sm:px-3.5"><svg viewBox="0 0 24 24" className="size-5 flex-none fill-none stroke-current stroke-2" strokeLinecap="round" aria-hidden><path d="M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l5 5" /></svg><span className="hidden sm:inline">{t('Search students', 'छात्र खोजें')}</span><kbd className="ml-auto hidden text-xs lg:inline">Ctrl K</kbd></button>}
        <LangButton />
      </header><NewVersion />
      <main className="mx-auto grid max-w-[1180px] content-start gap-7 px-4 py-6 lg:px-8 lg:py-8"><Guard at={at.pathname}><Suspense fallback={<Bones />}>{children}</Suspense></Guard></main>
    </div>
    {student && <nav className="fixed inset-x-0 bottom-0 z-10 flex border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] lg:hidden">{items.filter(i => BAR.includes(i[0])).map(i => link(i, true))}</nav>}
    {office && <nav aria-label={t('Main', 'मुख्य')} className="fixed inset-x-0 bottom-0 z-10 flex border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] lg:hidden">{items.filter(i => WORK.includes(i[0])).flatMap(i => i[0] === '/tests' ? [<button key="pay" type="button" onClick={() => setPay(true)} className={low}><svg viewBox="0 0 24 24" className="-my-1 size-7 flex-none rounded-full bg-btn p-1.5 fill-none stroke-white stroke-[2.4]" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={ICON.fees} /></svg><span className="font-semibold text-ink">{t('Take fee', 'फीस लें')}</span></button>, link(i, true)] : [link(i, true)])}
      <button type="button" onClick={() => setOpen(true)} aria-expanded={open} className={low}><svg viewBox="0 0 24 24" className="size-5 stroke-current stroke-2" strokeLinecap="round" aria-hidden><path d="M4 7h16M4 12h16M4 17h16" /></svg><span>{t('Menu', 'मेनू')}</span></button></nav>}
    <Suspense>{find && <Find pages={items.map(i => [i[0], i[2], i[3]])} onClose={() => setFind(false)} />}{pay && <QuickPay onClose={() => setPay(false)} onDone={() => { if (SHOWS.test(at.pathname)) refresh() }} />}</Suspense>
  </div>
}

export function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined), [down, setDown] = useState<ApiError | null>(null), go = useNavigate(), at = useLocation()
  const load = () => { setDown(null); return get<Me>('/me').then(m => { try { localStorage.vkWho = m.mustChange ? '' : m.role === 'owner' || m.role === 'admin' ? 'office' : m.role } catch {} setMe(m) }, e => e.status === 401 ? setMe(null) : setDown(e)) }
  useEffect(() => { load() }, [])
  if (down) return <div className="mx-auto max-w-lg p-6"><Failed error={down} retry={load} /></div>
  if (me === undefined) return <div className="mx-auto max-w-lg p-6"><Bones /></div>
  const enter = async () => { await load(); go('/', { replace: true }) }
  if (!me) return at.pathname === '/setup' ? <Setup onIn={enter} /> : <Login onIn={enter} />
  const out = async () => { try { await api('/logout', 'POST') } catch {} try { localStorage.removeItem('vkWho') } catch {} setMe(null); go('/', { replace: true }) }
  if (me.mustChange) return <div className="mx-auto grid max-w-lg gap-6 p-6"><NewPassword me={me} first onDone={load} /><Button onClick={out}>Log out / लॉग आउट</Button></div>
  const office = me.role === 'owner' || me.role === 'admin'
  return <Shell me={me} onOut={out}><Routes>
    {office && <Route path="/*" element={<Office />} />}
    {me.role === 'owner' && <Route path="/admins" element={<Top page="admins" />} />}
    {me.role === 'owner' && <Route path="/activity" element={<Top page="log" />} />}
    {me.role === 'owner' && <Route path="/stats" element={<Top page="stats" />} />}
    {me.role === 'owner' && <Route path="/backup" element={<Top page="backup" />} />}
    {me.role === 'owner' && <Route path="/review" element={<Top page="review" />} />}
    {me.role === 'teacher' && <Route path="/*" element={<Class />} />}
    {me.role === 'student' && <Route path="/*" element={<Mine active={me.active} />} />}
    {me.role !== 'student' && <Route path="/password" element={<Security me={me} onPassword={async () => go('/')} />} />}
    <Route path="/setup" element={<Navigate to="/" replace />} />
    <Route path="*" element={<Lost />} />
  </Routes></Shell>
}

import './app.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { warm } from './api.ts'
import { App } from './App.tsx'
import { LangProvider } from './lang.tsx'
import { Guard } from './ui/fresh.tsx'
import { Toasts } from './ui/kit.tsx'

// The first page of the last login on this device is asked for right away, together with who is logged in.
const FIRST: Record<string, [() => Promise<unknown>, string[]]> = {
  student: [() => import('./pages/Mine.tsx'), ['/my', '/my/fees', '/my/online', '/notices', '/timetable', '/my/coming']],
  office: [() => import('./pages/Office.tsx'), ['/home']], teacher: [() => import('./pages/Class.tsx'), ['/notices', '/timetable']],
}
let who = ''; try { who = localStorage.vkWho ?? '' } catch {}
const first = FIRST[who]
warm('/me', ...(first && location.pathname === '/' ? first[1] : [])); first?.[0]().catch(() => {}) // App.tsx asks for it again

createRoot(document.getElementById('root')!).render(<StrictMode><LangProvider><Toasts><BrowserRouter><Guard at="app"><App /></Guard></BrowserRouter></Toasts></LangProvider></StrictMode>)

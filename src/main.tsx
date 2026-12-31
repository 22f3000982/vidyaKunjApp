import './app.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { App } from './App.tsx'
import { LangProvider } from './lang.tsx'
import { Toasts } from './ui/kit.tsx'

createRoot(document.getElementById('root')!).render(<StrictMode><LangProvider><Toasts><BrowserRouter><App /></BrowserRouter></Toasts></LangProvider></StrictMode>)

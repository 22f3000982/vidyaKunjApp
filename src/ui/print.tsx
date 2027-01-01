import { type ReactNode, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

export type Paper = 'slip' | 'a4' | 'a4wide' | 'cards'
const PAGE = { slip: '@page{size:80mm 200mm;margin:3mm}', a4: '@page{size:A4;margin:14mm}', a4wide: '@page{size:A4 landscape;margin:12mm}', /* ten bank-size cards */ cards: '@page{size:A4;margin:7mm 17mm}' }
/** Puts its content on paper by itself. The phone or computer can also save that paper as a PDF. */
export function Print({ paper, title, onDone, children }: { paper: Paper; title: string; onDone: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), done = useRef(onDone); done.current = onDone
  useEffect(() => {
    let live = true; const old = document.title, end = () => done.current()
    addEventListener('afterprint', end); document.title = title // the PDF gets this name
    Promise.all([...box.current!.querySelectorAll('img')].map(i => i.decode().catch(() => {}))).then(() => { if (live) print() })
    return () => { live = false; document.title = old; removeEventListener('afterprint', end) }
  }, [])
  return createPortal(<div ref={box} className="sheet"><style>{PAGE[paper]}</style>{children}</div>, document.body)
}

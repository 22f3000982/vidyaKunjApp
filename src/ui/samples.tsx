// Small drawn examples of a good and a bad picture. Drawings, not photos, so nobody's face is used.
import type { ReactNode } from 'react'
import { useT } from '../lang.tsx'
import { cx } from './kit.tsx'

const Person = ({ x = 0, y = 0, k = 1, hair = '#2b2b33', skin = '#c98f66', shirt = '#3b6fd4', extra }: { x?: number; y?: number; k?: number; hair?: string; skin?: string; shirt?: string; extra?: ReactNode }) => <g transform={`translate(${x} ${y}) scale(${k})`}><path d="M8 90c0-18 11-25 27-25s27 7 27 25z" fill={shirt} /><path d="M28 54h14v14c-4 4-10 4-14 0z" fill={skin} /><ellipse cx="35" cy="40" rx="16" ry="20" fill={skin} /><path d="M18 38c-2-16 7-24 17-24s19 8 17 24c-2-8-6-12-17-12s-15 4-17 12z" fill={hair} /><circle cx="29" cy="40" r="2" fill="#222" /><circle cx="41" cy="40" r="2" fill="#222" /><path d="M29 50q6 4 12 0" stroke="#7a3f2a" strokeWidth="2" fill="none" strokeLinecap="round" />{extra}</g>
const Sheet = ({ children, turn = 0 }: { children?: ReactNode; turn?: number }) => <g transform={`rotate(${turn} 35 45)`}><rect x="6" y="27" width="58" height="36" rx="3" fill="#fff" stroke="#8b93a7" /><rect x="11" y="33" width="13" height="16" fill="#c9d4ee" /><path d="M29 35h28M29 41h22M29 47h25M14 57h42" stroke="#39435c" strokeWidth="2.4" />{children}</g>
function Row({ items }: { items: [ok: boolean, en: string, hi: string, pic: ReactNode, style?: string][] }) {
  const t = useT()
  return <ul className="grid grid-cols-4 gap-2">{items.map(([ok, en, hi, pic, style]) => <li key={en} className="grid content-start justify-items-center gap-1 text-center"><span className={cx('relative block w-full max-w-[84px] rounded-lg border-2', ok ? 'border-ok' : 'border-bad')}><svg viewBox="0 0 70 90" className={cx('block w-full rounded-md bg-[#eef1f7]', style)} aria-hidden>{pic}</svg><span className={cx('absolute -right-2 -bottom-2 grid size-7 place-items-center rounded-full text-base font-bold text-white', ok ? 'bg-[#15803d]' : 'bg-[#b4232c]')} aria-hidden>{ok ? '✓' : '✕'}</span></span><span className={cx('mt-2 text-[13px] leading-tight font-semibold', ok ? 'text-ok' : 'text-bad')}><span className="sr-only">{ok ? t('Right: ', 'सही: ') : t('Wrong: ', 'गलत: ')}</span>{t(en, hi)}</span></li>)}</ul>
}
export const FaceSamples = () => <Row items={[
  [true, 'Face clear, from the front', 'चेहरा साफ़, सामने से', <Person />],
  [false, 'Too far', 'बहुत दूर', <><rect width="70" height="90" fill="#d9e3c8" /><Person x={24} y={45} k={0.34} /></>],
  [false, 'Dark or blurred', 'अँधेरी या धुंधली', <g style={{ filter: 'blur(1.6px) brightness(.38)' }}><rect width="70" height="90" fill="#8d93a3" /><Person /></g>],
  [false, 'Glasses, cap or 2 people', 'चश्मा, टोपी या 2 लोग', <><Person x={-12} y={6} k={0.9} extra={<><rect x="20" y="35" width="13" height="8" rx="3" /><rect x="37" y="35" width="13" height="8" rx="3" /><path d="M33 38h4" stroke="#000" strokeWidth="2" /></>} /><Person x={24} y={10} k={0.85} shirt="#c2543f" extra={<path d="M16 30c2-14 9-18 19-18s17 4 19 18l8 3H16z" fill="#1f7a4d" />} /></>],
]} />
export const PaperSamples = () => <Row items={[
  [true, 'Whole paper, easy to read', 'पूरा कागज़, साफ़ पढ़ा जाए', <Sheet />],
  [false, 'Side is cut', 'किनारा कटा हुआ', <g transform="translate(-24 0)"><Sheet /></g>],
  [false, 'Blurred', 'धुंधला', <g style={{ filter: 'blur(1.8px)' }}><Sheet /></g>],
  [false, 'Light shining on it', 'रोशनी की चमक', <Sheet><ellipse cx="42" cy="43" rx="17" ry="13" fill="#fff" /></Sheet>],
]} />

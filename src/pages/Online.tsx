// The student's side of an online test. Answers are saved while writing, and kept on the phone when the internet goes.
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, ApiError, useData } from '../api.ts'
import { useT } from '../lang.tsx'
import type { MyQuiz, Sheet } from '../types.ts'
import { Bones, Button, Confirm, cx, Empty, Failed, Head, Section, Tag, useToast } from '../ui/kit.tsx'
import { mk } from './results.tsx'
import { Lost, useWhen } from './shared.tsx'

const keep = (id: number) => 'vkAnswers:' + id
function useLists() { const d = useData<{ now: number; rows: MyQuiz[] }>('/my/online'), l = d.data?.rows ?? []; return { d, now: l.filter(q => q.state === 'open' || q.state === 'running'), soon: l.filter(q => q.state === 'soon').reverse(), old: l.filter(q => q.state === 'done' || q.state === 'missed') } }
function Item({ q, onStart }: { q: MyQuiz; onStart?: (q: MyQuiz) => void }) {
  const t = useT(), when = useWhen()
  return <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5 sm:px-2"><span className="min-w-0 flex-1 basis-56"><b className="block break-words">{q.name}</b><span className="block text-sm text-mut">{q.subject} · {q.count} {t('questions', 'प्रश्न')} · {q.minutes} {t('minutes', 'मिनट')} · {q.outOf} {t('marks', 'अंक')}</span><span className="block text-sm text-mut">{q.state === 'soon' ? t(`Starts ${when(q.opensAt)}`, `${when(q.opensAt)} से शुरू`) : q.state === 'open' ? t(`Open till ${when(q.closesAt)}`, `${when(q.closesAt)} तक खुला है`) : when(q.opensAt)}</span></span>
    {q.state === 'open' ? <Button kind="main" onClick={() => onStart!(q)}>{t('Start test', 'टेस्ट शुरू करें')}</Button> : q.state === 'running' ? <Link to={'/online/' + q.id} className="inline-flex min-h-11 items-center rounded-lg bg-btn px-4 font-semibold text-white">{t('Continue', 'जारी रखें')}</Link> : q.state === 'missed' ? <Tag tone="bad">{t('Not given', 'नहीं दिया')}</Tag> : q.state === 'soon' ? <Tag>{t('Coming', 'आने वाला')}</Tag> : q.out ? <Link to={'/results/' + q.id} className="font-semibold text-blue">{t('See result', 'रिज़ल्ट देखें')} ›</Link> : <Tag tone="ok">{t('Handed in', 'जमा हुआ')}</Tag>}</li>
}
function Start({ q, onClose }: { q: MyQuiz; onClose: () => void }) {
  const t = useT(), go = useNavigate()
  return <Confirm title={`${q.name}: ${t('start now?', 'अभी शुरू करें?')}`} text={t(`You get ${q.minutes} minutes, and the clock does not stop. A right answer gives ${mk(q.plus)}${q.minus ? `, a wrong one takes away ${mk(q.minus)}` : ', a wrong one takes nothing away'}. You can give it only once.`, `आपको ${q.minutes} मिनट मिलेंगे और घड़ी नहीं रुकेगी। सही उत्तर के ${mk(q.plus)} अंक${q.minus ? `, गलत पर ${mk(q.minus)} कटेंगे` : ', गलत पर कुछ नहीं कटेगा'}। टेस्ट सिर्फ़ एक बार दे सकते हैं।`)} yes={t('Start test', 'टेस्ट शुरू करें')} onClose={onClose} onYes={async () => { await api(`/my/online/${q.id}/start`, 'POST'); go('/online/' + q.id) }} />
}
export function OnlineTests() {
  const t = useT(), { d, now, soon, old } = useLists(), [ask, setAsk] = useState<MyQuiz | null>(null), list = (title: string, l: MyQuiz[]) => l.length > 0 && <Section title={title}><ul className="divide-y divide-line border-y border-line">{l.map(q => <Item key={q.id} q={q} onStart={setAsk} />)}</ul></Section>
  return <><Head title={t('Online tests', 'ऑनलाइन टेस्ट')} sub={t('Give the test on your phone', 'अपने फ़ोन पर टेस्ट दें')} />{d.error ? <Failed error={d.error} retry={d.reload} /> : !d.data ? <Bones /> : !d.data.rows.length ? <Empty>{t('No online test yet.', 'अभी कोई ऑनलाइन टेस्ट नहीं।')}</Empty> : <>{list(t('Open now', 'अभी खुला है'), now)}{list(t('Coming', 'आने वाले'), soon)}{list(t('Earlier', 'पहले के'), old)}</>}{ask && <Start q={ask} onClose={() => setAsk(null)} />}</>
}
/** On the student's first page, only when there is something to do. */
export function OnlineNow() {
  const t = useT(), { now, soon } = useLists(), [ask, setAsk] = useState<MyQuiz | null>(null), l = [...now, ...soon.slice(0, 2)]
  return l.length ? <Section title={t('Online test', 'ऑनलाइन टेस्ट')}><ul className="divide-y divide-line border-y border-line">{l.map(q => <Item key={q.id} q={q} onStart={setAsk} />)}</ul>{ask && <Start q={ask} onClose={() => setAsk(null)} />}</Section> : null
}
export function OnlineTest() {
  const t = useT(), { id } = useParams(), d = useData<Sheet>('/my/online/' + id), x = d.data
  if (d.error) return d.error.status === 404 ? <Lost /> : <Failed error={d.error} retry={d.reload} />
  if (!x) return <Bones rows={8} />
  if (x.state === 'running') return <Paper key={x.id} x={x} onEnd={d.reload} />
  const back = <Link to="/online" className="-mb-4 w-fit font-semibold text-blue">← {t('Online tests', 'ऑनलाइन टेस्ट')}</Link>
  if (x.questions) return <>{back}<Head title={x.name} sub={t('Your answers and the right ones', 'आपके और सही उत्तर')} /><ol className="divide-y divide-line border-y border-line">{x.questions.map((q, i) => { const a = x.answers![q.id]; return <li key={q.id} className="grid gap-2 py-4"><span className="flex items-start justify-between gap-3"><p className="min-w-0 break-words whitespace-pre-line"><b>{i + 1}.</b> {q.body}</p>{a === undefined ? <Tag>{t('Left empty', 'खाली छोड़ा')}</Tag> : a === q.answer ? <Tag tone="ok">{t('Right', 'सही')}</Tag> : <Tag tone="bad">{t('Wrong', 'गलत')}</Tag>}</span><ul className="grid gap-1">{q.options.map((o, k) => <li key={k} className={cx('rounded-lg px-3 py-1.5 break-words', k === q.answer ? 'bg-okb font-semibold text-ok' : k === a && 'bg-badb text-bad')}>{'ABCDEF'[k]}) {o}{k === q.answer ? ` · ${t('right answer', 'सही उत्तर')}` : k === a ? ` · ${t('your answer', 'आपका उत्तर')}` : ''}</li>)}</ul></li> })}</ol></>
  return <>{back}<Head title={x.name} />{x.state === 'done' ? <p className="rounded-2xl bg-okb px-5 py-4 text-lg font-semibold text-ok">{t('Your test is handed in. The result comes when the teacher publishes it.', 'आपका टेस्ट जमा हो गया। शिक्षक के पब्लिश करने पर रिज़ल्ट दिखेगा।')}</p> : <p>{x.state === 'missed' ? t('This test is over.', 'यह टेस्ट खत्म हो चुका है।') : t('Start this test from the list.', 'इस टेस्ट को सूची से शुरू करें।')}</p>}</>
}
/** Counts down by the server's clock, so a wrong clock on the phone does not matter. */
function Clock({ left, onZero }: { left: () => number; onZero: () => void }) {
  const [, tick] = useState(0), done = useRef(false), s = Math.max(0, Math.ceil(left() / 1000))
  useEffect(() => { const i = setInterval(() => { tick(n => n + 1); if (left() <= 0 && !done.current) { done.current = true; onZero() } }, 500); return () => clearInterval(i) }, [])
  return <b role="timer" className={cx('text-xl tabular-nums', s < 60 && 'text-bad')}>{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</b>
}
function Paper({ x, onEnd }: { x: Sheet; onEnd: () => void }) {
  const t = useT(), toast = useToast(), [skew] = useState(() => x.now! - Date.now()), left = () => x.endsAt! - Date.now() - skew
  const [a, setA] = useState<Record<string, number>>(() => { try { const l = localStorage.getItem(keep(x.id)); if (l) return JSON.parse(l) } catch {} return x.answers! }), now = useRef(a), sent = useRef(JSON.stringify(x.answers)), busy = useRef(false), over = useRef(false), [net, setNet] = useState<'ok' | 'wait' | 'off'>('ok'), [ask, setAsk] = useState(false), [ending, setEnding] = useState(false)
  now.current = a
  const finish = () => { over.current = true; try { localStorage.removeItem(keep(x.id)) } catch {} onEnd() }
  /** Sends the newest answers. Only one at a time, so an older set can never arrive last. */
  const send = async (done = false): Promise<void> => {
    if (over.current) return
    if (busy.current) { if (done) setTimeout(() => send(true), 400); return }
    const body = JSON.stringify(now.current); if (!done && body === sent.current) return
    busy.current = true
    try { await api('/my/online/' + x.id, 'PUT', { answers: JSON.parse(body), done }); sent.current = body; setNet(JSON.stringify(now.current) === body ? 'ok' : 'wait'); if (done) finish() }
    catch (e) { if (e instanceof ApiError && e.status === 409) { toast(t(e.message), 'bad'); finish() } else { setNet('off'); if (done) setTimeout(() => { busy.current = false; send(true) }, 3000) } }
    finally { busy.current = false }
  }
  useEffect(() => { if (JSON.stringify(a) === sent.current) return; setNet(n => n === 'off' ? n : 'wait'); try { localStorage.setItem(keep(x.id), JSON.stringify(a)) } catch {} const i = setTimeout(() => send(), 1500); return () => clearTimeout(i) }, [a])
  useEffect(() => { const i = setInterval(() => send(), 5000), hide = () => { if (document.hidden) send() }; document.addEventListener('visibilitychange', hide); return () => { clearInterval(i); document.removeEventListener('visibilitychange', hide); over.current = true } }, [])
  // React runs effects twice while developing; the test must go on after that.
  useEffect(() => { over.current = false }, [])
  const end = () => { setAsk(false); setEnding(true); send(true) }, qs = x.questions!, filled = qs.filter(q => a[q.id] !== undefined).length, empty = qs.length - filled
  if (ending) return <><Head title={x.name} /><p aria-live="polite" className="rounded-2xl bg-soft px-5 py-4 text-lg font-semibold">{net === 'off' ? t('No internet. Keep this page open. Your test is sent as soon as the internet is back.', 'इंटरनेट नहीं है। यह पेज खुला रखें। इंटरनेट आते ही टेस्ट जमा हो जाएगा।') : t('Handing in your test…', 'आपका टेस्ट जमा हो रहा है…')}</p></>
  return <><div className="sticky top-[65px] z-[5] -mx-4 flex items-center justify-between gap-3 border-b border-line bg-bg px-4 py-2.5 lg:-mx-8 lg:px-8"><span className="min-w-0"><span className="block text-sm text-mut">{t('Time left', 'बचा समय')}</span><Clock left={left} onZero={end} /></span><span className="text-center text-sm"><b className="block text-base tabular-nums">{filled}/{qs.length}</b><span className={cx(net === 'off' ? 'font-semibold text-bad' : 'text-mut')}>{net === 'off' ? t('Not saved, no internet', 'सेव नहीं, इंटरनेट नहीं') : net === 'wait' ? t('Saving…', 'सेव हो रहा है…') : t('Saved', 'सेव है')}</span></span><Button kind="main" onClick={() => setAsk(true)}>{t('Hand in', 'जमा करें')}</Button></div>
    <Head title={x.name} sub={`${x.subject} · ${t('right', 'सही')} +${mk(x.plus!)}, ${t('wrong', 'गलत')} ${x.minus ? '−' + mk(x.minus) : '0'}`} />
    <ol className="divide-y divide-line border-y border-line">{qs.map((q, i) => <li key={q.id} className="py-5"><fieldset className="grid gap-3"><legend className="mb-3 text-lg break-words whitespace-pre-line"><b>{i + 1}.</b> {q.body}</legend>{q.options.map((o, k) => <label key={k} className={cx('flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-4 py-2.5', a[q.id] === k ? 'border-btn bg-soft font-semibold' : 'border-line')}><input type="radio" name={'q' + q.id} className="size-5 flex-none" checked={a[q.id] === k} onChange={() => setA(v => ({ ...v, [q.id]: k }))} /><span className="min-w-0 break-words">{o}</span></label>)}{a[q.id] !== undefined && <button type="button" className="min-h-11 w-fit font-semibold text-blue" onClick={() => setA(({ [q.id]: _, ...v }) => v)}>{t('Clear my answer', 'मेरा उत्तर हटाएँ')}</button>}</fieldset></li>)}</ol>
    <div><Button kind="main" onClick={() => setAsk(true)}>{t('Hand in the test', 'टेस्ट जमा करें')}</Button></div>
    {ask && <Confirm title={t('Hand in the test?', 'टेस्ट जमा करें?')} text={`${empty ? t(`${empty} questions are still empty. `, `${empty} प्रश्न अभी खाली हैं। `) : t('All questions are answered. ', 'सभी प्रश्न भरे हैं। ')}${t('After this you cannot change anything.', 'इसके बाद कुछ नहीं बदल सकते।')}`} yes={t('Hand in', 'जमा करें')} onClose={() => setAsk(false)} onYes={async () => end()} />}</>
}

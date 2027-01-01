import { type ReactNode, useState } from 'react'
import { typeDate, digits, passwordError, readDate, spaced, stretch, suggestEmail } from '../../shared/rules.ts'
import { api, ApiError } from '../api.ts'
import { LangButton, useT } from '../lang.tsx'
import type { Me } from '../types.ts'
import { Field, Form, Head, useSave, useToast } from '../ui/kit.tsx'

function Frame({ children }: { children: ReactNode }) {
  const t = useT()
  return <div className="grid min-h-dvh bg-navy md:grid-cols-[1.1fr_1fr]">
    <section className="relative flex flex-col overflow-hidden text-white">
      <div className="z-10 flex items-center gap-5 p-6 md:block md:p-12"><span className="grid h-24 w-20 flex-none grid-rows-[minmax(0,1fr)] rounded-2xl bg-white p-2 md:mb-6 md:h-44 md:w-38 md:p-3"><img src="/logo.png" alt="" className="h-full w-full object-contain" /></span><div><p className="text-3xl font-bold tracking-tight md:text-5xl">Vidya Kunj</p><p className="mt-1 text-[#cfdcff] md:mt-3 md:text-lg">{t('Your classes, tests and fees in one place.', 'आपकी कक्षाएँ, टेस्ट और फीस एक ही जगह।')}</p></div></div>
      <svg viewBox="0 0 600 340" preserveAspectRatio="xMidYMax slice" className="mt-auto hidden w-full md:block" aria-hidden><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0f2557" /><stop offset="1" stopColor="#3f74d8" /></linearGradient></defs><path fill="url(#g)" d="M0 0h600v340H0z" /><circle cx="430" cy="150" r="46" fill="#ffdca6" /><path fill="#3462bd" d="M0 230c70-60 130-40 190-20s130-60 220-20 130 0 190 20v130H0z" /><path fill="#dfe9ff" d="M205 190h190v110H205z" /><path fill="#b9ccf5" d="M345 190h50v110h-50z" /><path fill="#fff" d="M190 190l110-56 110 56z" /><path fill="#ffb566" d="M286 300v-46a14 14 0 0128 0v46z" /><path fill="#2a58b8" d="M226 212h30v30h-30zM226 256h30v30h-30zM344 212h30v30h-30zM344 256h30v30h-30z" /><path fill="none" stroke="#0a1b44" strokeWidth="11" strokeLinecap="round" d="M96 312V170M510 312V180" /><path fill="#123280" d="M96 60c52 0 88 32 88 74s-34 62-88 62-90-20-90-62 38-74 90-74zM510 76c50 0 86 30 86 70s-34 58-86 58-86-18-86-58 36-70 86-70z" /><path fill="#1f4db0" d="M80 70c44 0 70 24 70 52s-26 42-68 42-66-14-66-42 24-52 64-52zM496 86c40 0 66 22 66 48s-26 40-66 40-64-14-64-40 24-48 64-48z" /><path fill="#0a1b44" d="M0 300c150-14 450-14 600 0v40H0z" /></svg>
    </section>
    <section className="flex flex-col rounded-t-3xl bg-bg p-6 md:rounded-none md:p-12"><div className="self-end"><LangButton /></div><div className="my-auto w-full max-w-md py-6">{children}</div></section>
  </div>
}
export function Peek({ on, flip }: { on: boolean; flip: () => void }) { const t = useT(); return <button type="button" onClick={flip} aria-pressed={on} className="absolute inset-y-0 right-0 px-3 text-sm font-semibold text-blue">{on ? t('Hide', 'छुपाएँ') : t('Show', 'दिखाएँ')}</button> }

/** One page for everyone. The server decides who this is, so the page never hints at any role. */
export function Login({ onIn }: { onIn: () => Promise<unknown> }) {
  const t = useT(), s = useSave(), [id, setId] = useState(''), [secret, setSecret] = useState(''), [show, setShow] = useState(false), [wrong, setWrong] = useState(''), num = /^[\d\s]+$/.test(id), fix = !num && /@./.test(id) ? suggestEmail(id) : null
  const enter = async () => {
    const e: Record<string, string> = {}
    if (!id.trim()) e.id = 'Write your email or Aadhaar number|ईमेल या आधार नंबर लिखें'
    else if (num && digits(id).length !== 12) e.id = `Aadhaar has 12 digits. You wrote ${digits(id).length}|आधार में 12 अंक होते हैं। आपने ${digits(id).length} लिखे`
    else if (!num && !id.includes('@')) e.id = 'Write the full email, like name@gmail.com|पूरा ईमेल लिखें, जैसे name@gmail.com'
    if (!secret) e.secret = 'Write your password or date of birth|पासवर्ड या जन्मतिथि लिखें'
    else if (num && !readDate(secret)) e.secret = 'Write the date of birth as DDMMYYYY, like 15052011|जन्मतिथि DDMMYYYY में लिखें, जैसे 15052011'
    setWrong(''); if (Object.keys(e).length) return s.fail(e)
    const mail = id.trim().toLowerCase()
    await s.run(async () => {
      try { await api('/login', 'POST', { id: num ? digits(id) : mail, dob: readDate(secret) ?? undefined, key: num ? undefined : await stretch(secret, mail) }) }
      catch (x) { if (!(x instanceof ApiError)) throw x; return setWrong(x.message) }
      await onIn()
    })
  }
  return <Frame><h1 className="mb-6">{t('Log in', 'लॉगिन करें')}</h1>
    <Form save={s} onSubmit={enter} submit={t('Log in', 'लॉगिन करें')}>
      <Field label={t('Email or Aadhaar number', 'ईमेल या आधार नंबर')} value={id} error={s.errors.id} autoComplete="username" autoCapitalize="none" spellCheck={false} autoFocus count={num ? 12 : undefined} onBlur={() => { if (num) setSecret(typeDate(secret)) }} onChange={v => { s.clear('id'); setWrong(''); setId(/^[\d\s]+$/.test(v) ? spaced(v) : v) }}
        hint={fix && <button type="button" className="font-semibold text-blue" onClick={() => setId(fix)}>{t('Did you mean', 'क्या आप लिखना चाहते थे')} {fix}?</button>} />
      <Field label={num ? t('Date of birth', 'जन्मतिथि') : t('Password or date of birth', 'पासवर्ड या जन्मतिथि')} value={secret} error={s.errors.secret} type={show ? 'text' : 'password'} inputMode={num ? 'numeric' : undefined} autoComplete="current-password" onChange={v => { s.clear('secret'); setWrong(''); setSecret(num ? typeDate(v) : v) }} side={<Peek on={show} flip={() => setShow(!show)} />}
        hint={t('Students: write the date of birth as DDMMYYYY, like 15052011', 'छात्र: जन्मतिथि DDMMYYYY में लिखें, जैसे 15052011')} />
      {wrong && <p role="alert" className="pop rounded-xl bg-badb px-4 py-3 font-medium text-bad">{t(wrong)}</p>}
    </Form>
    <p className="mt-6 text-sm text-mut">{t('Cannot log in? Contact the office.', 'लॉगिन नहीं हो रहा? कार्यालय से मिलें।')}</p></Frame>
}

export function NewPassword({ me, first, onDone }: { me: Me; first?: boolean; onDone: () => Promise<unknown> }) {
  const t = useT(), toast = useToast(), s = useSave(), [f, set] = useState({ email: '', old: '', password: '', again: '' }), [show, setShow] = useState(false), type = show ? 'text' : 'password'
  const up = (k: keyof typeof f) => (v: string) => { s.clear(k); set({ ...f, [k]: v }) }
  const save = async () => {
    const e: Record<string, string> = {}; if (!f.email.includes('@')) e.email = 'Write your email|अपना ईमेल लिखें'; if (!f.old) e.old = 'Write the old password|पुराना पासवर्ड लिखें'
    const p = passwordError(f.password); if (p) e.password = p; if (f.again !== f.password) e.again = 'The two passwords are different|दोनों पासवर्ड अलग हैं'
    if (Object.keys(e).length) return s.fail(e)
    if (await s.run(async () => api('/password', 'POST', { oldKey: await stretch(f.old, f.email), key: await stretch(f.password, f.email) }))) { toast(t('Password changed', 'पासवर्ड बदल गया')); await onDone() }
  }
  return <><Head title={first ? t('Make your own password', 'अपना पासवर्ड बनाएँ') : t('Change password', 'पासवर्ड बदलें')} sub={first ? `${me.name}, ${t('the first password works only once.', 'पहला पासवर्ड सिर्फ़ एक बार चलता है।')}` : undefined} />
    <div className="max-w-md"><Form save={s} onSubmit={save} submit={t('Save password', 'पासवर्ड सेव करें')}>
      <Field label={t('Your email', 'आपका ईमेल')} type="email" autoComplete="username" value={f.email} error={s.errors.email} onChange={up('email')} />
      <Field label={first ? t('Password given to you', 'आपको मिला पासवर्ड') : t('Old password', 'पुराना पासवर्ड')} type={type} autoComplete="current-password" value={f.old} error={s.errors.old} onChange={up('old')} side={<Peek on={show} flip={() => setShow(!show)} />} />
      <Field label={t('New password', 'नया पासवर्ड')} type={type} autoComplete="new-password" value={f.password} error={s.errors.password} check={passwordError} onChange={up('password')} hint={t('At least 6, with a letter in it', 'कम से कम 6, जिसमें एक अक्षर हो')} />
      <Field label={t('New password again', 'नया पासवर्ड फिर से')} type={type} autoComplete="new-password" value={f.again} error={s.errors.again} check={v => v === f.password ? null : 'The two passwords are different|दोनों पासवर्ड अलग हैं'} onChange={up('again')} />
    </Form></div></>
}
export function Setup({ onIn }: { onIn: () => Promise<unknown> }) {
  const t = useT(), s = useSave(), [f, set] = useState({ setupKey: '', name: '', email: '', password: '' }), up = (k: keyof typeof f) => (v: string) => { s.clear(k); set({ ...f, [k]: v }) }
  const save = async () => { const p = passwordError(f.password); if (p) return s.fail({ password: p }); if (await s.run(async () => api('/setup', 'POST', { setupKey: f.setupKey, name: f.name, email: f.email, key: await stretch(f.password, f.email) }))) await onIn() }
  return <Frame><h1 className="mb-6">{t('First setup', 'पहली बार')}</h1><Form save={s} onSubmit={save} submit={t('Make account', 'खाता बनाएँ')}>
    <Field label={t('Setup key', 'Setup key')} type="password" autoComplete="off" value={f.setupKey} error={s.errors.setupKey} onChange={up('setupKey')} /><Field label={t('Name', 'नाम')} value={f.name} error={s.errors.name} onChange={up('name')} />
    <Field label={t('Email', 'ईमेल')} type="email" value={f.email} error={s.errors.email} onChange={up('email')} /><Field label={t('Password', 'पासवर्ड')} type="password" autoComplete="new-password" value={f.password} error={s.errors.password} check={passwordError} onChange={up('password')} hint={t('At least 6, with a letter in it', 'कम से कम 6, जिसमें एक अक्षर हो')} /></Form></Frame>
}

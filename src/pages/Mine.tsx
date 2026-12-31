import { useState } from 'react'
import { Link, Route, Routes } from 'react-router-dom'
import { errorsOf, mySelf, nameError, titleCase } from '../../shared/rules.ts'
import { api, useData } from '../api.ts'
import { day, rs, useT } from '../lang.tsx'
import type { Account, Enrol, Payment, Student } from '../types.ts'
import { Bones, Button, Dialog, Face, Facts, Failed, Field, Form, Head, Section, useSave, useToast } from '../ui/kit.tsx'
import { PhotoDialog } from '../ui/files.tsx'
import { ChargeList, DueLine, PayList, ReceiptDialog, Statement } from './money.tsx'
import { EmailField, MobileField, History, Lost, Progress } from './shared.tsx'

type My = { student: Student; batches: Enrol[] }
/** What a student sees: only their own record. */
export default function Mine({ active }: { active: boolean }) {
  const d = useData<My>('/my')
  if (d.error) return <Failed error={d.error} retry={d.reload} />
  if (!d.data) return <Bones />
  return <Routes><Route index element={<Home d={d.data} active={active} />} /><Route path="fees" element={<MyFees />} /><Route path="profile" element={<Profile d={d.data} active={active} reload={d.reload} />} /><Route path="*" element={<Lost />} /></Routes>
}
function MyFees() {
  const t = useT(), d = useData<Account>('/my/fees'), [open, setOpen] = useState<Payment | 'all' | null>(null), a = d.data
  if (d.error) return <Failed error={d.error} retry={d.reload} />
  if (!a) return <Bones />
  return <><Head title={t('My fees', 'मेरी फीस')} sub={a.plan && `${rs(a.plan.amount)} ${a.plan.type === 'month' ? t('every month', 'हर महीने') : t('for the year', 'साल की')}`}><Button onClick={() => setOpen('all')}>{t('Save all as PDF', 'पूरा हिसाब PDF')}</Button></Head><DueLine a={a} />{a.due > 0 && <p className="-mt-4 text-mut">{t('Pay at the office, in cash or by QR.', 'कार्यालय में नकद या QR से जमा करें।')}</p>}
    <Section title={t('Payments and receipts', 'भुगतान और रसीदें')}><PayList a={a} onOpen={setOpen} /></Section><Section title={t('Fee', 'फीस')}><ChargeList a={a} /></Section>
    {open === 'all' ? <Statement a={a} onDone={() => setOpen(null)} /> : open && <ReceiptDialog a={a} p={open} onClose={() => setOpen(null)} />}</>
}
function Home({ d, active }: { d: My; active: boolean }) {
  const t = useT(), fee = useData<Account>('/my/fees').data, s = d.student, now = d.batches.filter(b => !b.endOn)
  return <><div className="flex items-center gap-4 rounded-2xl bg-navy p-5 text-white sm:p-7"><Face big id={s.photo} name={s.name} /><div className="min-w-0"><p className="text-[#cfdcff]">{t('Hello', 'नमस्ते')}</p><h1 className="break-words">{s.name}</h1><p className="mt-1 text-[#cfdcff]">{t('No.', 'नं.')} {s.no}</p><p className="mt-2 text-lg font-bold">{now.map(b => b.code).join(' + ')}</p></div></div>
    {fee && <Link to="/fees" className="block"><DueLine a={fee} /></Link>}
    {active && s.missing.length > 0 && <div className="grid gap-4 rounded-2xl border border-line p-5"><Progress missing={s.missing} /><div><Link to="/profile" className="inline-flex min-h-11 items-center rounded-lg bg-btn px-4 font-semibold text-white">{t('Finish my profile', 'प्रोफ़ाइल पूरी करें')}</Link></div></div>}
    <Section title={t('My batch', 'मेरा बैच')}><History list={d.batches} /></Section></>
}
function Profile({ d, active, reload }: { d: My; active: boolean; reload: () => void }) {
  const t = useT(), s = d.student, [open, setOpen] = useState<'' | 'photo' | 'fill'>('')
  return <><div className="flex flex-wrap items-center gap-5"><Face big id={s.photo} name={s.name} /><div className="grid min-w-0 flex-1 basis-64 gap-4"><Head title={s.name} sub={`${t('No.', 'नं.')} ${s.no}`} /><Progress missing={s.missing} />{active && <div className="flex flex-wrap gap-2"><Button kind={s.photo ? 'plain' : 'main'} onClick={() => setOpen('photo')}>{s.photo ? t('Change photo', 'फोटो बदलें') : t('Add photo', 'फोटो लगाएँ')}</Button><Button kind={s.photo && s.missing.length ? 'main' : 'plain'} onClick={() => setOpen('fill')}>{t('Fill my details', 'अपनी जानकारी भरें')}</Button></div>}</div></div>
    <Section title={t('I can change', 'मैं बदल सकता हूँ')}><Facts rows={[[t('Mobile', 'मोबाइल'), s.mobile], [t('Second mobile', 'दूसरा मोबाइल'), s.mobile2], [t('Email', 'ईमेल'), s.email], [t("Mother's name", 'माता का नाम'), s.mother], [t('School', 'स्कूल'), s.school], [t('Address', 'पता'), s.address]]} /></Section>
    <Section title={t('Only the office can change', 'सिर्फ़ कार्यालय बदल सकता है')}><Facts rows={[[t('Name', 'नाम'), s.name], [t("Father's name", 'पिता का नाम'), s.father], [t('Date of birth', 'जन्मतिथि'), day(s.dob)], [t('Aadhaar', 'आधार'), s.aadhaar]]} /></Section>
    {open === 'photo' && <PhotoDialog to="/my/photo" onDone={reload} onClose={() => setOpen('')} />}{open === 'fill' && <Fill s={s} onClose={() => setOpen('')} onDone={() => { setOpen(''); reload() }} />}</>
}
function Fill({ s, onClose, onDone }: { s: Student; onClose: () => void; onDone: () => void }) {
  const t = useT(), toast = useToast(), save = useSave(), [first] = useState({ mother: s.mother, school: s.school, mobile: s.mobile, mobile2: s.mobile2, email: s.email, address: s.address }), [f, set] = useState(first), e = save.errors, up = (k: keyof typeof f) => (v: string) => { save.clear(k); set(o => ({ ...o, [k]: v })) }
  return <Dialog title={t('Fill my details', 'अपनी जानकारी भरें')} dirty={JSON.stringify(f) !== JSON.stringify(first) && !save.busy} onClose={onClose}><Form save={save} submit={t('Save', 'सेव करें')} onSubmit={async () => { const r = mySelf.safeParse(f); if (!r.success) return save.fail(errorsOf(r.error)); if (await save.run(() => api('/my', 'PATCH', f))) { toast(t('Profile saved', 'प्रोफ़ाइल सेव हुई')); onDone() } }}>
    <Field label={t("Mother's name", 'माता का नाम')} value={f.mother} error={e.mother} check={nameError} onChange={up('mother')} onBlur={() => up('mother')(titleCase(f.mother))} /><Field label={t('School', 'स्कूल')} value={f.school} error={e.school} onChange={up('school')} /><Field label={t('Full address', 'पूरा पता')} value={f.address} error={e.address} autoComplete="street-address" onChange={up('address')} />
    <MobileField must label={t('Mobile', 'मोबाइल')} value={f.mobile} error={e.mobile} onChange={up('mobile')} /><MobileField label={t('Second mobile', 'दूसरा मोबाइल')} value={f.mobile2} error={e.mobile2} onChange={up('mobile2')} /><EmailField value={f.email} error={e.email} onChange={up('email')} />
  </Form></Dialog>
}

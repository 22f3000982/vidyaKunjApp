import { useState } from 'react'
import { aadhaarError, dobError, errorsOf, nameError, spaced, studentEdit, studentNew, titleCase, today } from '../../shared/rules.ts'
import { api, useData } from '../api.ts'
import { useT } from '../lang.tsx'
import type { Batch, Student } from '../types.ts'
import { makeParts, Parts, sessionEnd } from './feeForms.tsx'
import { EmailField, MobileField } from './shared.tsx'
import { cx, Dialog, Field, Form, Select, useSave, useToast } from '../ui/kit.tsx'

const START = { name: '', father: '', dob: '', mobile: '', aadhaar: '', email: '', booklet: '', mother: '', mobile2: '', address: '', school: '', batchId: '', startOn: today(), feeType: 'month', feeAmount: '', firstMonthFee: '', admissionFee: '', testFee: '' }
type F = typeof START
export const amountError = (v: string) => /^\d+$/.test(v.trim()) ? null : 'Write the amount. Write 0 if it is waived|राशि लिखें। माफ़ हो तो 0 लिखें'

export function StudentForm({ old, onClose, onSaved }: { old?: Student; onClose: () => void; onSaved: (id: number) => void }) {
  const t = useT(), toast = useToast(), s = useSave(), [first] = useState<F>(() => old ? { ...START, ...Object.fromEntries(Object.keys(START).filter(k => k in old).map(k => [k, String(old[k as keyof Student] ?? '')])), aadhaar: spaced(old.aadhaar) } : START)
  const [f, set] = useState(first), [join, setJoin] = useState('full'), [parts, setParts] = useState<{ dueOn: string; amount: string }[]>([]), batches = useData<Batch[]>(old ? null : '/batches'), e = s.errors, dirty = JSON.stringify(f) !== JSON.stringify(first)
  const up = (k: keyof F) => (v: string) => { s.clear(k); if (!old && (k === 'feeAmount' || k === 'feeType' || k === 'startOn')) { const n = { ...f, [k]: v }; setParts(n.feeType === 'year' ? makeParts(n.feeAmount, parts.length || 3, n.startOn || today(), sessionEnd(n.startOn || today())) : []) } set(o => { const n = { ...o, [k]: v }; if (k === 'feeAmount' && /^\d*$/.test(v)) n.firstMonthFee = v && join === 'half' ? String(Math.round(+v / 2)) : v; return n }) }
  const tidyName = (k: 'name' | 'father' | 'mother') => () => set(o => ({ ...o, [k]: titleCase(o[k]) }))
  const save = async () => {
    const v = { ...f, ...(f.feeType === 'year' ? { firstMonthFee: '0', parts } : {}) }, r = (old ? studentEdit : studentNew).safeParse(v)
    if (!r.success) { s.fail(errorsOf(r.error)); return toast(t('Check the marked boxes', 'निशान वाले खाने जाँचें'), 'bad') }
    let id = old?.id ?? 0
    if (await s.run(async () => { if (old) await api(`/students/${id}`, 'PATCH', v); else id = (await api<{ id: number }>('/students', 'POST', v)).id })) { toast(old ? t('Saved', 'सेव हुआ') : t(`${titleCase(f.name)} added, no. ${100 + id}`, `${titleCase(f.name)} जोड़ा गया, नंबर ${100 + id}`)); onSaved(id) }
  }
  const grid = 'grid gap-x-4 gap-y-3 sm:grid-cols-2', list = (batches.data ?? []).filter(b => b.active), pick = list.find(b => String(b.id) === f.batchId)
  const joinItems: [string, string][] = [['full', t('Full fee', 'पूरी फीस')], ['half', t('Half fee', 'आधी फीस')], ['other', t('Other amount', 'दूसरी राशि')]]
  return <Dialog wide title={old ? t('Edit details', 'विवरण बदलें') : t('Add student', 'छात्र जोड़ें')} dirty={dirty && !s.busy} onClose={onClose}><Form save={s} onSubmit={save} submit={old ? t('Save', 'सेव करें') : t('Add student', 'छात्र जोड़ें')}>
    <div className={grid}>
      <Field must autoFocus label={t('Full name', 'पूरा नाम')} value={f.name} error={e.name} check={nameError} onChange={up('name')} onBlur={tidyName('name')} autoComplete="off" />
      <Field must label={t("Father's name", 'पिता का नाम')} value={f.father} error={e.father} check={nameError} onChange={up('father')} onBlur={tidyName('father')} autoComplete="off" />
      <Field must label={t('Date of birth', 'जन्मतिथि')} type="date" max={today()} value={f.dob} error={e.dob} check={dobError} onChange={up('dob')} />
      <MobileField must label={t('Mobile', 'मोबाइल')} value={f.mobile} error={e.mobile} onChange={up('mobile')} />
      <Field label={t('Aadhaar number', 'आधार नंबर')} inputMode="numeric" count={12} value={f.aadhaar} error={e.aadhaar} check={aadhaarError} onChange={v => up('aadhaar')(/[^\d\s-]/.test(v) ? v : spaced(v))} autoComplete="off" hint={t('The student logs in with this and the date of birth', 'छात्र इससे और जन्मतिथि से लॉगिन करेगा')} />
      <EmailField value={f.email} error={e.email} onChange={up('email')} />
      <Field label={t('Booklet number', 'बुकलेट नंबर')} placeholder="N-169" value={f.booklet} error={e.booklet} onChange={up('booklet')} autoComplete="off" />
    </div>
    {!old && <><h3 className="mt-2 border-t border-line pt-4 text-lg font-bold">{t('Batch and fee', 'बैच और फीस')}</h3><div className={grid}>
      <Select must label={t('Batch', 'बैच')} value={f.batchId} error={e.batchId} onChange={up('batchId')} items={[['', batches.data ? list.length ? t('Choose', 'चुनें') : t('Add a batch first', 'पहले बैच जोड़ें') : t('Loading…', 'आ रहा है…')], ...list.map(b => [b.id, `${b.code} · ${b.students}/${b.seats}`] as [number, string])]} />
      <Field must label={t('Starts on', 'कब से')} type="date" value={f.startOn} error={e.startOn} onChange={up('startOn')} />
      {pick && pick.students >= pick.seats && <p className="pop rounded-lg bg-warnb px-3 py-2 font-medium text-warn sm:col-span-2">{t('This batch is already full. You can still add the student.', 'यह बैच भर चुका है। फिर भी छात्र जोड़ सकते हैं।')}</p>}
      <Select label={t('Fee type', 'फीस का प्रकार')} value={f.feeType} onChange={up('feeType')} items={[['month', t('Every month', 'हर महीने')], ['year', t('Fixed for the year', 'पूरे साल की')]]} />
      <Field must label={f.feeType === 'month' ? t('Fee each month (₹)', 'हर महीने की फीस (₹)') : t('Fee for the year (₹)', 'साल की फीस (₹)')} inputMode="numeric" value={f.feeAmount} error={e.feeAmount} check={amountError} onChange={up('feeAmount')} />
      {f.feeType === 'month' && <><Select label={t('First month', 'पहला महीना')} value={join} onChange={v => { setJoin(v); if (v !== 'other' && /^\d+$/.test(f.feeAmount)) up('firstMonthFee')(v === 'half' ? String(Math.round(+f.feeAmount / 2)) : f.feeAmount) }} items={joinItems} />
        <Field must label={t('Fee for the first month (₹)', 'पहले महीने की फीस (₹)')} inputMode="numeric" value={f.firstMonthFee} error={e.firstMonthFee} check={amountError} onChange={v => { setJoin('other'); up('firstMonthFee')(v) }} /></>}
      {f.feeType === 'year' && <div className="sm:col-span-2"><Parts total={f.feeAmount} parts={parts} set={p => { s.clear('parts'); setParts(p) }} first={f.startOn} last={sessionEnd(f.startOn)} errors={e} /></div>}
      <Field must label={t('Admission fee (₹)', 'प्रवेश शुल्क (₹)')} inputMode="numeric" value={f.admissionFee} error={e.admissionFee} check={amountError} onChange={up('admissionFee')} hint={t('Write 0 if it is waived', 'माफ़ हो तो 0 लिखें')} />
      <Field must label={t('Test fee for the year (₹)', 'साल की टेस्ट फीस (₹)')} inputMode="numeric" value={f.testFee} error={e.testFee} check={amountError} onChange={up('testFee')} hint={t('Write 0 if it is waived', 'माफ़ हो तो 0 लिखें')} />
    </div></>}
    <details open={!!old || ['mother', 'mobile2', 'school', 'address'].some(k => e[k])} className={cx('border-t border-line pt-4')}><summary className="min-h-11 text-lg font-bold">{t('More details', 'और जानकारी')} <span className="text-sm font-medium text-mut">{t('the student can fill these later', 'छात्र बाद में भर सकता है')}</span></summary><div className={cx(grid, 'mt-2')}>
      <Field label={t("Mother's name", 'माता का नाम')} value={f.mother} error={e.mother} check={nameError} onChange={up('mother')} onBlur={tidyName('mother')} autoComplete="off" />
      <MobileField label={t('Second mobile', 'दूसरा मोबाइल')} value={f.mobile2} error={e.mobile2} onChange={up('mobile2')} />
      <Field label={t('School', 'स्कूल')} value={f.school} error={e.school} onChange={up('school')} autoComplete="off" /><Field label={t('Full address', 'पूरा पता')} value={f.address} error={e.address} onChange={up('address')} autoComplete="off" />
    </div></details></Form></Dialog>
}

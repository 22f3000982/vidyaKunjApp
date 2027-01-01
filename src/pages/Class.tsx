import { Link, Route, Routes } from 'react-router-dom'
import { useData } from '../api.ts'
import { useT } from '../lang.tsx'
import type { Batch } from '../types.ts'
import { Bones, cx, Empty, Failed, Field, Head, Select } from '../ui/kit.tsx'
import { MyWeek, TodayClasses } from './Timetable.tsx'
import { Incidents, Latest, Notices } from './Board.tsx'
import { Notes } from './Notes.tsx'
import { MySalary } from './MySalary.tsx'
import { Omr } from './Omr.tsx'
import { OneTest, StudentResults, Tests } from './Tests.tsx'
import { Coming, Lost, Pager, StudentList, useStudentSearch } from './shared.tsx'

/** What a teacher sees: own batches and the students in them. */
export default function Class() { return <Routes><Route index element={<MyBatches />} /><Route path="students" element={<MyStudents />} /><Route path="students/:id/results" element={<StudentResults back="list" />} /><Route path="tests" element={<Tests teacher />} /><Route path="tests/omr" element={<Omr />} /><Route path="tests/:id" element={<OneTest />} /><Route path="notes" element={<Notes />} /><Route path="notices" element={<Notices />} /><Route path="discipline" element={<Incidents />} /><Route path="salary" element={<MySalary />} /><Route path="timetable" element={<MyWeek who="batch" />} /><Route path="*" element={<Lost />} /></Routes> }
function MyBatches() {
  const t = useT(), d = useData<Batch[]>('/batches')
  return <><Head title={t('My batches', 'मेरे बैच')} />{d.error ? <Failed error={d.error} retry={d.reload} /> : !d.data ? <Bones /> : d.data.length ? <ul className="divide-y divide-line border-y border-line">{d.data.map(b => <li key={b.id}><Link to={'/students?batch=' + b.id} className="flex min-h-16 items-center justify-between gap-3 rounded-lg py-3 hover:bg-soft sm:px-2"><span><b className="text-lg">{b.code}</b><span className="block text-sm text-mut">{[b.className, b.subjects.map(s => s.subject).join(', ')].filter(Boolean).join(' · ')}</span></span><span className="font-semibold text-blue">{b.students} {t('students', 'छात्र')} ›</span></Link></li>)}</ul> : <Empty>{t('No batch yet. The office will give you one.', 'अभी कोई बैच नहीं। कार्यालय आपको बैच देगा।')}</Empty>}<Latest /><TodayClasses who="batch" /><Coming from="/tests/coming" links /></>
}
function MyStudents() {
  const t = useT(), { p, q, setQ, put, d } = useStudentSearch(), b = useData<Batch[]>('/batches')
  return <><Head title={t('My students', 'मेरे छात्र')} sub={d.data ? `${d.data.total} ${t('students', 'छात्र')}` : ' '} /><div className="grid gap-3 sm:grid-cols-[1fr_220px]"><Field label={t('Search', 'खोजें')} type="search" value={q} onChange={setQ} placeholder={t('Name, number or mobile', 'नाम, नंबर या मोबाइल')} /><Select label={t('Batch', 'बैच')} value={p.get('batch') ?? ''} onChange={v => put('batch', v)} items={[['', t('All my batches', 'मेरे सभी बैच')], ...(b.data ?? []).map(x => [x.id, x.code] as [number, string])]} /></div>
    {d.error ? <Failed error={d.error} retry={d.reload} /> : !d.data ? <Bones /> : d.data.rows.length ? <div className={cx('grid gap-4 transition-opacity', d.stale && 'opacity-50')}><StudentList rows={d.data.rows} to="/results" /><Pager d={d.data} put={put} /></div> : <Empty>{t('No student matches this.', 'ऐसा कोई छात्र नहीं मिला।')}</Empty>}</>
}

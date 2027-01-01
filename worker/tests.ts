import { and, asc, desc, eq, exists, gte, inArray, isNotNull, isNull, lte, type SQL, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { isDate, marksForm, omrChoice, today, testEdit, testForm } from '../shared/rules.ts'
import { nameKey } from '../shared/names.ts'
import { note, only } from './auth.ts'
import { type App, type Ctx, db, notFound, Problem } from './env.ts'
import { grade, quizOf } from './quiz.ts'
import { academicSessions, attempts, batches, batchSubjects, enrolments, marks, omrNames, omrSheets, papers, questions, quizzes, results, students, testBatches, tests } from './schema.ts'
import { inMyBatch, teaches } from './students.ts'

const num = (v: string | undefined) => { const n = Number(v); if (!Number.isInteger(n) || n < 1) throw notFound(); return n }
const PAGE = 25, bad = (field: string, message: string, status: 400 | 409 = 400) => new Problem(status, 'Check the marked boxes|निशान वाले खाने जाँचें', { [field]: message })
export const codes = sql<string>`(select group_concat(b.code, ' + ') from test_batches x join batches b on b.id = x.batch_id where x.test_id = tests.id)`.as('codes')

/** What this person may do with a test. A teacher fills only own subjects, and publishes only when every paper is theirs. */
export async function open(c: Ctx, id: number) {
  const [[test], list, mine] = await db(c).batch([
    db(c).select({ id: tests.id, name: tests.name, heldOn: tests.heldOn, publishedAt: tests.publishedAt, outOf: tests.outOf, takers: tests.takers, average: tests.average, highest: tests.highest, codes }).from(tests).where(eq(tests.id, id)),
    db(c).select({ id: papers.id, subject: papers.subject, outOf: papers.outOf }).from(papers).where(eq(papers.testId, id)).orderBy(asc(papers.id)),
    db(c).select({ subject: batchSubjects.subject }).from(batchSubjects).innerJoin(testBatches, eq(testBatches.batchId, batchSubjects.batchId)).where(and(eq(testBatches.testId, id), eq(batchSubjects.teacherId, c.var.user.id))),
  ])
  const office = c.var.user.role !== 'teacher', own = new Set(mine.map(m => m.subject.toLowerCase()))
  if (!test || (!office && !mine.length)) throw notFound()
  const ps = list.map(p => ({ ...p, edit: office || own.has(p.subject.toLowerCase()) }))
  return { test, papers: ps, all: ps.every(p => p.edit) }
}
const isQuiz = (c: Ctx, id: number) => db(c).select().from(quizzes).where(eq(quizzes.testId, id)).get()
const mayAll = (t: { all: boolean }) => { if (!t.all) throw new Problem(403, 'The office does this for a test with other teachers’ subjects|दूसरे शिक्षकों के विषय वाले टेस्ट में यह कार्यालय करता है') }

/** Everyone who was in one of the batches on the day of the test, and anyone who already has marks. */
const roster = (c: Ctx, id: number, day: string) => db(c).select({ id: students.id, no: students.roll, name: students.name, mobile: students.mobile }).from(students).where(sql`${students.id} in (
  select e.student_id from enrolments e join test_batches x on x.batch_id = e.batch_id join students s on s.id = e.student_id where x.test_id = ${id} and e.start_on <= ${day} and (e.end_on is null or e.end_on > ${day}) and (s.left_on is null or s.left_on > ${day})
  union select m.student_id from marks m join papers p on p.id = m.paper_id where p.test_id = ${id})`).orderBy(students.name, students.id)

/** Works out totals, ranks and the class numbers again. Equal marks get an equal rank. */
export const rework = (c: Ctx, id: number) => [
  db(c).delete(results).where(eq(results.testId, id)),
  db(c).insert(results).select(sql`select ${id}, student_id, total, case when total is not null then rank() over (order by total is null, total desc) end from (select m.student_id, sum(m.marks) total from marks m join papers p on p.id = m.paper_id where p.test_id = ${id} group by m.student_id)`),
  db(c).update(tests).set({ outOf: sql`(select sum(out_of) from papers where test_id = ${id})`, takers: sql`(select count(rank) from results where test_id = ${id})`, average: sql`(select cast(round(avg(marks)) as integer) from results where test_id = ${id})`, highest: sql`(select max(marks) from results where test_id = ${id})` }).where(eq(tests.id, id)),
] as const

/** Tests on their way: for the office all, for the others only those of their batches. */
export const comingTests = (c: Ctx) => {
  const u = c.var.user, mine = u.role === 'teacher' ? teaches(c) : u.role === 'student' ? db(c).select({ id: enrolments.batchId }).from(enrolments).where(and(eq(enrolments.studentId, u.id), isNull(enrolments.endOn))) : null
  return db(c).select({ id: tests.id, name: tests.name, heldOn: tests.heldOn, codes, subjects: sql<string>`(select group_concat(p.subject, ', ') from papers p where p.test_id = tests.id)`.as('subjects') }).from(tests)
    .where(and(isNull(tests.publishedAt), gte(tests.heldOn, today()), ...(u.role === 'student' ? [sql`not exists (select 1 from quizzes z where z.test_id = tests.id)`] : []), ...(mine ? [exists(db(c).select({ x: sql`1` }).from(testBatches).where(and(eq(testBatches.testId, tests.id), inArray(testBatches.batchId, mine))))] : []))).orderBy(asc(tests.heldOn), asc(tests.id)).limit(5)
}
export const testRoutes = new Hono<App>()
testRoutes.use(only('admin', 'teacher'))

testRoutes.get('/', async c => {
  const { batch = '', show = '', q = '', page = '1' } = c.req.query(), p = Math.max(1, Math.min(1000, Number(page) || 1)), w: SQL[] = [], inBatch = (x: SQL) => exists(db(c).select({ x: sql`1` }).from(testBatches).where(and(eq(testBatches.testId, tests.id), x)))
  if (c.var.user.role === 'teacher') w.push(inBatch(inArray(testBatches.batchId, teaches(c))))
  if (batch) w.push(inBatch(eq(testBatches.batchId, num(batch))))
  if (show === 'draft') w.push(isNull(tests.publishedAt)); if (show === 'out') w.push(isNotNull(tests.publishedAt))
  const term = q.trim().slice(0, 60).replace(/[%_\\]/g, ''); if (term) w.push(sql`${tests.name} like ${`%${term}%`}`)
  const [rows, [{ n }]] = await db(c).batch([
    db(c).select({ id: tests.id, name: tests.name, heldOn: tests.heldOn, publishedAt: tests.publishedAt, outOf: tests.outOf, takers: tests.takers, average: tests.average, highest: tests.highest, codes, held: sql<number>`(select count(*) from omr_sheets o where o.test_id = tests.id and o.state = 'ask')`.as('held'), online: sql<number>`exists(select 1 from quizzes z where z.test_id = tests.id)`.as('online'), subjects: sql<string>`(select group_concat(p.subject, ', ') from papers p where p.test_id = tests.id)`.as('subjects') }).from(tests).where(and(...w)).orderBy(desc(tests.heldOn), desc(tests.id)).limit(PAGE).offset((p - 1) * PAGE),
    db(c).select({ n: sql<number>`count(*)` }).from(tests).where(and(...w)),
  ])
  return c.json({ total: n, page: p, size: PAGE, rows })
})

/** Makes a test for some batches of one session. A teacher only for own batches and subjects. */
export async function make(c: Ctx, v: { name: string; heldOn: string; batchIds: number[]; papers: { subject: string; outOf: number }[] }, more: unknown[] = [], dayBox = 'heldOn') {
  const ids = [...new Set(v.batchIds)], found = await db(c).select({ id: batches.id, code: batches.code, sessionId: batches.sessionId, startsOn: academicSessions.startsOn, endsOn: academicSessions.endsOn }).from(batches).innerJoin(academicSessions, eq(academicSessions.id, batches.sessionId)).where(and(inArray(batches.id, ids), eq(batches.active, true)))
  if (found.length !== ids.length) throw bad('batchIds', 'Choose a batch|बैच चुनें')
  if (new Set(found.map(b => b.sessionId)).size > 1) throw bad('batchIds', 'These batches are from different sessions|ये बैच अलग-अलग सत्र के हैं')
  sensible(v.heldOn, dayBox)
  if (c.var.user.role === 'teacher') {
    const own = await db(c).select().from(batchSubjects).where(and(eq(batchSubjects.teacherId, c.var.user.id), inArray(batchSubjects.batchId, ids)))
    if (ids.some(b => !own.some(o => o.batchId === b))) throw bad('batchIds', 'You do not teach in this batch|आप इस बैच में नहीं पढ़ाते')
    v.papers.forEach((p, i) => { if (!own.some(o => o.subject.toLowerCase() === p.subject.toLowerCase())) throw bad(more.length ? 'subject' : `papers.${i}.subject`, 'You do not teach this here|आप यहाँ यह विषय नहीं पढ़ाते') })
  }
  const last = sql<number>`(select max(id) from tests)`
  const q = db(c), [[r]] = await q.batch([
    db(c).insert(tests).values({ sessionId: found[0].sessionId, name: v.name, heldOn: v.heldOn, staffId: c.var.user.id, outOf: v.papers.reduce((n, p) => n + p.outOf, 0) }).returning({ id: tests.id }),
    ...ids.map(batchId => db(c).insert(testBatches).values({ testId: last, batchId })), ...v.papers.map(p => db(c).insert(papers).values({ testId: last, ...p })), ...more,
    note(c, 'test.add', 'test', null, `${v.name}, ${found.map(b => b.code).join(' + ')}, ${v.papers.map(p => `${p.subject} ${p.outOf || 'online'}`).join(', ')}`),
  ] as unknown as Parameters<typeof q.batch>[0]) as unknown as [{ id: number }[]]
  return r.id
}
/** Stops a slip in the year, such as 2072 or 2002. */
export function sensible(day: string, box: string) { const y = +today().slice(0, 4); if (+day.slice(0, 4) < y - 5 || day > `${y + 1}${today().slice(4)}`) throw bad(box, 'Check the year of this date|इस तारीख का साल जाँचें') }
testRoutes.post('/', async c => c.json({ id: await make(c, testForm.parse(await c.req.json())) }, 201))

/* ---- reports: raw rows, put together on the device so that the server stays quick ---- */
/** Published results of some students. Used for one student, for a whole batch, and by the student. */
export async function report(c: Ctx, who: SQL | undefined) {
  const { from = '', to = '' } = c.req.query(), days = and(isNotNull(tests.publishedAt), ...(isDate(from) ? [gte(tests.heldOn, from)] : []), ...(isDate(to) ? [lte(tests.heldOn, to)] : []))
  const ids = db(c).select({ id: students.id }).from(students).where(who), office = c.var.user.role !== 'teacher'
  const [people, rows, marked] = await db(c).batch([
    db(c).select({ id: students.id, no: students.roll, name: students.name, father: students.father, mobile: students.mobile, codes: sql<string | null>`(select group_concat(b.code, ' + ') from enrolments e join batches b on b.id = e.batch_id where e.student_id = students.id and e.end_on is null)`.as('codes') }).from(students).where(who).orderBy(students.name, students.id),
    db(c).select({ s: results.studentId, t: results.testId, m: results.marks, r: results.rank }).from(results).innerJoin(tests, eq(tests.id, results.testId)).where(and(inArray(results.studentId, ids), days)),
    db(c).select({ s: marks.studentId, p: marks.paperId, m: marks.marks }).from(marks).innerJoin(papers, eq(papers.id, marks.paperId)).innerJoin(tests, eq(tests.id, papers.testId)).where(and(inArray(marks.studentId, ids), days)),
  ])
  const seen = db(c).select({ id: results.testId }).from(results).where(inArray(results.studentId, ids))
  const [list, ps] = await db(c).batch([
    db(c).select({ id: tests.id, name: tests.name, heldOn: tests.heldOn, outOf: tests.outOf, takers: tests.takers, average: tests.average, highest: tests.highest }).from(tests).where(and(days, inArray(tests.id, seen))).orderBy(asc(tests.heldOn), asc(tests.id)),
    db(c).select({ id: papers.id, t: papers.testId, subject: papers.subject, outOf: papers.outOf }).from(papers).innerJoin(tests, eq(tests.id, papers.testId)).where(and(days, inArray(tests.id, seen))).orderBy(asc(papers.id)),
  ])
  return { students: people.map(({ father, ...s }) => ({ ...s, ...(office ? { father } : {}) })), tests: list, papers: ps, results: rows, marks: marked }
}
/** One published test as a student sees it: own marks, and the names of the first ten. */
export async function myResult(c: Ctx, id: number) {
  const me = c.var.user.id, [[t], ps, top] = await db(c).batch([
    db(c).select({ id: tests.id, name: tests.name, heldOn: tests.heldOn, outOf: tests.outOf, takers: tests.takers, average: tests.average, highest: tests.highest, marks: results.marks, rank: results.rank, online: sql<number>`exists(select 1 from attempts a where a.test_id = tests.id and a.student_id = ${me})`.as('online') }).from(tests).innerJoin(results, and(eq(results.testId, tests.id), eq(results.studentId, me))).where(and(eq(tests.id, id), isNotNull(tests.publishedAt))),
    db(c).select({ subject: papers.subject, outOf: papers.outOf, marks: marks.marks }).from(papers).leftJoin(marks, and(eq(marks.paperId, papers.id), eq(marks.studentId, me))).where(eq(papers.testId, id)).orderBy(asc(papers.id)),
    db(c).select({ name: students.name, marks: results.marks, rank: results.rank, me: sql<number>`students.id = ${me}`.as('me') }).from(results).innerJoin(students, eq(students.id, results.studentId)).where(and(eq(results.testId, id), lte(results.rank, 10))).orderBy(asc(results.rank), students.name).limit(20),
  ])
  if (!t) throw notFound()
  return { ...t, papers: ps, top: top.map(x => ({ ...x, me: !!x.me })) }
}
/** Students of a batch on a day, with the spellings known from older sheets, and a test that may already be there. For the OMR upload. */
testRoutes.get('/roster', async c => {
  const { on = '', subject = '' } = c.req.query(), ids = (c.req.query('batches') ?? '').split(',').filter(Boolean).slice(0, 10).map(num), office = c.var.user.role !== 'teacher'
  if (!isDate(on) || !ids.length) throw notFound()
  if (!office) { const mine = new Set((await teaches(c)).map(b => b.id)); if (ids.some(i => !mine.has(i))) throw notFound() }
  const inside = sql`${students.id} in (select e.student_id from enrolments e join students s on s.id = e.student_id where e.batch_id in (select value from json_each(${JSON.stringify(ids)})) and e.start_on <= ${on} and (e.end_on is null or e.end_on > ${on}) and (s.left_on is null or s.left_on > ${on}))`
  const [people, also, same] = await db(c).batch([
    db(c).select({ id: students.id, no: students.roll, name: students.name, father: students.father }).from(students).where(inside).orderBy(students.name, students.id),
    db(c).select({ id: omrNames.studentId, key: omrNames.key }).from(omrNames).innerJoin(students, eq(students.id, omrNames.studentId)).where(inside),
    db(c).select({ id: tests.id, name: tests.name, outOf: papers.outOf, publishedAt: tests.publishedAt }).from(tests).innerJoin(papers, eq(papers.testId, tests.id)).where(and(eq(tests.heldOn, on), sql`not exists (select 1 from quizzes z where z.test_id = tests.id)`, sql`lower(${papers.subject}) = ${subject.trim().toLowerCase()}`, exists(db(c).select({ x: sql`1` }).from(testBatches).where(and(eq(testBatches.testId, tests.id), inArray(testBatches.batchId, ids)))))).orderBy(desc(tests.id)).limit(1),
  ])
  return c.json({ people: people.map(({ father, ...p }) => ({ ...p, ...(office ? { father } : {}), also: also.filter(a => a.id === p.id).map(a => a.key) })), same: same[0] ?? null })
})
testRoutes.get('/coming', async c => c.json(await comingTests(c)))
testRoutes.get('/report', async c => {
  const { batch, student } = c.req.query(), teacher = c.var.user.role === 'teacher'
  if (student) { const id = num(student), r = await report(c, and(eq(students.id, id), ...(teacher ? [inMyBatch(c)] : []))); if (!r.students.length) throw notFound(); return c.json(r) }
  const b = num(batch)
  if (teacher && !(await teaches(c)).some(x => x.id === b)) throw notFound()
  return c.json(await report(c, and(eq(students.active, true), exists(db(c).select({ x: sql`1` }).from(enrolments).where(and(eq(enrolments.studentId, students.id), eq(enrolments.batchId, b), isNull(enrolments.endOn)))))))
})

/** Sheets from the OMR app that wait for a person, with the student who owns the roll number on them. */
const held = (c: Ctx, id: number) => db(c).select({ key: omrSheets.key, roll: omrSheets.roll, name: omrSheets.name, marks: omrSheets.marks, why: omrSheets.why, owner: students.id, ownerName: sql<string | null>`students.name`.as('owner_name') }).from(omrSheets).leftJoin(students, eq(students.roll, omrSheets.roll)).where(and(eq(omrSheets.testId, id), eq(omrSheets.state, 'ask'))).orderBy(omrSheets.name)
testRoutes.put('/:id/sheet', async c => {
  const id = num(c.req.param('id')), v = omrChoice.parse(await c.req.json()), t = await open(c, id), p = t.papers[0], sheet = (await held(c, id)).find(s => s.key === v.key), q = db(c)
  if (!sheet || !p?.edit) throw notFound()
  if (v.studentId) {
    if (v.studentId !== sheet.owner && !(await roster(c, id, t.test.heldOn)).some(s => s.id === v.studentId)) throw notFound()
    if (await q.select({ k: omrSheets.key }).from(omrSheets).where(and(eq(omrSheets.testId, id), eq(omrSheets.studentId, v.studentId))).get()) throw new Problem(409, 'This student already has a sheet in this test|इस टेस्ट में इस छात्र की शीट पहले से है')
  }
  const key = nameKey(sheet.name), s = v.studentId
  await q.batch([
    q.update(omrSheets).set({ studentId: s, state: s ? 'ok' : 'out', why: '', hand: true }).where(and(eq(omrSheets.testId, id), eq(omrSheets.key, v.key))),
    ...(s ? [q.insert(marks).values({ paperId: p.id, studentId: s, marks: sheet.marks }).onConflictDoUpdate({ target: [marks.paperId, marks.studentId], set: { marks: sheet.marks } }), ...(key ? [q.insert(omrNames).values({ key, studentId: s }).onConflictDoNothing()] : [])] : []),
    ...(t.test.publishedAt ? rework(c, id) : []), note(c, 'marks.change', 'test', id, `OMR sheet "${sheet.name}", roll ${sheet.roll ?? '–'}, ${sheet.marks / 100}: ${s ? 'joined' : 'left out'}`),
  ] as unknown as Parameters<typeof q.batch>[0])
  return c.json({ ok: true })
})
testRoutes.get('/:id', async c => {
  const id = num(c.req.param('id')), t = await open(c, id)
  const [people, filled, ranks] = await db(c).batch([roster(c, id, t.test.heldOn), db(c).select({ p: marks.paperId, s: marks.studentId, m: marks.marks }).from(marks).innerJoin(papers, eq(papers.id, marks.paperId)).where(eq(papers.testId, id)), db(c).select({ s: results.studentId, m: results.marks, r: results.rank }).from(results).where(eq(results.testId, id))])
  return c.json({ ...t.test, office: c.var.user.role !== 'teacher', papers: t.papers, all: t.all, students: people, marks: filled, results: ranks, held: t.papers[0]?.edit ? await held(c, id) : [], quiz: await quizOf(c, id, !!t.papers[0]?.edit) })
})

testRoutes.patch('/:id', async c => {
  const id = num(c.req.param('id')), v = testEdit.parse(await c.req.json()), t = await open(c, id); mayAll(t)
  if (await isQuiz(c, id)) { // its date and full marks come from the quiz
    const sub = c.var.user.role !== 'teacher' && v.papers[0].subject
    await db(c).batch([db(c).update(tests).set({ name: v.name }).where(eq(tests.id, id)), ...(sub ? [db(c).update(papers).set({ subject: sub }).where(eq(papers.testId, id))] : []), note(c, 'test.edit', 'test', id, `${t.test.name} → ${v.name}`)])
    return c.json({ ok: true })
  }
  if (v.papers.length !== t.papers.length || v.papers.some(p => !t.papers.some(x => x.id === p.id))) throw notFound()
  const top = await db(c).select({ p: marks.paperId, m: sql<number>`max(${marks.marks})` }).from(marks).where(inArray(marks.paperId, t.papers.map(p => p.id))).groupBy(marks.paperId)
  if (v.heldOn > today() && (t.test.publishedAt || top.length)) throw bad('heldOn', 'Marks are already filled, so the date cannot be in the future|अंक भरे जा चुके हैं, इसलिए तारीख आगे की नहीं हो सकती')
  t.papers.forEach((p, i) => { const n = v.papers.find(x => x.id === p.id)!.outOf, m = (top.find(x => x.p === p.id)?.m ?? 0) / 100; if (n < m) throw bad(`papers.${i}.outOf`, `Someone already has ${m} marks|किसी के ${m} अंक पहले से हैं`) })
  await db(c).batch([db(c).update(tests).set({ name: v.name, heldOn: v.heldOn, outOf: v.papers.reduce((n, p) => n + p.outOf, 0) }).where(eq(tests.id, id)), ...v.papers.map(p => db(c).update(papers).set({ outOf: p.outOf, ...(p.subject && c.var.user.role !== 'teacher' ? { subject: p.subject } : {}) }).where(eq(papers.id, p.id))),
    note(c, 'test.edit', 'test', id, `${t.test.name}, ${t.test.heldOn} → ${v.name}, ${v.heldOn}; ${t.papers.map(p => `${p.subject} ${p.outOf} → ${v.papers.find(x => x.id === p.id)!.outOf}`).join(', ')}`)])
  return c.json({ ok: true })
})

/** Saves the boxes that changed in one subject. */
testRoutes.put('/:id/marks', async c => {
  const id = num(c.req.param('id')), v = marksForm.parse(await c.req.json()), t = await open(c, id), p = t.papers.find(x => x.id === v.paperId)
  if (!p) throw notFound()
  if (!p.edit) throw new Problem(403, 'This subject is with another teacher|यह विषय दूसरे शिक्षक का है')
  const list = await roster(c, id, t.test.heldOn), people = new Set(list.map(s => s.id)), roll = new Map(list.map(s => [s.id, s.no])), old = new Map((await db(c).select().from(marks).where(eq(marks.paperId, p.id))).map(m => [m.studentId, m.marks]))
  if (new Set(v.rows.map(r => r.id)).size !== v.rows.length || v.rows.some(r => !people.has(r.id))) throw notFound()
  if (t.test.heldOn > today()) throw new Problem(400, 'This test is still to come. Fill the marks after it|यह टेस्ट अभी होना है। होने के बाद अंक भरें')
  const over = v.rows.find(r => typeof r.m === 'number' && Math.abs(r.m) > p.outOf); if (over) throw new Problem(400, `Marks cannot be above ${p.outOf}|अंक ${p.outOf} से ज़्यादा नहीं हो सकते`)
  const clear = v.rows.filter(r => r.m === 'clear').map(r => r.id), set = v.rows.filter(r => r.m !== 'clear').map(r => [r.id, r.m === null ? null : Math.round((r.m as number) * 100)])
  if (clear.length && t.test.publishedAt) throw new Problem(400, 'The result is out. Write a mark, or A for absent|रिज़ल्ट निकल चुका है। अंक लिखें, या अनुपस्थित के लिए A')
  const show = (m: number | null | undefined) => m === undefined ? '–' : m === null ? 'A' : m / 100, moved = v.rows.filter(r => old.has(r.id)).map(r => `${roll.get(r.id)}: ${show(old.get(r.id))} → ${r.m === 'clear' ? '–' : r.m ?? 'A'}`)
  if (v.names.some(n => !people.has(n.id))) throw notFound()
  const known = JSON.stringify(v.names.map(n => [nameKey(n.name), n.id]).filter(n => n[0])), room = JSON.stringify([...people])
  const q = db(c)
  await q.batch([
    // A spelling belongs to one student of this batch: the newest choice wins.
    q.delete(omrNames).where(and(sql`${omrNames.key} in (select json_extract(value, '$[0]') from json_each(${known}))`, sql`${omrNames.studentId} in (select value from json_each(${room}))`)),
    q.insert(omrNames).select(sql`select json_extract(value, '$[0]'), json_extract(value, '$[1]') from json_each(${known}) where true`).onConflictDoNothing(),
    // One statement however many boxes there are: the free plan counts statements and time.
    q.insert(marks).select(sql`select ${p.id}, json_extract(value, '$[0]'), json_extract(value, '$[1]') from json_each(${JSON.stringify(set)}) where true`).onConflictDoUpdate({ target: [marks.paperId, marks.studentId], set: { marks: sql`excluded.marks` } }),
    q.delete(marks).where(and(eq(marks.paperId, p.id), sql`${marks.studentId} in (select value from json_each(${JSON.stringify(clear)}))`)),
    ...(t.test.publishedAt ? rework(c, id) : []),
    // While filling a draft, only changed marks are worth a line each.
    ...(moved.length || t.test.publishedAt ? [note(c, 'marks.change', 'test', id, `${t.test.name}, ${p.subject}: ${moved.slice(0, 40).join('; ') || 'new marks'}${moved.length > 40 ? ` and ${moved.length - 40} more` : ''}`)] : []),
  ])
  return c.json({ ok: true })
})

testRoutes.post('/:id/publish', async c => {
  const id = num(c.req.param('id')), { on } = await c.req.json<{ on: boolean }>(), t = await open(c, id); mayAll(t)
  if (!!t.test.publishedAt === !!on) return c.json({ ok: true })
  if (on) {
    const z = await isQuiz(c, id)
    if (z) { if (z.closesAt > Date.now()) throw new Problem(409, 'Students can still give this test. Close it first|छात्र अभी यह टेस्ट दे सकते हैं। पहले इसे बंद करें'); await grade(c, id, { keep: true }) }
    const people = await roster(c, id, t.test.heldOn), n = (await db(c).select({ n: sql<number>`count(marks)` }).from(marks).where(inArray(marks.paperId, t.papers.map(p => p.id))).get())!.n
    if (t.test.heldOn > today()) throw new Problem(400, 'This test is still to come|यह टेस्ट अभी होना है')
    if (!n) throw new Problem(400, 'Fill the marks first|पहले अंक भरें')
    const ids = JSON.stringify(people.map(s => s.id))
    await db(c).batch([
      // An empty box becomes absent.
      db(c).insert(marks).select(sql`select p.id, j.value, null from papers p join json_each(${ids}) j where p.test_id = ${id}`).onConflictDoNothing(),
      ...rework(c, id), db(c).update(tests).set({ publishedAt: new Date().toISOString() }).where(eq(tests.id, id)), note(c, 'test.publish', 'test', id, t.test.name),
    ])
  } else await db(c).batch([db(c).delete(results).where(eq(results.testId, id)), db(c).update(tests).set({ publishedAt: null, takers: null, average: null, highest: null }).where(eq(tests.id, id)), note(c, 'test.hide', 'test', id, t.test.name)])
  return c.json({ ok: true })
})
testRoutes.delete('/:id', async c => {
  const id = num(c.req.param('id')), t = await open(c, id); mayAll(t)
  if (t.test.publishedAt) throw new Problem(409, 'The result is out. Take it back first|रिज़ल्ट निकल चुका है। पहले उसे वापस लें')
  await db(c).batch([db(c).delete(marks).where(inArray(marks.paperId, t.papers.map(p => p.id))), db(c).delete(papers).where(eq(papers.testId, id)), db(c).delete(omrSheets).where(eq(omrSheets.testId, id)), db(c).delete(attempts).where(eq(attempts.testId, id)), db(c).delete(questions).where(eq(questions.testId, id)), db(c).delete(quizzes).where(eq(quizzes.testId, id)), db(c).delete(testBatches).where(eq(testBatches.testId, id)), db(c).delete(tests).where(eq(tests.id, id)), note(c, 'test.remove', 'test', id, `${t.test.name}, ${t.test.codes}, ${t.test.heldOn}`)])
  return c.json({ ok: true })
})

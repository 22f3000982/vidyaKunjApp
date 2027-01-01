// Tests that students take on their phone. A quiz hangs on an ordinary test, so ranks, reports and PTM pages work as for any other.
import { and, asc, desc, eq, exists, inArray, isNotNull, isNull, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { answerSheet, clockMs, questionList, quizEdit, quizNew } from '../shared/rules.ts'
import { note, only } from './auth.ts'
import { type App, type Ctx, db, notFound, Problem } from './env.ts'
import { attempts, enrolments, marks, papers, questions, quizzes, testBatches, tests } from './schema.ts'
import { codes, sensible, make, open, rework } from './tests.ts'

const num = (v: string | undefined) => { const n = Number(v); if (!Number.isInteger(n) || n < 1) throw notFound(); return n }
/** Slow phones get this long after the last second. */
const GRACE = 30_000
const over = () => new Problem(409, 'The time is over. Your saved answers are counted|समय खत्म हो गया। सेव हुए उत्तर गिने जाएँगे')

/** Marks the answer sheets. `keep` leaves marks that are already there, such as one corrected by hand. */
export const grade = (c: Ctx, testId: number, one: { student?: number; keep?: boolean } = {}) => {
  const q = db(c).insert(marks).select(sql`select p.id, a.student_id, coalesce(sum(case when q.id is null then 0 when j.value = q.answer then z.plus else -z.minus end), 0) from attempts a join quizzes z on z.test_id = a.test_id join papers p on p.test_id = a.test_id left join json_each(a.answers) j on 1 = 1 left join questions q on q.id = cast(j.key as integer) and q.test_id = a.test_id
    where a.test_id = ${testId} ${one.student ? sql`and a.student_id = ${one.student}` : sql``} group by p.id, a.student_id`)
  return one.keep ? q.onConflictDoNothing() : q.onConflictDoUpdate({ target: [marks.paperId, marks.studentId], set: { marks: sql`excluded.marks` } })
}
/** What the teacher's page shows about a quiz. Only those who may fill the marks see the answers. */
export async function quizOf(c: Ctx, id: number, edit: boolean) {
  const [[z], list, [n]] = await db(c).batch([
    db(c).select().from(quizzes).where(eq(quizzes.testId, id)), db(c).select({ id: questions.id, body: questions.body, options: questions.options, answer: questions.answer }).from(questions).where(eq(questions.testId, id)).orderBy(asc(questions.pos)),
    db(c).select({ started: sql<number>`count(*)`.as('started'), done: sql<number>`count(submitted_at)`.as('done') }).from(attempts).where(eq(attempts.testId, id)),
  ])
  if (!z) return null
  const { testId: _, ...rest } = z
  return { ...rest, now: Date.now(), count: list.length, started: n.started, done: n.done, questions: edit ? list.map(q => ({ ...q, options: JSON.parse(q.options) as string[] })) : [] }
}

export const quizRoutes = new Hono<App>()
quizRoutes.use(only('admin', 'teacher'))
async function mine(c: Ctx) {
  const id = num(c.req.param('id')), t = await open(c, id), z = await db(c).select().from(quizzes).where(eq(quizzes.testId, id)).get()
  if (!z || !t.papers[0]?.edit) throw notFound()
  return { id, t, z, out: !!t.test.publishedAt }
}
const times = (v: { opensAt: string; closesAt: string; minutes: number; plus: number; minus: number }) => ({ minutes: v.minutes, plus: v.plus * 100, minus: Math.round(v.minus * 100), opensAt: clockMs(v.opensAt), closesAt: clockMs(v.closesAt) })
quizRoutes.post('/', async c => {
  const v = quizNew.parse(await c.req.json()), last = sql<number>`(select max(id) from tests)`
  const id = await make(c, { name: v.name, heldOn: v.opensAt.slice(0, 10), batchIds: v.batchIds, papers: [{ subject: v.subject, outOf: 0 }] }, [db(c).insert(quizzes).values({ testId: last, ...times(v) })], 'opensAt')
  return c.json({ id }, 201)
})
quizRoutes.patch('/:id', async c => {
  const v = quizEdit.parse(await c.req.json()), { id, t, z, out } = await mine(c), n = times(v), used = !!(await db(c).select({ s: attempts.studentId }).from(attempts).where(eq(attempts.testId, id)).limit(1).get())
  if (out) throw new Problem(409, 'The result is out. Take it back first|रिज़ल्ट निकल चुका है। पहले उसे वापस लें')
  if (used && (n.opensAt !== z.opensAt || n.plus !== z.plus || n.minus !== z.minus)) throw new Problem(409, 'Students have started. Only the name, minutes and end can change now|छात्र शुरू कर चुके हैं। अब सिर्फ़ नाम, मिनट और खत्म होने का समय बदल सकता है')
  sensible(v.opensAt.slice(0, 10), 'opensAt')
  const full = sql<number>`(select count(*) from questions where test_id = ${id}) * ${v.plus}`
  await db(c).batch([db(c).update(quizzes).set(n).where(eq(quizzes.testId, id)), db(c).update(tests).set({ name: v.name, heldOn: v.opensAt.slice(0, 10), outOf: full }).where(eq(tests.id, id)), db(c).update(papers).set({ outOf: full }).where(eq(papers.testId, id)), note(c, 'test.edit', 'test', id, `${t.test.name} → ${v.name}, ${v.opensAt} to ${v.closesAt}, ${v.minutes} min, +${v.plus} −${v.minus}`)])
  return c.json({ ok: true })
})
/** Saves the whole list. Once someone has started, the questions stay as they are. */
quizRoutes.put('/:id/questions', async c => {
  const { list } = questionList.parse(await c.req.json()), { id, z, out } = await mine(c), none = sql`not exists (select 1 from attempts where test_id = ${id})`
  if (out || (await db(c).select({ s: attempts.studentId }).from(attempts).where(eq(attempts.testId, id)).limit(1).get())) throw new Problem(409, 'Students have started, so questions cannot change. You can still correct a right answer|छात्र शुरू कर चुके हैं, इसलिए प्रश्न नहीं बदल सकते। सही उत्तर अब भी सुधार सकते हैं')
  const full = sql<number>`(select count(*) from questions where test_id = ${id}) * ${z.plus / 100}`, rows = JSON.stringify(list.map((q, i) => [i + 1, q.body, JSON.stringify(q.options), q.answer]))
  await db(c).batch([db(c).delete(questions).where(and(eq(questions.testId, id), none)), db(c).insert(questions).select(sql`select null, ${id}, json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]'), json_extract(value, '$[3]') from json_each(${rows}) where ${none}`),
    db(c).update(papers).set({ outOf: full }).where(eq(papers.testId, id)), db(c).update(tests).set({ outOf: full }).where(eq(tests.id, id)), note(c, 'quiz.questions', 'test', id, `${list.length} questions`)])
  return c.json({ ok: true })
})
/** Corrects the right answer of one question. Everyone is marked again. */
quizRoutes.post('/:id/answer', async c => {
  const b = await c.req.json<{ question?: unknown; answer?: unknown }>(), { id, out } = await mine(c), q = await db(c).select().from(questions).where(and(eq(questions.testId, id), eq(questions.id, num(String(b.question))))).get(), a = Number(b.answer)
  if (!q || !Number.isInteger(a) || a < 0 || a >= (JSON.parse(q.options) as string[]).length) throw notFound()
  const x = db(c)
  if (a !== q.answer) await x.batch([x.update(questions).set({ answer: a }).where(eq(questions.id, q.id)),
    // Only sheets that are already marked: the others are marked when they are handed in.
    x.update(marks).set({ marks: sql`marks + (select coalesce(sum(case when j.value = ${a} then z.plus + z.minus when j.value = ${q.answer} then -(z.plus + z.minus) else 0 end), 0) from attempts t join quizzes z on z.test_id = t.test_id join json_each(t.answers) j on cast(j.key as integer) = ${q.id} where t.test_id = ${id} and t.student_id = marks.student_id)` }).where(and(isNotNull(marks.marks), inArray(marks.paperId, x.select({ id: papers.id }).from(papers).where(eq(papers.testId, id))))),
    ...(out ? rework(c, id) : []), note(c, 'quiz.answer', 'test', id, `Question ${q.pos}: ${'ABCDEF'[q.answer]} → ${'ABCDEF'[a]}`)] as unknown as Parameters<typeof x.batch>[0])
  return c.json({ ok: true })
})
quizRoutes.post('/:id/close', async c => {
  const { id, t, z } = await mine(c), now = Date.now()
  if (z.opensAt > now) throw new Problem(409, 'This test has not started yet|यह टेस्ट अभी शुरू नहीं हुआ')
  if (z.closesAt > now) await db(c).batch([db(c).update(quizzes).set({ closesAt: now }).where(eq(quizzes.testId, id)), note(c, 'quiz.close', 'test', id, t.test.name)])
  return c.json({ ok: true })
})

/* ---- the student's side ---- */
export const myQuizRoutes = new Hono<App>()
myQuizRoutes.use(only('student'))
const inIt = (c: Ctx) => exists(db(c).select({ x: sql`1` }).from(testBatches).where(and(eq(testBatches.testId, tests.id), inArray(testBatches.batchId, db(c).select({ id: enrolments.batchId }).from(enrolments).where(and(eq(enrolments.studentId, c.var.user.id), isNull(enrolments.endOn)))))))
/** A function, because tests.ts and this file need each other. */
const shown = () => ({ id: tests.id, name: tests.name, subject: papers.subject, outOf: tests.outOf, publishedAt: tests.publishedAt, minutes: quizzes.minutes, plus: quizzes.plus, minus: quizzes.minus, opensAt: quizzes.opensAt, closesAt: quizzes.closesAt, startedAt: attempts.startedAt, submittedAt: attempts.submittedAt, count: sql<number>`(select count(*) from questions q where q.test_id = tests.id)`.as('n_questions'), codes })
const base = (c: Ctx) => db(c).select(shown()).from(tests).innerJoin(quizzes, eq(quizzes.testId, tests.id)).innerJoin(papers, eq(papers.testId, tests.id)).leftJoin(attempts, and(eq(attempts.testId, tests.id), eq(attempts.studentId, c.var.user.id)))
type One = Awaited<ReturnType<typeof base>>[number]
const ends = (t: One) => t.startedAt === null ? null : Math.min(t.startedAt + t.minutes * 60_000, t.closesAt)
const state = (t: One, now = Date.now()) => t.submittedAt || (t.startedAt && now > ends(t)!) ? 'done' : t.startedAt ? 'running' : now < t.opensAt ? 'soon' : now < t.closesAt ? 'open' : 'missed'
myQuizRoutes.get('/', async c => {
  if (!c.var.user.active) return c.json({ now: Date.now(), rows: [] })
  // A test without questions is still being made.
  const rows = await base(c).where(and(inIt(c), sql`exists (select 1 from questions q where q.test_id = tests.id)`)).orderBy(desc(quizzes.opensAt)).limit(40)
  return c.json({ now: Date.now(), rows: rows.map(({ publishedAt, startedAt: _s, submittedAt: _d, ...t }, i) => ({ ...t, state: state(rows[i]), out: !!publishedAt })) })
})
async function sheet(c: Ctx, id: number) {
  const t = await base(c).where(eq(tests.id, id)).get()
  if (!t) throw notFound()
  const s = state(t), out = !!t.publishedAt
  if (s !== 'running' && !(out && t.startedAt)) return c.json({ id, name: t.name, state: s, out })
  const [qs, [a]] = await db(c).batch([db(c).select({ id: questions.id, body: questions.body, options: questions.options, answer: questions.answer }).from(questions).where(eq(questions.testId, id)).orderBy(asc(questions.pos)), db(c).select({ answers: attempts.answers }).from(attempts).where(and(eq(attempts.testId, id), eq(attempts.studentId, c.var.user.id)))])
  const list = qs.map(({ answer, options, ...q }) => ({ ...q, options: JSON.parse(options) as string[], ...(out ? { answer } : {}) }))
  // Neighbours get the questions in another order. It is always the same order for one student.
  if (!out) { let r = (c.var.user.id * 7919 + id * 104729) >>> 0; for (let i = list.length - 1; i > 0; i--) { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; const j = Math.floor(r / 2 ** 32 * (i + 1)); [list[i], list[j]] = [list[j], list[i]] } }
  return c.json({ id, name: t.name, subject: t.subject, plus: t.plus, minus: t.minus, state: s, out, now: Date.now(), endsAt: ends(t), answers: JSON.parse(a.answers), questions: list })
}
myQuizRoutes.get('/:id', c => sheet(c, num(c.req.param('id'))))
myQuizRoutes.post('/:id/start', async c => {
  const id = num(c.req.param('id')), t = c.var.user.active ? await base(c).where(and(eq(tests.id, id), inIt(c))).get() : undefined
  if (!t || !t.count) throw notFound()
  const s = state(t)
  if (s === 'soon') throw new Problem(409, 'This test has not started yet|यह टेस्ट अभी शुरू नहीं हुआ')
  if (s === 'missed') throw new Problem(409, 'This test is over|यह टेस्ट खत्म हो चुका है')
  if (s === 'done') throw new Problem(409, 'You have already given this test|आप यह टेस्ट दे चुके हैं')
  if (s === 'open') await db(c).insert(attempts).values({ testId: id, studentId: c.var.user.id, startedAt: Date.now() }).onConflictDoNothing()
  return sheet(c, id)
})
/** Saves the answers so far. With `done` the test is handed in and marked. */
myQuizRoutes.put('/:id', async c => {
  const id = num(c.req.param('id')), v = answerSheet.parse(await c.req.json()), now = Date.now(), me = c.var.user.id
  const ok = await db(c).update(attempts).set({ answers: JSON.stringify(v.answers), ...(v.done ? { submittedAt: now } : {}) }).where(and(eq(attempts.testId, id), eq(attempts.studentId, me), isNull(attempts.submittedAt), sql`exists (select 1 from quizzes z where z.test_id = ${id} and min(attempts.started_at + z.minutes * 60000, z.closes_at) + ${GRACE} >= ${now})`)).returning({ id: attempts.testId }).get()
  if (!ok) {
    const a = await db(c).select({ done: attempts.submittedAt }).from(attempts).where(and(eq(attempts.testId, id), eq(attempts.studentId, me))).get()
    if (!a) throw notFound()
    // The phone sent it twice because the first answer got lost on the way.
    if (a.done && v.done) return c.json({ ok: true })
    throw over()
  }
  if (v.done) await grade(c, id, { student: me })
  return c.json({ ok: true })
})

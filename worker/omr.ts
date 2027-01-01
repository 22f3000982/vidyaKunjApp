// Results sent by the OMR app. They come from its server, with a key that no phone ever sees.
// The roll number decides whose sheet it is. The name is only a silent check: if it is clearly someone else's,
// the sheet waits for a person, because one wrongly read digit would give the marks to another child.
import { and, eq, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { alike, batchesMeant, guessTitle, nameKey } from '../shared/names.ts'
import { omrResult, today } from '../shared/rules.ts'
import { note } from './auth.ts'
import { type App, db, Problem } from './env.ts'
import { academicSessions, batches, batchSubjects, enrolments, marks, omrNames, omrSheets, papers, staff, students, testBatches, tests } from './schema.ts'
import { rework } from './tests.ts'

const digest = async (v: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)))].join()
/** Below this, the name on the sheet is another child's name. */
const SAME = 0.7

export const omrRoutes = new Hono<App>()
omrRoutes.use(async (c, next) => {
  const sent = /^Bearer (.{20,200})$/.exec(c.req.header('authorization') ?? '')?.[1]
  if (!c.env.OMR_KEY || c.env.OMR_KEY.length < 20 || !sent || await digest(sent) !== await digest(c.env.OMR_KEY)) throw new Problem(403, 'Not allowed|इजाज़त नहीं है')
  c.set('user', { role: 'admin', id: 0, name: 'OMR app', mustChange: false, active: true })
  await next()
})
/** Lets the OMR app show "connected", and warn when no batch code is in a test's name. */
omrRoutes.get('/ping', async c => c.json({ ok: true, batches: (await db(c).select({ code: batches.code }).from(batches).innerJoin(academicSessions, eq(academicSessions.id, batches.sessionId)).where(and(eq(batches.active, true), eq(academicSessions.current, true))).orderBy(batches.code)).map(b => b.code) }))

omrRoutes.post('/result', async c => {
  const v = omrResult.parse(await c.req.json()), q = db(c), rolls = JSON.stringify([...new Set(v.sheets.flatMap(s => s.roll ? [s.roll] : []))])
  const [found, [old], bs, [boss]] = await q.batch([
    q.select({ id: students.id, roll: students.roll, name: students.name, active: students.active }).from(students).where(sql`${students.roll} in (select value from json_each(${rolls}))`),
    q.select({ id: tests.id, publishedAt: tests.publishedAt, title: tests.omrTitle, /* two columns called id would become one here */ paperId: sql<number>`papers.id`.as('paper_id') }).from(tests).innerJoin(papers, eq(papers.testId, tests.id)).where(eq(tests.omrId, v.test)),
    q.select({ id: batches.id, code: batches.code, sessionId: batches.sessionId, startsOn: academicSessions.startsOn, endsOn: academicSessions.endsOn }).from(batches).innerJoin(academicSessions, eq(academicSessions.id, batches.sessionId)).where(and(eq(batches.active, true), eq(academicSessions.current, true))),
    q.select({ id: staff.id }).from(staff).where(eq(staff.role, 'owner')).orderBy(staff.id).limit(1),
  ])
  if (!boss) throw new Problem(409, 'The app is not set up yet|ऐप अभी तैयार नहीं है')
  const ids = JSON.stringify(found.map(s => s.id)), [also, inBatch, was] = await q.batch([
    q.select().from(omrNames).where(sql`${omrNames.studentId} in (select value from json_each(${ids}))`),
    q.select({ s: enrolments.studentId, b: enrolments.batchId }).from(enrolments).where(and(sql`${enrolments.studentId} in (select value from json_each(${ids}))`, sql`${enrolments.endOn} is null`)),
    q.select().from(omrSheets).where(eq(omrSheets.testId, old?.id ?? 0)),
  ])
  if (was.length && !v.sheets.some(s => was.some(w => w.key === s.key))) throw new Problem(409, 'Other sheets were already sent for this test, maybe from another phone. Check all sheets of a test on one phone, or make a new test|इस टेस्ट की दूसरी शीट पहले भेजी जा चुकी हैं, शायद दूसरे फ़ोन से। एक टेस्ट की सभी शीट एक ही फ़ोन पर जाँचें, या नया टेस्ट बनाएँ')
  // The batch is written in the test's name. A student of another batch is then a sign of a wrongly read number.
  const named = new Set(batchesMeant(v.name, bs).map(b => b.id)), member = new Set(inBatch.filter(e => named.has(e.b)).map(e => e.s))
  const by = new Map(found.map(s => [s.roll, s])), before = new Map(was.map(s => [s.key, s]))
  const rows = v.sheets.map(s => {
    const p = before.get(s.key), base = { key: s.key, roll: s.roll, name: s.name, marks: Math.round(s.marks * 100) }
    // A person's choice stays as long as the sheet says the same.
    if (p?.hand && p.roll === s.roll && p.name === s.name) return { ...base, studentId: p.studentId, state: p.state, why: '', hand: true }
    const who = s.roll ? by.get(s.roll) : undefined, ask = (why: string) => ({ ...base, studentId: null as number | null, state: 'ask' as 'ask' | 'ok' | 'out', why, hand: false })
    if (!s.roll) return ask('none')
    if (!who) return ask('unknown')
    if (!who.active) return ask('left')
    if (s.name && alike(s.name, who.name) < SAME && !also.some(a => a.studentId === who.id && a.key === nameKey(s.name))) return ask('name')
    if (named.size && !member.has(who.id)) return ask('batch')
    return { ...ask(''), studentId: who.id, state: 'ok' as const }
  })
  const times = new Map<number, number>(); for (const r of rows) if (r.state === 'ok') times.set(r.studentId!, (times.get(r.studentId!) ?? 0) + 1)
  for (const r of rows) if (r.state === 'ok' && !r.hand && times.get(r.studentId!)! > 1) Object.assign(r, { state: 'ask', studentId: null, why: 'twice' })
  const ok = rows.filter(r => r.state === 'ok')

  // Which batches sat this test: of those in its name, or of all if it names none, those with a real share of the sheets. One visitor does not make a whole batch absent.
  const left = new Set(ok.map(r => r.studentId!)), open = new Map(bs.filter(b => !named.size || named.has(b.id)).map(b => [b.id, b])), size = new Map((await q.select({ b: enrolments.batchId, n: sql<number>`count(*)` }).from(enrolments).innerJoin(students, eq(students.id, enrolments.studentId)).where(and(sql`${enrolments.endOn} is null`, eq(students.active, true))).groupBy(enrolments.batchId)).map(x => [x.b, x.n])), sat: number[] = []
  for (;;) {
    const n = new Map<number, number>(); for (const e of inBatch) if (left.has(e.s) && open.has(e.b)) n.set(e.b, (n.get(e.b) ?? 0) + 1)
    const top = [...n].sort((a, b) => b[1] - a[1])[0]
    if (!top || (sat.length && top[1] < Math.max(3, (size.get(top[0]) ?? 0) * 0.2))) break
    sat.push(top[0]); for (const e of inBatch) if (e.b === top[0]) left.delete(e.s)
  }
  if (!sat.length && named.size) sat.push([...named][0])
  let id = old?.id
  const g = guessTitle(v.name), renamed = old?.title != null && old.title !== v.name, about: unknown[] = []
  if (!id || renamed) {
    const subs = await q.select({ subject: batchSubjects.subject }).from(batchSubjects).where(sql`${batchSubjects.batchId} in (select value from json_each(${JSON.stringify(sat)}))`), session = open.get(sat[0]) ?? bs[0]
    if (!session) throw new Problem(409, 'Add a batch in the app first|पहले ऐप में बैच जोड़ें')
    const day = v.heldOn || g.heldOn, heldOn = day && day <= today() && day >= session.startsOn ? day : null, subject = g.subject(subs.map(s => s.subject)) || g.said, name = g.name || 'OMR test', last = sql<number>`(select max(id) from tests)`
    if (id) about.push(q.update(tests).set({ name, omrTitle: v.name, ...(heldOn ? { heldOn } : {}) }).where(eq(tests.id, id)), ...(subject ? [q.update(papers).set({ subject }).where(eq(papers.testId, id))] : []),
      // Another batch: those marked absent only for being in the old one are taken out.
      ...(sat.length ? [q.delete(testBatches).where(eq(testBatches.testId, id)), q.delete(marks).where(and(eq(marks.paperId, old!.paperId), sql`${marks.marks} is null`))] : []))
    else await q.batch([
      q.insert(tests).values({ sessionId: session.sessionId, name, heldOn: heldOn ?? today(), staffId: boss.id, outOf: v.outOf, omrId: v.test, omrTitle: v.name }),
      q.insert(papers).values({ testId: last, subject: subject || 'Test', outOf: v.outOf }),
      ...sat.map(batchId => q.insert(testBatches).values({ testId: last, batchId })), note(c, 'test.add', 'test', last, `${g.name}, ${sat.map(b => open.get(b)!.code).join(' + ')}, ${v.sheets.length} sheets`),
    ])
    id ??= (await q.select({ id: tests.id }).from(tests).where(eq(tests.omrId, v.test)).get())!.id
  }
  const show = v.publish && !old?.publishedAt && rows.every(r => r.state !== 'ask'), out = !!old?.publishedAt || show
  const paper = old?.paperId ?? (await q.select({ id: papers.id }).from(papers).where(eq(papers.testId, id)).get())!.id
  // Only what changed in the OMR app is written, so a mark corrected here by hand is not undone by sending again.
  const had = new Map(was.filter(s => s.state === 'ok').map(s => [s.studentId!, s.marks])), now = new Set(ok.map(r => r.studentId!)), set = JSON.stringify(ok.filter(r => had.get(r.studentId!) !== r.marks).map(r => [r.studentId, r.marks])), gone = JSON.stringify([...had.keys()].filter(s => !now.has(s)))
  await q.batch([
    ...about, q.delete(omrSheets).where(eq(omrSheets.testId, id)),
    q.insert(omrSheets).select(sql`select ${id}, json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]'), json_extract(value, '$[3]'), json_extract(value, '$[4]'), json_extract(value, '$[5]'), json_extract(value, '$[6]'), json_extract(value, '$[7]') from json_each(${JSON.stringify(rows.map(r => [r.key, r.roll, r.name, r.marks, r.studentId, r.state, r.why, r.hand ? 1 : 0]))}) where true`),
    q.delete(marks).where(and(eq(marks.paperId, paper), sql`${marks.studentId} in (select value from json_each(${gone}))`)),
    q.insert(marks).select(sql`select ${paper}, json_extract(value, '$[0]'), json_extract(value, '$[1]') from json_each(${set}) where true`).onConflictDoUpdate({ target: [marks.paperId, marks.studentId], set: { marks: sql`excluded.marks` } }),
    ...sat.map(batchId => q.insert(testBatches).values({ testId: id, batchId }).onConflictDoNothing()),
    q.update(papers).set({ outOf: v.outOf }).where(eq(papers.id, paper)), q.update(tests).set({ outOf: v.outOf }).where(eq(tests.id, id)),
    // After publishing, everyone of the batches has a mark or is absent.
    ...(out ? [q.insert(marks).select(sql`select ${paper}, s.id, null from students s where s.id in (select e.student_id from enrolments e join test_batches x on x.batch_id = e.batch_id join tests t on t.id = x.test_id join students k on k.id = e.student_id
      where t.id = ${id} and e.start_on <= t.held_on and (e.end_on is null or e.end_on > t.held_on) and (k.left_on is null or k.left_on > t.held_on))`).onConflictDoNothing(), ...rework(c, id)] : []),
    ...(show ? [q.update(tests).set({ publishedAt: new Date().toISOString() }).where(eq(tests.id, id)), note(c, 'test.publish', 'test', id, 'from the OMR app')] : []), ...(old ? [note(c, 'marks.change', 'test', id, `sent again from the OMR app: ${v.sheets.length} sheets`)] : []),
  ] as unknown as Parameters<typeof q.batch>[0])
  return c.json({ test: id, joined: ok.length, left: rows.filter(r => r.state === 'ask').map(({ key, roll, name, why }) => ({ key, roll, name, why })), published: out, batches: sat.map(b => open.get(b)!.code) }, old ? 200 : 201)
})

import { Hono } from 'hono'
import { ZodError } from 'zod'
import { errorsOf } from '../shared/rules.ts'
import { auth, signedIn } from './auth.ts'
import { backupRoutes, nightly } from './backup.ts'
import { type App, type Env, Problem } from './env.ts'
import { feeRoutes } from './fees.ts'
import { moneyRoutes } from './money.ts'
import { batchRoutes, homeRoutes, staffRoutes } from './office.ts'
import { incidentRoutes, materialRoutes, noticeRoutes } from './board.ts'
import { omrRoutes } from './omr.ts'
import { myQuizRoutes, quizRoutes } from './quiz.ts'
import { countHit, statsRoutes } from './stats.ts'
import { testRoutes } from './tests.ts'
import { lessonRoutes } from './timetable.ts'
import { fileRoutes, myRoutes, studentRoutes } from './students.ts'

const app = new Hono<App>().basePath('/api')

app.use(async (c, next) => {
  // A change must come from our own page: other sites cannot send this header.
  // The OMR app's server is no browser and has no login cookie: its key is checked in omr.ts.
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD' && !c.req.path.startsWith('/api/omr/')) {
    const o = c.req.header('origin')
    if (c.req.header('x-vk') !== '1' || (o && new URL(o).host !== new URL(c.req.url).host)) throw new Problem(403, 'Open the app again|ऐप फिर से खोलें')
  }
  countHit(c)
  await next()
  c.header('x-content-type-options', 'nosniff'); c.header('referrer-policy', 'no-referrer'); c.header('strict-transport-security', 'max-age=31536000')
  if (!c.res.headers.has('cache-control')) c.header('cache-control', 'no-store')
})
app.route('/', auth)
app.route('/omr', omrRoutes)
for (const [path, r] of [['/students', studentRoutes], ['/files', fileRoutes], ['/my/online', myQuizRoutes], ['/my', myRoutes], ['/quiz', quizRoutes], ['/notes', materialRoutes], ['/notices', noticeRoutes], ['/incidents', incidentRoutes], ['/stats', statsRoutes], ['/backup', backupRoutes], ['/fees', feeRoutes], ['/money', moneyRoutes], ['/tests', testRoutes], ['/timetable', lessonRoutes], ['/batches', batchRoutes], ['/staff', staffRoutes]] as const) { app.use(path + '/*', signedIn); app.route(path, r) } // '/x/*' also matches '/x' itself
app.use('/home', signedIn); app.use('/log', signedIn); app.route('/', homeRoutes)

app.notFound(c => c.json({ error: 'Not found|नहीं मिला' }, 404))
app.onError((e, c) => {
  if (e instanceof Problem) return c.json({ error: e.message, fields: e.fields }, e.status)
  if (e instanceof ZodError) return c.json({ error: 'Check the marked boxes|निशान वाले खाने जाँचें', fields: errorsOf(e) }, 400)
  if (e instanceof SyntaxError) return c.json({ error: 'The app sent something wrong|ऐप ने कुछ गलत भेजा' }, 400)
  const why = String(e.message) + String((e as { cause?: unknown }).cause ?? '')
  if (/above the salary/.test(why)) return c.json({ error: 'This is more than the salary that is left. Open it again|यह बाकी वेतन से ज़्यादा है। फिर से खोलें' }, 409)
  if (/CHECK constraint/i.test(why)) return c.json({ error: 'Someone changed this just now. Open it again|इसे अभी किसी ने बदला है। फिर से खोलें' }, 409)
  if (/UNIQUE constraint/i.test(why)) return c.json({ error: 'This is already saved|यह पहले से दर्ज है' }, 409)
  console.error(e)
  return c.json({ error: 'Something went wrong. Nothing was saved|कुछ गड़बड़ हुई। कुछ सेव नहीं हुआ' }, 500)
})
/** `scheduled` makes the nightly copy of the database. */
export default Object.assign(app, { scheduled: (_e: ScheduledController, env: Env, ctx: ExecutionContext) => ctx.waitUntil(nightly(env)) })

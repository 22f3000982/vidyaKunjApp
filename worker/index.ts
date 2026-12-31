import { Hono } from 'hono'
import { ZodError } from 'zod'
import { errorsOf } from '../shared/rules.ts'
import { auth, signedIn } from './auth.ts'
import { type App, Problem } from './env.ts'
import { feeRoutes } from './fees.ts'
import { batchRoutes, homeRoutes, staffRoutes } from './office.ts'
import { fileRoutes, myRoutes, studentRoutes } from './students.ts'

const app = new Hono<App>().basePath('/api')

app.use(async (c, next) => {
  // A change must come from our own page: other sites cannot send this header.
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
    const o = c.req.header('origin')
    if (c.req.header('x-vk') !== '1' || (o && new URL(o).host !== new URL(c.req.url).host)) throw new Problem(403, 'Open the app again|ऐप फिर से खोलें')
  }
  await next()
  c.header('x-content-type-options', 'nosniff'); c.header('referrer-policy', 'no-referrer')
  if (!c.res.headers.has('cache-control')) c.header('cache-control', 'no-store')
})
app.route('/', auth)
for (const [path, r] of [['/students', studentRoutes], ['/files', fileRoutes], ['/my', myRoutes], ['/fees', feeRoutes], ['/batches', batchRoutes], ['/staff', staffRoutes]] as const) { app.use(path, signedIn); app.use(path + '/*', signedIn); app.route(path, r) }
app.use('/home', signedIn); app.use('/log', signedIn); app.route('/', homeRoutes)

app.notFound(c => c.json({ error: 'Not found|नहीं मिला' }, 404))
app.onError((e, c) => {
  if (e instanceof Problem) return c.json({ error: e.message, fields: e.fields }, e.status)
  if (e instanceof ZodError) return c.json({ error: 'Check the marked boxes|निशान वाले खाने जाँचें', fields: errorsOf(e) }, 400)
  if (e instanceof SyntaxError) return c.json({ error: 'The app sent something wrong|ऐप ने कुछ गलत भेजा' }, 400)
  const why = String(e.message) + String((e as { cause?: unknown }).cause ?? '')
  if (/CHECK constraint/i.test(why)) return c.json({ error: 'Someone changed this fee just now. Open it again|यह फीस अभी किसी ने बदली है। फिर से खोलें' }, 409)
  if (/UNIQUE constraint/i.test(why)) return c.json({ error: 'This is already saved|यह पहले से दर्ज है' }, 409)
  console.error(e)
  return c.json({ error: 'Something went wrong. Nothing was saved|कुछ गड़बड़ हुई। कुछ सेव नहीं हुआ' }, 500)
})
export default app

import { Hono, type Context } from 'hono'
import { resolve } from 'node:path'
import { logger } from 'hono/logger'
import { cors } from 'hono/cors'
import { serveStatic } from 'hono/bun'
import { PUBLIC_DIR } from './config'
import { api } from './routes'
import { api as galleryApi } from './gallery/gallery-routes'
import { log } from './logger'
import { startCleanupTimer } from './batch'

startCleanupTimer()

const app = new Hono()

app.use(logger())
app.use('/api/*', cors())

app.route('/api', api)
app.route('/api/gallery', galleryApi)

app.use('/assets/*', serveStatic({ root: PUBLIC_DIR() }))
app.get('*', serveStatic({ path: resolve(PUBLIC_DIR(), 'index.html') }))

app.notFound((c) => c.json({ error: 'Not Found' }, 404))

app.onError((err, c) => {
  log('ERROR', `Unhandled: ${err.message}`)
  return c.json({ error: 'Internal Server Error' }, 500)
})

export { app }

export default app

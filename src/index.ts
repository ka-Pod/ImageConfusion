import { app } from './app'
import { log } from './logger'

const port = parseInt(process.env.PORT || '3000', 10)

Bun.serve({ port, fetch: app.fetch, idleTimeout: 120 })
log('INFO', `Server starting on http://localhost:${port}`)

export { app }

export default app.fetch

import 'dotenv/config'
import app from './api'
import { pool } from './database'
import { schemaSql } from './schema'

const port = Number(process.env.PORT ?? 10000)

async function start() {
  await pool.query(schemaSql)
  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`Secret Santa API listening on port ${port}`)
  })
  const close = () => {
    server.close(() => {
      void pool.end().finally(() => process.exit(0))
    })
  }
  process.on('SIGTERM', close)
  process.on('SIGINT', close)
}

start().catch((error: unknown) => {
  console.error('Secret Santa API could not start.', error)
  process.exitCode = 1
})
<<<<<<< HEAD

=======
>>>>>>> 091faa7b914e6a30230e6117b2370cdff92f8e27

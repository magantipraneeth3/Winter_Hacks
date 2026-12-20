import 'dotenv/config'
import { pool } from './database'
import { schemaSql } from './schema'

async function main() {
  await pool.query(schemaSql)
  console.log('PostgreSQL schema is ready.')
}

main().catch((error: unknown) => {
  console.error('Could not initialize PostgreSQL schema.', error)
  process.exitCode = 1
}).finally(async () => {
  await pool.end()
})
<<<<<<< HEAD

=======
>>>>>>> 091faa7b914e6a30230e6117b2370cdff92f8e27

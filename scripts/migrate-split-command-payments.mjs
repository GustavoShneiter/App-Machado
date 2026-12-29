import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { pool } from '../server/db.mjs'

const args = process.argv.slice(2)
assert(args.length <= 1 && args.every(arg => ['--check', '--apply'].includes(arg)))
const apply = args.includes('--apply')
const files = ['044_split_command_payments.sql', '045_shared_command_item_price.sql']
const client = await pool.connect()
try {
  await client.query('begin')
  const lock = await client.query('select pg_try_advisory_xact_lock(180120) as acquired')
  assert(lock.rows[0].acquired, 'Outra migração está em execução.')
  for (const file of files) {
    const sql = (await readFile('database/' + file, 'utf8')).replace(/\r\n?/g, '\n')
    const checksum = createHash('sha256').update(sql).digest('hex')
    const history = (await client.query('select checksum_sha256 from machado_schema_migrations where file_name=$1', [file])).rows[0]
    if (history) {
      assert.equal(history.checksum_sha256, checksum, 'Migração já instalada com outro conteúdo: ' + file)
      console.log(file, 'já instalada e verificada.')
      continue
    }
    assert(/^BEGIN;[\s\S]*COMMIT;\s*$/i.test(sql))
    await client.query(sql.replace(/^BEGIN;\s*/i, '').replace(/\s*COMMIT;\s*$/i, ''))
    await client.query('insert into machado_schema_migrations(file_name,checksum_sha256) values($1,$2)', [file, checksum])
    console.log(file, 'validada.')
  }
  await client.query(apply ? 'commit' : 'rollback')
  console.log(apply ? 'Migrações confirmadas.' : 'Ensaio concluído e revertido.')
} catch (error) {
  await client.query('rollback')
  throw error
} finally {
  client.release()
  await pool.end()
}

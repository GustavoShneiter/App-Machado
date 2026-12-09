import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {pool} from '../server/db.mjs'

const apply=process.argv.includes('--apply')
assert(process.argv.slice(2).every(arg=>['--check','--apply'].includes(arg)))
const file='039_reopen_command_cash_history.sql'
const sql=await readFile('database/'+file,'utf8')
const body=sql.replace(/^BEGIN;\s*/i,'').replace(/\s*COMMIT;\s*$/i,'')
const checksum=createHash('sha256').update(sql.replace(/\r\n?/g,'\n')).digest('hex')
const client=await pool.connect()
try {
 const history=(await client.query('select checksum_sha256 from machado_schema_migrations where file_name=$1',[file])).rows[0]
 if(history){assert.equal(history.checksum_sha256,checksum);console.log('Reabertura com histórico de caixa já instalada; checksum confirmado.')}
 else {
  await client.query('begin')
  try {
   await client.query(body)
   if(apply){
    await client.query('insert into machado_schema_migrations(file_name,checksum_sha256) values($1,$2)',[file,checksum])
    await client.query('commit')
    console.log('Reabertura com histórico de caixa instalada.')
   }else{
    await client.query('rollback')
    console.log('Ensaio de reabertura com histórico de caixa aprovado e revertido.')
   }
  }catch(error){await client.query('rollback');throw error}
 }
}finally{client.release();await pool.end()}

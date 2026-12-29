import {createHash,randomBytes} from 'node:crypto'
import {readFile} from 'node:fs/promises'

const fail=(message,status=400)=>Object.assign(new Error(message),{status})
const hash=value=>createHash('sha256').update(value).digest('hex')
const day=value=>value instanceof Date?value.toISOString().slice(0,10):String(value).slice(0,10)
export function sheetId(value){
 const match=String(value??'').match(/^(?:https:\/\/docs\.google\.com\/spreadsheets\/d\/)?([a-zA-Z0-9_-]{20,100})(?:\/.*)?$/)
 if(!match)throw fail('Informe o link da planilha Google da sua conta.')
 return match[1]
}
export function subtractBaseline(current,baseline){
 const previous=new Map(baseline.map(row=>[row.date+'|'+row.key,row]))
 const next=new Map(current.map(row=>[row.date+'|'+row.key,row]))
 return [...new Set([...previous.keys(),...next.keys()])].map(key=>{
  const a=next.get(key),b=previous.get(key)
  return {...(a??b),quantity:Number(a?.quantity??0)-Number(b?.quantity??0),amount:Number(a?.amount??0)-Number(b?.amount??0)}
 }).filter(row=>row.quantity!==0||row.amount!==0)
}
// Compare actual receipts with the service-date ledger. No join to command
// items or cash movements: each active tender and package sale contributes once.
export async function sheetReceipts(client,month){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw fail('Mês inválido.')
 const result=await client.query(`with bounds as (
  select $1::date::timestamp at time zone 'America/Sao_Paulo' as lo,
   ($1::date+interval '1 month') at time zone 'America/Sao_Paulo' as hi
 ), receipts as (
  select p.paid_at as received,p.amount_cents from payments p
  join commands c on c.id=p.command_id cross join bounds
  where p.reversed_at is null and c.status in ('awaiting_payment','closed')
   and p.paid_at>=lo and p.paid_at<hi
  union all
  select sold_at,amount_cents from package_sales cross join bounds
  where status<>'cancelled' and sold_at>=lo and sold_at<hi
 )
 select to_char(received at time zone 'America/Sao_Paulo','YYYY-MM-DD') date,
  sum(amount_cents)::bigint amount from receipts group by 1 order by 1`,[month+'-01'])
 return result.rows.map(row=>({date:row.date,amount:Number(row.amount)}))
}
export async function sheetSnapshot(client,year,from,{live=false,closedCash=false}={}){
 const end=(year+1)+'-01-01'
 const items=(await client.query(`select to_char(coalesce(c.occurred_at,a.starts_at,c.created_at) at time zone 'America/Sao_Paulo','YYYY-MM-DD') date,
  case when i.type='product' then 'products' else 'service:'||i.service_id::text end key,
  sum(i.quantity)::int quantity,
  sum(case when r.id is null then i.unit_price_cents::bigint*i.quantity else 0 end)::bigint amount,
  min(i.description) name
  from command_items i join commands c on c.id=i.command_id left join appointments a on a.id=c.appointment_id
  left join package_redemptions r on r.command_item_id=i.id
  where ($5::boolean=false or (r.id is not null and c.status='closed') or exists(select 1 from cash_movements cm join cash_sessions cs on cs.id=cm.session_id where cm.command_id=c.id and cs.closed_at is not null and cm.type='sale')) and c.status=any($3::command_status[]) and (a.id is null or a.status<>all($4::appointment_status[]))
    and (r.id is null or c.status='closed')
    and (coalesce(c.occurred_at,a.starts_at,c.created_at) at time zone 'America/Sao_Paulo')::date >=$1::date
    and (coalesce(c.occurred_at,a.starts_at,c.created_at) at time zone 'America/Sao_Paulo')::date <$2::date
  group by 1,2`,[from,end,live?['open','awaiting_payment','closed']:['awaiting_payment','closed'],live?['cancelled','no_show']:['scheduled','confirmed','arrived','in_service','cancelled','no_show'],closedCash])).rows
 const adjustments=(await client.query(`select to_char(coalesce(c.occurred_at,a.starts_at,c.created_at) at time zone 'America/Sao_Paulo','YYYY-MM-DD') date,
  sum(c.discount_cents)::bigint discount,sum(c.surcharge_cents)::bigint tip
  from commands c left join appointments a on a.id=c.appointment_id where ($5::boolean=false or exists(select 1 from cash_movements cm join cash_sessions cs on cs.id=cm.session_id where cm.command_id=c.id and cs.closed_at is not null and cm.type='sale')) and c.status=any($3::command_status[])
  and (a.id is null or a.status<>all($4::appointment_status[]))
  and (coalesce(c.occurred_at,a.starts_at,c.created_at) at time zone 'America/Sao_Paulo')::date >=$1::date
  and (coalesce(c.occurred_at,a.starts_at,c.created_at) at time zone 'America/Sao_Paulo')::date <$2::date group by 1`,[from,end,live?['open','awaiting_payment','closed']:['awaiting_payment','closed'],live?['cancelled','no_show']:['scheduled','confirmed','arrived','in_service','cancelled','no_show'],closedCash])).rows
 const packages=(await client.query(`select to_char(sold_at at time zone 'America/Sao_Paulo','YYYY-MM-DD') date,
  'package:'||package_id::text key,count(*)::int quantity,sum(amount_cents)::bigint amount,
  min((select name from service_packages where id=package_sales.package_id)) name from package_sales
  where ($3::boolean=false or exists(select 1 from cash_movements cm join cash_sessions cs on cs.id=cm.session_id where cm.package_sale_id=package_sales.id and cs.closed_at is not null)) and status<>'cancelled' and (sold_at at time zone 'America/Sao_Paulo')::date >=$1::date
  and (sold_at at time zone 'America/Sao_Paulo')::date <$2::date group by 1,2`,[from,end,closedCash])).rows
 const payouts=(await client.query(`select to_char(paid_at at time zone 'America/Sao_Paulo','YYYY-MM-DD') date,
  'commission:'||professional_id::text key,0 quantity,sum(commission_cents)::bigint amount from commission_entries
  where ($3::boolean=false or exists(select 1 from cash_movements cm join cash_sessions cs on cs.id=cm.session_id where cm.commission_entry_id=commission_entries.id and cs.closed_at is not null)) and status='paid' and paid_at is not null and reversed_at is null
  and (paid_at at time zone 'America/Sao_Paulo')::date >=$1::date
  and (paid_at at time zone 'America/Sao_Paulo')::date <$2::date group by 1,2`,[from,end,closedCash])).rows
 return [...items,...packages,...payouts,...adjustments.flatMap(row=>[
  {date:row.date,key:'discounts',quantity:0,amount:row.discount},
  {date:row.date,key:'tips',quantity:0,amount:row.tip}
 ])].map(row=>({...row,quantity:Number(row.quantity),amount:Number(row.amount)}))
}
export async function sheetCatalog(client){
 return (await client.query(`select 'service:'||id::text key,name,price_cents price,active,duration_minutes,updated_at changed_at from services
  union all select 'package:'||id::text,name,price_cents,active,null,created_at from service_packages
  union all select 'commission:'||id::text,name,0,active,null,updated_at from professionals order by name`)).rows
}
export async function captureCashPublication(client){
 const connections=(await client.query('select * from spreadsheet_connections where enabled and publish_on_cash_close for update')).rows
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date()),month=today.slice(0,7)
 for(const cfg of connections){
  const fresh=subtractBaseline(await sheetSnapshot(client,cfg.year,cfg.starts_on,{closedCash:true}),cfg.baseline)
  const rows=[...cfg.last_rows.filter(r=>r.date.slice(0,7)<month),...fresh.filter(r=>r.date.slice(0,7)>=month)]
  await client.query('update spreadsheet_connections set last_rows=$1,catalog_state=$2,revision=revision+1 where year=$3',[JSON.stringify(rows),JSON.stringify(await sheetCatalog(client)),cfg.year])
 }
}
function publicConnection(row){
 if(!row)return null
 return {spreadsheet_id:row.spreadsheet_id,url:'https://docs.google.com/spreadsheets/d/'+row.spreadsheet_id+'/edit',
  automatic:Boolean(row.automatic),year:row.year,starts_on:day(row.starts_on),enabled:row.enabled,revision:row.revision,mappings:row.mappings,
  connected_at:row.connected_at,last_sync_at:row.last_sync_at,status:row.last_status}
}
async function connector(base,id,token){
 return (await readFile(new URL('./sheets-connector.gs',import.meta.url),'utf8')).replace('/*MACHADO_CONNECTION*/',JSON.stringify({base,spreadsheetId:id,token}))
}
export async function spreadsheetAdmin(client,route,method,body,user,base){
 await client.query('select require_office()')
 const year=body.year===undefined?Number(new Intl.DateTimeFormat('en',{year:'numeric',timeZone:'America/Sao_Paulo'}).format(new Date())):Number(body.year)
 if(!Number.isInteger(year)||year<2020||year>2100)throw fail('Ano inválido.')
 if(method==='GET'){
  const connections=(await client.query('select c.*,exists(select 1 from spreadsheet_creation_jobs j where j.year=c.year and j.spreadsheet_id=c.spreadsheet_id and j.completed_at is not null) automatic from spreadsheet_connections c order by year desc')).rows
  return {connection:publicConnection(connections.find(c=>c.year===year)??(body.year===undefined?connections[0]:null)),connections:connections.map(publicConnection),catalog:await sheetCatalog(client),owner:user.role==='owner'}
 }
 if(user.role!=='owner')throw fail('Somente o proprietário configura a integração.',403)
 const existing=(await client.query('select * from spreadsheet_connections where year=$1 for update',[year])).rows[0]
 if(route==='connect'){
  if(existing)throw fail('A conexão já existe. Use as configurações para ajustar ou pausar.',409)
  const id=sheetId(body.spreadsheet_url),year=Number(body.year)
  const starts=body.starts_on??new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date())
  if(!Number.isInteger(year)||year<2020||year>2100||typeof starts!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(starts)||starts.slice(0,4)!==String(year)||!Number.isFinite(Date.parse(starts+'T12:00:00Z'))||new Date(starts+'T12:00:00Z').toISOString().slice(0,10)!==starts)throw fail('Confira o ano e a data inicial.')
  const token=randomBytes(48).toString('base64url')
  try{await client.query("insert into spreadsheet_connections(spreadsheet_id,year,starts_on,created_by,token_hash,baseline,sync_mode) values($1,$2,$3,$4,$5,$6,'live')",[id,year,starts,user.id,hash(token),JSON.stringify(await sheetSnapshot(client,year,starts))])}catch(error){if(error.code==='23505'&&error.constraint==='spreadsheet_connections_document_key')throw fail('Esta planilha já está vinculada. Use uma cópia exclusiva para esta unidade e ano.',409);throw error}
  return {script:await connector(base,id,token)}
 }
 if(!existing)throw fail('Configure a planilha primeiro.',404)
 if(body.revision!==existing.revision)throw fail('As configurações mudaram. Reabra a janela para atualizar.',409)
 if(route==='credentials'){
  if((await client.query('select 1 from spreadsheet_creation_jobs where year=$1 and completed_at is not null',[year])).rowCount)throw fail('Use Reconectar Google para restaurar a sincronização automática desta planilha.',409)
  const token=randomBytes(48).toString('base64url')
  await client.query('update spreadsheet_connections set token_hash=$1,revision=revision+1 where year=$2',[hash(token),year])
  return {script:await connector(base,existing.spreadsheet_id,token)}
 }
 if(route==='resume'){
  const cell=body.cell
  if(!cell||!Number.isSafeInteger(cell.sheet_id)||!/^([A-Z]{1,3}[1-9][0-9]{0,4})$/.test(cell.a1)||!(existing.last_status?.manual_cells??[]).some(c=>c.sheet_id===cell.sheet_id&&c.a1===cell.a1))throw fail('Escolha um campo manual da lista atual.')
  await client.query("update spreadsheet_connections set resume_cells=case when resume_cells @> $1::jsonb then resume_cells else resume_cells||$1::jsonb end,revision=revision+1 where year=$2",[JSON.stringify([cell]),year])
  return {saved:true}
 }
 if(route!=='settings'||typeof body.enabled!=='boolean'||!body.mappings||typeof body.mappings!=='object'||Array.isArray(body.mappings))throw fail('Configuração inválida.')
 const keys=new Set((await sheetCatalog(client)).map(row=>row.key))
 if(Object.keys(body.mappings).length>500||Object.entries(body.mappings).some(([key,value])=>!keys.has(key)||typeof value!=='string'||value.length>100||/[\n\r\t]/.test(value)))throw fail('Vínculo de serviço ou plano inválido.')
 await client.query('update spreadsheet_connections set enabled=$1,mappings=$2,revision=revision+1 where year=$3',[body.enabled,body.mappings,year])
 return publicConnection((await client.query('select * from spreadsheet_connections where year=$1',[year])).rows[0])
}
export async function spreadsheetExternal(req,res,{pool,transaction,readBody,send},route){
 const authorization=req.headers.authorization??''
 if(!/^Bearer [A-Za-z0-9_-]{64}$/.test(authorization))throw fail('Credencial inválida.',401)
 const record=(await pool.query('select tenant_id,created_by,year from spreadsheet_connections where token_hash=$1',[hash(authorization.slice(7))])).rows[0]
 if(!record)throw fail('Conexão revogada ou inválida.',401)
 const value=await transaction(record.created_by,async client=>{
  await client.query('select require_office()')
  const cfg=(await client.query('select * from spreadsheet_connections where tenant_id=$1 and year=$2 for update',[record.tenant_id,record.year])).rows[0]
  if(!cfg)throw fail('Conexão indisponível.',401)
  if(route==='feed'&&req.method==='GET'){
   const catalog=cfg.publish_on_cash_close&&cfg.catalog_state?.length?cfg.catalog_state:await sheetCatalog(client)
   // A newly registered service should appear before its first cash close.
   // Keep any published product detail and prices until the next publication.
   if(cfg.publish_on_cash_close&&cfg.enabled&&cfg.catalog_state?.length){
    const known=new Set(catalog.map(item=>item.key))
    for(const item of await sheetCatalog(client))if(item.active&&/^(service|package):/.test(item.key)&&!known.has(item.key))catalog.push(item)
   }
   for(const row of cfg.baseline)if(row.name&&!catalog.some(item=>item.key===row.key)&&/^(service|package):/.test(row.key))catalog.push({key:row.key,name:row.name,price:0})
   const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date())
   const freshAutomatic=!cfg.last_sync_at&&(await client.query('select 1 from spreadsheet_creation_jobs where year=$1 and spreadsheet_id=$2 and completed_at is not null',[cfg.year,cfg.spreadsheet_id])).rowCount>0
   const currentMonth=freshAutomatic?String(cfg.year)+'-01':today.slice(0,7)
   const latest=cfg.publish_on_cash_close?cfg.last_rows:cfg.enabled?subtractBaseline(await sheetSnapshot(client,cfg.year,cfg.starts_on,{live:cfg.sync_mode==='live'}),cfg.baseline):[]
   const rows=cfg.enabled?[...cfg.last_rows.filter(row=>row.date.slice(0,7)<currentMonth),...latest.filter(row=>row.date.slice(0,7)>=currentMonth)]:[]
   if(cfg.enabled)await client.query('update spreadsheet_connections set last_rows=$1,catalog_state=$2 where year=$3',[JSON.stringify(rows),JSON.stringify(catalog),cfg.year])
   const receipts=cfg.enabled&&currentMonth.startsWith(cfg.year+'-')&&currentMonth>=day(cfg.starts_on).slice(0,7)
    ?await sheetReceipts(client,currentMonth):[]
   const fingerprint=hash(JSON.stringify({currentMonth,receipts,catalog:[...catalog].sort((a,b)=>a.key.localeCompare(b.key)),rows:[...rows].sort((a,b)=>(a.date+a.key).localeCompare(b.date+b.key)),mappings:cfg.mappings,resume:cfg.resume_cells,revision:cfg.revision}))
   return {version:2,fingerprint,spreadsheet_id:cfg.spreadsheet_id,enabled:cfg.enabled,year:cfg.year,starts_on:day(cfg.starts_on),current_month:currentMonth,mappings:cfg.mappings,resume_cells:cfg.resume_cells,catalog,rows,receipts,generated_at:new Date().toISOString()}
  }
  if(route==='heartbeat'&&req.method==='POST'){
   await readBody(req,1024)
   if(cfg.enabled&&!cfg.last_status?.error)await client.query('update spreadsheet_connections set last_sync_at=now() where year=$1',[cfg.year])
   return {recorded:true}
  }
  if(route==='ack'&&req.method==='POST'){
   const body=await readBody(req,64000)
   if(body.spreadsheet_id!==cfg.spreadsheet_id)throw fail('Planilha diferente da conexão.',403)
   if(!Array.isArray(body.manual_cells)||body.manual_cells.length>500||body.manual_cells.some(c=>!Number.isInteger(c.sheet_id)||typeof c.a1!=='string'||!/^([A-Z]{1,3}[1-9][0-9]{0,4})$/.test(c.a1)||typeof c.sheet!=='string'||c.sheet.length>100))throw fail('Estado da sincronização inválido.')
   const status={manual_cells:body.manual_cells,bindings:Math.max(0,Math.min(Number(body.bindings)||0,100000)),error:typeof body.error==='string'?body.error.slice(0,500):null,headers:Array.isArray(body.headers)?body.headers.filter(h=>typeof h==='string'&&h.length<=100).slice(0,200):[]}
   await client.query('update spreadsheet_connections set last_sync_at=case when $1::boolean then now() else last_sync_at end,last_status=$2 where year=$3',[!status.error,status,cfg.year])
   if(!status.error&&Array.isArray(body.resumed))for(const cell of body.resumed.slice(0,500))await client.query("update spreadsheet_connections set resume_cells=(select coalesce(jsonb_agg(v),'[]'::jsonb) from jsonb_array_elements(resume_cells) v where v<>$1::jsonb) where year=$2",[JSON.stringify(cell),cfg.year])
   return {recorded:true}
  }
  throw fail('Operação inválida.',405)
 },{repeatableRead:true})
 send(res,200,{data:value})
}

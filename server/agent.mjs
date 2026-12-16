import { createHash } from 'node:crypto'
import { actions,deliveryStates,cleanPhone,fail } from '../shared/agent-config.mjs'
import { settings,effectiveSettings } from './agent-settings.mjs'
import { enqueueReminders,enqueueCampaigns,claimNotification,acknowledge,reconcileDelivery } from './agent-queue.mjs'
import { customerContext } from './agent-customer.mjs'
import { rescheduleOptions,rescheduleAppointment } from './agent-reschedule.mjs'
const uuid=value=>{if(typeof value!=='string'||! /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value))throw fail('Identificador inválido.');return value}
const instant=value=>{if(typeof value!=='string'||!/(?:Z|[+-]\d{2}:\d{2})$/.test(value)||!Number.isFinite(Date.parse(value)))throw fail('Data e horário inválidos.');return new Date(value).toISOString()}
function sequence(p){
 const ids=p.service_ids===undefined?[uuid(p.service_id)]:p.service_ids
 if(!Array.isArray(ids)||!ids.length||ids.length>4||ids[0]!==p.service_id||new Set(ids).size!==ids.length)throw fail('Confira os serviços.')
 return ids.map(uuid)
}
async function draftDetails(client,d){
 const ids=d.service_sequence||[d.service_id]
 const {rows}=await client.query('select s.id,s.name,s.duration_minutes as minutes,p.name as professional from unnest($1::uuid[]) with ordinality list(id,n) join services s using(id) cross join professionals p where p.id=$2 order by list.n',[ids,d.professional_id])
 if(rows.length!==ids.length||rows.some((s,i)=>d.service_minutes&&s.minutes!==d.service_minutes[i]))throw fail('Serviços alterados. Confira o horário.',409)
 const items=rows.map(({id,name,minutes})=>({id,name,minutes}))
 const revision=createHash('sha256').update(JSON.stringify([d.id,d.payload_hash,items,rows[0].professional])).digest('hex')
 return {id:d.id,starts_at:d.starts_at,expires_at:d.expires_at,customer_name:d.customer_name,professional_id:d.professional_id,professional_name:rows[0].professional,items,revision,requires_confirmation:true}
}
export async function agentAction(client,action,p,integration) {
 const cfg=effectiveSettings(await settings(client,true))
 if(action==='capabilities')return {contract_version:2,service_sequence:true,draft_details:true,contract_revision:'2.2',notification_content:'claim_snapshot',timezone:'America/Sao_Paulo',draft_ttl_seconds:900,actions:integration.permissions,delivery_states:deliveryStates}
 if(action==='settings')return cfg
 if(action==='heartbeat') {
  if(p.component!=='bridge'||!['open','connecting','close','unknown'].includes(p.connection_state)||!['active','paused','disabled'].includes(p.assistant_state)||!['active','paused','disabled'].includes(p.notifications_state))throw fail('Estado inválido.')
  const count=x=>Number.isSafeInteger(x)&&x>=0?Math.min(1000000,x):0
  const monitor=p.monitor?{mode:['replay','hold'].includes(p.monitor.mode)?p.monitor.mode:'unknown',queued:count(p.monitor.queued),age:count(p.monitor.age),waiting:count(p.monitor.waiting),oldest:count(p.monitor.oldest),errors:count(p.monitor.errors),unresolved:count(p.monitor.unresolved),slow:count(p.monitor.slow)}:null
  const state={monitor,component:'bridge',instance_name:String(p.instance_name||'').slice(0,100),connection_state:p.connection_state,assistant_state:p.assistant_state,notifications_state:p.notifications_state,last_success_at:p.last_success_at?instant(p.last_success_at):null,last_error_code:String(p.last_error_code||'').replace(/[^a-z0-9_-]/ig,'').slice(0,80)||null}
  const row=(await client.query('insert into agent_runtime_status(integration_id,state) values($1,$2) on conflict(integration_id) do update set state=$2,received_at=now() returning received_at',[integration.id,state])).rows[0];return {recorded:true,...row}
 }
 if(action==='opt_out') {
  const phone=cleanPhone(p.phone)
  await client.query('insert into agent_contacts(phone,opted_out) values($1,true) on conflict(tenant_id,phone) do update set opted_out=true,updated_at=now()',[phone])
  await client.query("update agent_outbox set status='suppressed',last_error_code='opt_out' where status='pending' and kind in('birthday','reactivation','broadcast','post_visit') and customer_id in(select id from customers where phone=$1)",[phone]);return {opted_out:true}
 }
 if(action==='enqueue_campaigns')return enqueueCampaigns(client,cfg)
 if(action==='enqueue_reminders')return enqueueReminders(client,cfg)
 if(action==='claim_notification')return claimNotification(client,cfg,integration)
 if(action==='ack_notification'){uuid(p.id);uuid(p.claim_token);return acknowledge(client,p,integration)}
 if(action==='delivery_update') {
  if(!['delivered','read','failed'].includes(p.status)||!p.event_id||String(p.event_id).length>255||!p.provider_message_id||String(p.provider_message_id).length>255)throw fail('Evento inválido.')
  await client.query('insert into agent_delivery_events(integration_id,event_id,provider_message_id,status,occurred_at) values($1,$2,$3,$4,$5) on conflict do nothing',[integration.id,p.event_id,p.provider_message_id,p.status,instant(p.occurred_at)])
  await reconcileDelivery(client,integration,p.provider_message_id);return {acknowledged:true}
 }
 if(!cfg.assistant_enabled)throw fail('Atendimento automático pausado.',503)
 if(action==='customer_context')return customerContext(client,p)
 if(action==='catalog') {
  const value=(await client.query('select public_catalog() value')).rows[0].value
  return {services:value.services.map(s=>({id:s.id,name:s.name,price:s.price_cents,duration_minutes:s.duration_minutes})),professionals:value.professionals.map(p=>({id:p.id,name:p.name})),business:{...value.business,hours:(await client.query('select weekday,opens_at,closes_at from business_hours order by weekday,opens_at')).rows,timezone:'America/Sao_Paulo'}}
 }
 if(action==='availability') {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(p.day||'')||!Number.isFinite(Date.parse(p.day))||new Date(p.day).toISOString().slice(0,10)!==p.day)throw fail('Dia inválido.')
  const preferredTime=p.preferred_time??null,period=p.period??null
  const timeRelation=p.time_relation??null
  if(preferredTime!==null&&(typeof preferredTime!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(preferredTime)))throw fail('Horário de preferência inválido.')
  if(period!==null&&!['morning','afternoon','evening'].includes(period))throw fail('Período inválido.')
  if(timeRelation!==null&&!['after','before','exact','any'].includes(timeRelation))throw fail('Relação de horário inválida.')
  // Rank actual available slots, never manufacture a time by rounding the request.
  // Day remains first so later dates cannot outrank a vacancy on the requested day.
  const rows=(await client.query(`
   select to_char(d.booking_day,'YYYY-MM-DD') as day,s.slot_time::text,s.professional_id,
    pr.name as professional_name,((d.booking_day::date+s.slot_time) at time zone 'America/Sao_Paulo') as starts_at
   from generate_series($1::date,$1::date+(case when cardinality($7::uuid[])>1 then 0 else 13 end),interval '1 day') d(booking_day)
   cross join lateral public_available_slots($2::uuid,d.booking_day::date,$3::uuid) s
   join professionals pr on pr.id=s.professional_id
   where (cardinality($7::uuid[])=1 or agent_sequence_available($7,d.booking_day::date,s.slot_time,s.professional_id)) and ($5::text is null or ($5='morning' and s.slot_time<time '12:00')
    or ($5='afternoon' and s.slot_time>=time '12:00' and s.slot_time<time '18:00')
    or ($5='evening' and s.slot_time>=time '18:00'))
    and ($6::text is null or ($6='after' and s.slot_time>$4::time)
    or ($6='before' and s.slot_time<$4::time) or $6 in('exact','any'))
   order by d.booking_day,abs(extract(epoch from (s.slot_time-$4::time))),s.slot_time,pr.id
   limit 6`,[p.day,uuid(p.service_id),p.professional_id?uuid(p.professional_id):null,preferredTime,period,timeRelation,sequence(p)])).rows
  return {requested_day:p.day,search_days:sequence(p).length>1?1:14,slots:rows,preferred_time:preferredTime,period}
 }
 if(action==='pending_booking')return (await client.query('select id,customer_name,service_id,professional_id,starts_at,appointment_id,expires_at from agent_booking_drafts where phone=$1 and expires_at>now() order by created_at desc limit 1',[cleanPhone(p.phone)])).rows[0]??null
 if(['reschedule_options','reschedule_appointment'].includes(action)){
  const group=await client.query('select 1 from agent_booking_drafts where phone=$1 and cardinality(booked_ids)>1 and $2=any(booked_ids) limit 1',[cleanPhone(p.phone),uuid(p.appointment_id)])
  if(group.rowCount)throw fail('A equipe precisa remarcar o conjunto de serviços.',409)
 }
 if(action==='reschedule_options')return rescheduleOptions(client,p)
 if(action==='reschedule_appointment')return rescheduleAppointment(client,p)
 if(action==='prepare_booking') {
  const phone=cleanPhone(p.phone),name=String(p.customer_name||'').trim(),service=uuid(p.service_id),pro=uuid(p.professional_id),start=instant(p.starts_at),message=String(p.message_id||'')
  if(name.length<3||name.length>100||!message||message.length>255)throw fail('Confira nome e mensagem de origem.')
  const ids=sequence(p)
  const hash=createHash('sha256').update(JSON.stringify([phone,name,ids,pro,start])).digest('hex')
  await client.query('select pg_advisory_xact_lock(hashtextextended(current_business_id()::text||$1,42))',[message])
  const old=(await client.query('select * from agent_booking_drafts where source_message_id=$1',[message])).rows[0]
  if(old){if(old.payload_hash!==hash)throw fail('Mensagem já usada para outra escolha.',409);return draftDetails(client,old)}
  const checked=(await client.query(`select agent_sequence_available($1,local_t::date,local_t::time,$3) ok,
   array(select duration_minutes from unnest($1::uuid[]) with ordinality x(id,n) join services using(id) order by n) minutes
   from (select $2::timestamptz at time zone 'America/Sao_Paulo' local_t) q`,[ids,start,pro])).rows[0]
  if(!checked.ok)throw fail('Horário indisponível.',409)
  const row=(await client.query('insert into agent_booking_drafts(phone,customer_name,service_id,professional_id,starts_at,source_message_id,payload_hash,service_sequence,service_minutes) values($1,$2,$3,$4,$5,$6,$7,$8,$9) returning *',[phone,name,service,pro,start,message,hash,ids,checked.minutes])).rows[0]
  return draftDetails(client,row)
 }
 if(action==='confirm_booking') {
  const phone=cleanPhone(p.phone)
  const shortConsent=Boolean(p.revision)&&/^pode[.!]*$/iu.test(String(p.message_text||'').trim())
  if(!shortConsent&&!/^(?:pode sim|sim(?:[,! ]+(?:por favor|pode ser|pode confirmar|pode marcar|pode agendar))?|pode ser|claro|confirmo|confirmar|confirmado|pode marcar|pode agendar|pode confirmar|isso|fechado|t[aá] bom|tudo bem)[.!\s]*$/i.test(String(p.message_text||'').trim())||typeof p.message_id!=='string'||!p.message_id.trim()||p.message_id.length>255)throw fail('Peça confirmação explícita em uma nova mensagem.')
  const draft=(await client.query('select * from agent_booking_drafts where id=$1 and phone=$2 for update',[uuid(p.draft_id),phone])).rows[0]
  if(!draft)throw fail('Reserva temporária não encontrada.',404)
  if(draft.appointment_id){
   const ids=draft.booked_ids||[draft.appointment_id]
   const queued=await client.query("select count(distinct appointment_id)::int n from agent_outbox where kind='confirmation' and appointment_id=any($1::uuid[])",[ids])
   return {appointment_id:draft.appointment_id,appointment_ids:ids,booked:true,confirmation_queued:queued.rows[0].n===ids.length}
  }
  if(new Date(draft.expires_at)<=new Date()||draft.source_message_id===p.message_id)throw fail('Reserva expirada ou confirmação na mesma mensagem.',409)
  // externalAgent wraps the entire operation in one tenant transaction.
  const ids=draft.service_sequence||[draft.service_id], booked=[]
  let start=new Date(draft.starts_at)
  await client.query('select id from services where id=any($1::uuid[]) order by id for share',[ids])
  if(p.revision!=null&&p.revision!==(await draftDetails(client,draft)).revision)throw fail('A proposta mudou. Consulte novamente.',409)
  const latest=(await client.query('select id from agent_booking_drafts where phone=$1 order by created_at desc,id desc limit 1',[phone])).rows[0]
  if(latest?.id!==draft.id)throw fail('Há uma proposta mais recente.',409)
  try {
   for(const [i,service] of ids.entries()){
    const id=(await client.query('select create_public_appointment($1,$2,$3,$4,$5) id',[draft.customer_name,phone,service,draft.professional_id,start])).rows[0].id
    const row=(await client.query("update appointments set source='whatsapp_agent' where id=$1 and service_id=$2 and professional_id=$3 and starts_at=$4 returning ends_at",[id,service,draft.professional_id,start])).rows[0]
    if(!row||draft.service_minutes&&new Date(row.ends_at)-start!==draft.service_minutes[i]*60000)throw fail('Duração mudou. Confira a agenda.',409)
    booked.push(id);start=new Date(row.ends_at)
   }
  }catch(e){if(e.code==='23P01'||e.message==='slot_not_available')throw fail('Horário indisponível.',409);throw e}
  await client.query('update agent_booking_drafts set appointment_id=$1,booked_ids=$2 where id=$3',[booked[0],booked,draft.id])
  const queued=await client.query("select count(distinct appointment_id)::int n from agent_outbox where kind='confirmation' and appointment_id=any($1::uuid[])",[booked])
  return {appointment_id:booked[0],appointment_ids:booked,booked:true,confirmation_queued:queued.rows[0].n===booked.length}

 }
 throw fail('Ação inválida.',403)
}
export async function externalAgent(req,res,{readBody,send,pool,transaction}) {
 if(req.method!=='POST')throw fail('Método inválido.',405)
 if(process.env.AGENT_ENABLED!=='true')throw fail('Integração desligada.',503)
 const token=/^Bearer ([A-Za-z0-9_-]{40,128})$/.exec(req.headers.authorization||'')?.[1]
 if(!token)throw fail('Acesso negado.',401)
 const integration=(await pool.query('select i.id,i.tenant_id,i.permissions,i.rate_limit_per_minute,b.slug from agent_integrations i join business_units b on b.id=i.tenant_id where i.token_hash=$1 and i.active and b.active',[createHash('sha256').update(token).digest('hex')])).rows[0]
 if(!integration)throw fail('Acesso negado.',401)
 const {action,payload={}}=await readBody(req,24000)
 if(!actions.includes(action)||!integration.permissions.includes(action))throw fail('Ação não permitida.',403)
 if(!payload||typeof payload!=='object'||Array.isArray(payload)||['tenant_id','tenant','unit','slug'].some(k=>Object.hasOwn(payload,k)))throw fail('Dados inválidos.')
 // Delivery receipts can arrive in bursts after a campaign or a reconnect.
 // Keep them bounded without using the capacity reserved for customer chats.
 const receipt=action==='delivery_update'
 const key=(receipt?'agent:delivery:':'agent:')+integration.id,bucket=new Date(Math.floor(Date.now()/60000)*60000)
 const count=(await pool.query('insert into request_limits(key,bucket,requests) values($1,$2,1) on conflict(key) do update set requests=case when request_limits.bucket=excluded.bucket then request_limits.requests+1 else 1 end,bucket=excluded.bucket returning requests',[key,bucket])).rows[0].requests
 const limit=receipt?Math.max(120,integration.rate_limit_per_minute*4):integration.rate_limit_per_minute
 if(count>limit)throw fail('Limite da integração atingido.',429)
 const data=await transaction(null,async client=>{
  if(!(await client.query('select id from agent_integrations where id=$1 and active for share',[integration.id])).rows.length)throw fail('Credencial revogada.',401)
  const result=await agentAction(client,action,payload,integration)
  if(!['settings','capabilities','heartbeat','claim_notification','catalog','availability','pending_booking','reschedule_options'].includes(action))await client.query("insert into audit_logs(integration_id,operation,entity_type,result) values($1,$2,'agent','success')",[integration.id,'agent:'+action])
  return result
 },{businessSlug:integration.slug})
 send(res,200,{data})
}

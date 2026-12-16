import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { defaultConfig } from '../shared/agent-config.mjs'
import { fixture } from './operations-fixture.mjs'
await mkdir('.private/screenshots',{recursive:true})
const browser=await chromium.launch({headless:true,channel:'chrome'})
try {
 for(const width of [390,768,1440]) {
  const page=await browser.newPage({viewport:{width,height:900},locale:'pt-BR'}),errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  let config={...defaultConfig(),revision:1}
  await page.route('**/api/**',async route=>{
   const req=route.request(),url=new URL(req.url()),body=req.postData()?req.postDataJSON():{};let data
   if(url.pathname.includes('get-session'))return route.fulfill({json:{user:{id:'qa',email:'qa@example.invalid'}}})
   if(url.pathname.endsWith('/rpc'))data=body.name==='can_access_admin'?true:fixture
   else if(url.pathname.endsWith('/catalog'))data={services:[],professionals:[],links:[],business:{name:'Machado'}}
   else if(url.pathname.endsWith('/agent/settings')){if(req.method()==='POST'){const {expected_revision,...input}=body;config={...input,revision:expected_revision+1}}data=config}
   else if(url.pathname.endsWith('/agent/status'))data={global_enabled:false,owner:true,runtime:{received_at:new Date().toISOString(),stale:false,state:{connection_state:'open',monitor:{mode:'hold',queued:2,age:68,slow:1,waiting:3,oldest:19,errors:2,unresolved:1}}},receipts:{uncertain:13,recent:1},integrations:[]}
   else if(url.pathname.endsWith('/agent/activity'))data={items:[]}
   else data={}
   return route.fulfill({json:{data,error:null}})
  })
  await page.goto('http://127.0.0.1:5195/admin/agente')
  await page.getByRole('heading',{name:'Integração pausada',exact:true}).waitFor()
  await page.getByText('Fila pausada.',{exact:false}).waitFor()
  await page.getByRole('button',{name:/Conferir 13/}).click()
  assert.equal(await page.locator('.agent-content select').last().inputValue({timeout:3000}),'uncertain')
  if(width===1440){
   assert.equal(await page.locator('aside.sidebar').getByRole('link',{name:'Pacotes'}).count(),1)
   assert.equal(await page.locator('aside.sidebar').getByRole('link',{name:'Agente WhatsApp'}).count(),0)
   const menuPosition=await page.locator('aside.sidebar .brand').evaluate(brand=>{
    const logo=brand.querySelector('img').getBoundingClientRect(),toggle=brand.querySelector('.sidebar-collapse-toggle').getBoundingClientRect()
    return {rightOfLogo:toggle.left>=logo.right,compact:toggle.width<=36&&toggle.height<=36}
   })
   assert.deepEqual(menuPosition,{rightOfLogo:true,compact:true})
   await page.getByRole('button',{name:'Recolher menu lateral'}).click()
   assert.equal(await page.locator('.admin-app.sidebar-collapsed').count(),1)
   assert.equal(await page.evaluate(()=>globalThis.localStorage.getItem('machado:sidebar-collapsed')),'true')
   await page.getByRole('button',{name:'Expandir menu lateral'}).click()
   assert.equal(await page.locator('.admin-app.sidebar-collapsed').count(),0)
  }
  const choose=async name=>width<=700? page.getByLabel('Configurações',{exact:true}).selectOption({label:name}):page.getByRole('button',{name,exact:true}).click()
  for(const name of ['Visão geral','Atendimento','Confirmações','Lembretes','Aniversário e retorno','Textos','Atividade','Pós-atendimento']) {
   await choose(name)
   assert.equal(await page.evaluate(()=>globalThis.document.documentElement.scrollWidth>globalThis.innerWidth+1),false,`${width} ${name}: overflow`)
  }
  await choose('Confirmações')
  await page.getByRole('switch',{name:'Confirmar novos agendamentos'}).check()
  await page.getByRole('switch',{name:'Avisar o profissional quando receber agendamento'}).check()
  await page.getByLabel('Enviar após quantos minutos? (0 = imediatamente)').fill('10')
  await page.getByRole('button',{name:'Salvar configurações',exact:true}).click()
  await page.getByText('Configurações salvas. Envios em andamento podem concluir com a configuração anterior.').waitFor()
  assert.equal(config.confirmation_delay_minutes,10)
  assert.equal(config.professional_notifications_enabled,true)
  await choose('Aniversário e retorno')
  await page.getByLabel('Dias desde o último atendimento',{exact:true}).fill('20')
  await page.getByRole('button',{name:'Salvar configurações',exact:true}).click()
  await page.getByText('Configurações salvas. Envios em andamento podem concluir com a configuração anterior.').waitFor()
  assert.equal(config.reactivation_days,20)
  await choose('Pós-atendimento')
  await page.getByRole('switch',{name:'Enviar após atendimento concluído'}).check()
  await page.getByLabel('Dias depois da visita').fill('2')
  await page.getByLabel('Quem recebe').selectOption('first')
  await page.getByLabel('Link de avaliação no Google (opcional)').fill('https://example.org/avaliar')
  await page.getByRole('button',{name:'Salvar configurações',exact:true}).click()
  await page.getByText('Configurações salvas. Envios em andamento podem concluir com a configuração anterior.').waitFor()
  assert.equal(config.post_visit_days_after,2)
  assert.equal(config.post_visit_audience,'first')
  assert.equal(config.post_visit_google_url,'https://example.org/avaliar')
  await page.screenshot({path:'.private/screenshots/agent-return-'+width+'.png',fullPage:true})
  await choose('Textos')
  await page.getByRole('combobox',{name:'Mensagem'}).selectOption('post_visit')
  assert.equal((await page.locator('.agent-preview').innerText()).includes('responda SAIR'),false)
  await page.getByRole('combobox',{name:'Mensagem'}).selectOption('confirmation')
  await page.getByLabel('Texto (').count().catch(()=>0)
  await page.locator('.agent-content textarea').fill('Olá, {cliente}! Seu horário é {hora}.')
  assert.match(await page.locator('.agent-preview').innerText(),/João.*15:00/)
  await page.screenshot({path:`.private/screenshots/agent-${width}.png`,fullPage:true})
  await choose('Visão geral')
  await page.screenshot({path:'.private/screenshots/agent-overview-'+width+'.png',fullPage:true})
  assert.deepEqual(errors,[])
  await page.close()
 }
 console.log('PASS: 390/768/1440px, queue warning, uncertain filter, nine sections, post-visit controls, save delay and template preview; no runtime errors or horizontal overflow.')
}finally{await browser.close()}

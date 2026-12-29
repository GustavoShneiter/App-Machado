import { build } from 'esbuild'
import { createRequire } from 'node:module'

const result = await build({
  stdin: { contents: `
import assert from 'node:assert/strict'
import {emptyOperations,cashBalance,cashLedger,receivedInSession,receivedOnDay,summarize,commandTotal,commandServiceValue,projectedCommandTotal} from './src/operations'
import {buildManagementReport,allocateCents,validReportRange} from './src/reports/metrics'
import {fixture} from './scripts/operations-fixture.mjs'
const people=[{id:'p1',nome:'Araújo'},{id:'p2',nome:'Machado'}]
const sum=values=>[...values.values()].reduce((total,value)=>total+value,0)
assert.equal(sum(allocateCents(1,[{id:'p1',weight:1},{id:'p2',weight:1},{id:'p3',weight:1}])),1)
assert.deepEqual([...allocateCents(1,[{id:'p3',weight:1},{id:'p1',weight:1},{id:'p2',weight:1}])],[['p1',1],['p2',0],['p3',0]])
assert.equal(sum(allocateCents(4999,[{id:'p1',weight:2000},{id:'p2',weight:3000}])),4999)
assert.equal(sum(allocateCents(-7,[{id:'p1',weight:1},{id:'p2',weight:1}])), -7)
assert.deepEqual([...allocateCents(25,[])],[['__counter__',25]])
assert.equal(validReportRange('2028-02-29','2028-03-01'),true)
assert.equal(validReportRange('2027-02-29','2027-03-01'),false)
assert.equal(validReportRange('2026-10-01','2026-09-01'),false)
assert.equal(validReportRange('2025-01-01','2026-12-31'),false)
const report=buildManagementReport(fixture,people,'2026-09-18','2026-09-18')
assert.equal(report.gross,8000);assert.equal(report.received,4000);assert.equal(report.earned,1600)
assert.equal(report.pending,1600);assert.equal(report.expenses,1000);assert.equal(report.result,5400)
assert.equal(report.services,2);assert.equal(report.customers,2);assert.equal(report.completed,2)
assert.equal(report.parts.reduce((s,row)=>s+row.amount,0),report.gross)
assert.equal(report.timeline.reduce((s,row)=>s+row.amount,0),report.gross)
const selected=buildManagementReport(fixture,people,'2026-09-18','2026-09-18','p1')
assert.equal(selected.people.length,1);assert.equal(selected.people[0].id,'p1');assert.equal(selected.gross,4000)
assert.equal(selected.expenses,0);assert.equal(selected.result,2400,'Overhead has no arbitrary professional attribution')
assert.ok(selected.appointments.every(a=>a.professional_id==='p1'))
const history=structuredClone(fixture)
history.packageSales[0].sold_at='2026-09-18T12:00:00Z'
history.commands.push({id:'redeemed',appointment_id:null,customer_id:'c1',status:'closed',discount_cents:0,surcharge_cents:0,created_at:'2026-09-18T12:00:00Z',closed_at:'2026-09-18T12:00:00Z'})
history.items.push({...history.items[0],id:'redemption-item',command_id:'redeemed',commission_cents:0,unit_price_cents:3500})
history.packageRedemptions.push({id:'redemption',sale_id:'sale1',service_id:'s1',command_item_id:'redemption-item',package_name:'Plano 2 cabelos',redeemed_at:'2026-09-18T12:00:00Z'})
assert.equal(commandServiceValue(history,history.commands.at(-1)),3500,'Show the per-session value in the command')
assert.equal(commandTotal(history,history.commands.at(-1)),0,'Do not charge a package-covered service twice')
assert.equal(projectedCommandTotal(history,history.commands.at(-1)),0,'Closed package command has nothing else to receive')
const upcomingPackage=structuredClone(fixture);upcomingPackage.commands[1].status='open';upcomingPackage.packageSales[0].customer_id='c2';upcomingPackage.packageSales[0].amount_cents=6800;upcomingPackage.packageSales[0].balances[0].remaining=1;upcomingPackage.items[1].unit_price_cents=3400
assert.equal(commandServiceValue(upcomingPackage,upcomingPackage.commands[1]),3400,'Upcoming booking displays the R$34 session value')
assert.equal(projectedCommandTotal(upcomingPackage,upcomingPackage.commands[1]),0,'Upcoming booking with a valid package balance has nothing extra to receive')
const withPackage=buildManagementReport(history,people,'2026-09-18','2026-09-18')
assert.equal(withPackage.gross,15000,'Package counted only at sale, not again at redemption')
assert.equal(withPackage.received,11000)
assert.deepEqual(withPackage.methods,[{method:'pix',amount:11000}])
assert.equal(summarize(history,'2026-09-18','2026-09-18').gross,withPackage.gross)
const combined=structuredClone(history)
combined.items.push({...combined.items[0],id:'prod',command_id:'redeemed',product_id:'pomade',type:'product',service_id:null,unit_price_cents:1999,quantity:2,professional_id:'p2'})
combined.commands.at(-1).discount_cents=198
combined.payments.push({...fixture.payments[0],id:'cash',command_id:'redeemed',method:'cash',amount_cents:2000},{...fixture.payments[0],id:'debit',command_id:'redeemed',method:'debit',amount_cents:1800})
const combo=buildManagementReport(combined,people,'2026-09-18','2026-09-18')
assert.equal(combo.received,14800)
assert.equal(combo.gross,18800)
assert.equal(combo.services,3)
assert.deepEqual(combo.methods,[{method:'pix',amount:11000},{method:'cash',amount:2000},{method:'debit',amount:1800}])
for(const who of ['','p1','p2']){
  const params=['2026-09-18','2026-09-18',who]
  const summary=summarize(combined,...params), report=buildManagementReport(combined,people,...params)
  assert.equal(summary.gross,report.gross)
  assert.equal(summary.received,report.received)
}
assert.equal(buildManagementReport(history,people,'2026-09-18','2026-09-18','p1').gross,4000,'Package has no invented barber ownership')
history.packageSales[0].status='cancelled';assert.equal(buildManagementReport(history,people,'2026-09-18','2026-09-18').gross,8000)
const reversed=structuredClone(fixture);reversed.payments[0].reversed_at='2026-09-18T20:00:00Z';reversed.commissions[0].status='voided'
const voided=buildManagementReport(reversed,people,'2026-09-18','2026-09-18');assert.equal(voided.received,0);assert.equal(voided.earned,0);assert.equal(voided.pending,0)
const receivedLater=structuredClone(fixture);receivedLater.payments[0].paid_at='2026-09-19T15:00:00Z'
const paymentDay=buildManagementReport(receivedLater,people,'2026-09-19','2026-09-19','p1');assert.equal(paymentDay.gross,0);assert.equal(paymentDay.received,4000)
const legacy=structuredClone(fixture);legacy.appointments[0].status='cancelled'
const legacyReport=buildManagementReport(legacy,people,'2026-09-18','2026-09-18','p1');assert.equal(legacyReport.received,4000);assert.equal(legacyReport.gross,4000);assert.equal(legacyReport.earned,1600);assert.equal(legacyReport.completed,0,'Agenda cancellation cannot erase a valid financial posting')
for(const status of ['voided','refunded']){const cancelled=structuredClone(fixture);cancelled.commands[0].status=status;const cancelledReport=buildManagementReport(cancelled,people,'2026-09-18','2026-09-18','p1');assert.equal(cancelledReport.gross,0);assert.equal(cancelledReport.received,0);assert.equal(cancelledReport.earned,0)}
const partials=structuredClone(fixture);partials.payments[0].amount_cents=1000;partials.payments.push({...partials.payments[0],id:'partial-next-day',amount_cents:3000,paid_at:'2026-09-19T15:00:00Z'})
assert.equal(buildManagementReport(partials,people,'2026-09-18','2026-09-18','p1').received,1000);assert.equal(buildManagementReport(partials,people,'2026-09-19','2026-09-19','p1').received,3000)
const mixed=structuredClone(fixture);mixed.items.push({...mixed.items[0],id:'mixed-p2',professional_id:'p2',commission_cents:500,unit_price_cents:2000});mixed.commands[0].discount_cents=1;mixed.payments[0].amount_cents=5999
const mixedAll=buildManagementReport(mixed,people,'2026-09-18','2026-09-18')
const a=buildManagementReport(mixed,people,'2026-09-18','2026-09-18','p1'),b=buildManagementReport(mixed,people,'2026-09-18','2026-09-18','p2')
assert.equal(a.gross+b.gross,mixedAll.gross);assert.equal(a.received+b.received,mixedAll.received)
assert.equal(mixedAll.parts.reduce((s,row)=>s+row.amount,0),mixedAll.gross)
const split=structuredClone(mixed)
split.payments=[{...mixed.payments[0],method:'cash',amount_cents:1},{...mixed.payments[0],id:'remainder',method:'credit',amount_cents:5998}]
split.movements.push({...fixture.movements[0],id:'undo',type:'expense',amount_cents:-4000},
  {...fixture.movements[0],id:'first',payment_method:'cash',amount_cents:1},
  {...fixture.movements[0],id:'second',payment_method:'credit',amount_cents:5998})
assert.equal(receivedInSession(split,split.sessions[0]),5999)
assert.equal(receivedInSession(split,split.sessions[0],'pix'),0)
assert.equal(receivedInSession(split,split.sessions[0],'cards'),5998)
assert.equal(receivedOnDay(split,'2026-09-18','cash'),1)
for(const who of ['','p1','p2']){
  const params=['2026-09-18','2026-09-18',who]
  const {methods,...actual}=buildManagementReport(split,people,...params)
  const {methods:single,...expected}=buildManagementReport(mixed,people,...params)
  assert.deepEqual(actual,expected)
  assert.deepEqual(methods,who?[]:[{method:'credit',amount:5998},{method:'cash',amount:1}])
  assert.deepEqual(single,who?[]:[{method:'pix',amount:5999}])
  assert.equal(summarize(split,...params).received,summarize(mixed,...params).received)
}
assert.equal(cashBalance(split,split.sessions[0]),9001)
assert.equal(cashLedger(split,{sessionId:'cash1'}).balance,4999)
assert.equal(cashLedger(split,{sessionId:'cash1',method:'pix'}).balance,0)
const undone=structuredClone(split)
undone.payments.forEach(row=>row.reversed_at='2026-09-18T17:00:00Z')
undone.movements.push(...undone.movements.slice(-2).map(m=>({...m,id:'undo-'+m.id,type:'expense',amount_cents:-m.amount_cents})))
assert.equal(cashBalance(undone,undone.sessions[0]),9000)
assert.equal(receivedInSession(undone,undone.sessions[0]),0)
const afterUndo=buildManagementReport(undone,people,'2026-09-18','2026-09-18')
assert.equal(afterUndo.received,0)
assert.equal(afterUndo.expenses,1000)
assert.deepEqual(afterUndo.methods,[])
const lateNight=structuredClone(fixture);lateNight.commands[0].appointment_id=null;lateNight.commands[0].closed_at='2026-09-19T01:00:00Z'
assert.equal(buildManagementReport(lateNight,people,'2026-09-18','2026-09-18','p1').gross,4000,'Date is the barbershop timezone, not UTC day')
const empty=buildManagementReport(emptyOperations,people,'2026-09-18','2026-09-18');assert.equal(empty.gross,0);assert.equal(empty.people.length,2);assert.equal(empty.parts.length,0);assert.equal(empty.timeline[0].amount,0)
console.log('PASS relatórios: parcelas fecham no centavo; filtros, pagamentos/estornos, despesas gerais, comissão por situação, pacotes sem duplicação e fuso da barbearia.')
`, resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, platform: 'node', format: 'cjs', packages: 'external', write: false, define: { 'import.meta.env': '{}' },
})
new Function('require', result.outputFiles[0].text)(createRequire(import.meta.url))

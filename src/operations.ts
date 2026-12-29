export type Appointment = { id: string; customer_id: string; professional_id: string; service_id: string; starts_at: string; ends_at: string; expected_price_cents: number; status: string; source: string; is_fit_in?: boolean; is_additional_service?: boolean; customer_name: string; customer_phone: string; professional_name: string; service_name: string }
export type ScheduleBlock = { id: string; professional_id: string; starts_at: string; ends_at: string; reason: string; created_at: string; rule_id?: string }
export type RecurringBlock = { id: string; professional_id: string; starts_on: string; until_on: string | null; weekdays: number[]; start_time: string; end_time: string; reason: string }
export type Customer = { id: string; name: string; phone: string; email?: string | null; birth_date?: string | null; notes: string | null }
export type Command = { id: string; appointment_id: string | null; customer_id: string; professional_id?: string | null; group_id?: string; attendee_name?: string | null; occurred_at?: string; status: string; discount_cents: number; surcharge_cents: number; created_at: string; closed_at: string | null }
export type Item = { id: string; command_id: string; type?: 'service' | 'product'; service_id?: string | null; product_id?: string | null; professional_id: string | null; description: string; unit_price_cents: number; quantity: number; commission_cents: number; commission_value?: number }
export type Payment = { id: string; command_id: string; method: string; amount_cents: number; paid_at: string; reversed_at: string | null }
export type Commission = { id: string; command_item_id: string; professional_id: string; gross_cents: number; commission_cents: number; status: string; paid_at: string | null; created_at: string }
export type CashSession = { id: string; opened_at: string; opening_balance_cents: number; closed_at: string | null; declared_balance_cents: number | null; notes: string | null }
export type Movement = { id: string; session_id: string; type: string; amount_cents: number; payment_method: string; notes: string; created_at: string; command_id: string | null; commission_entry_id: string | null; package_sale_id?: string | null }
export type Product = { id: string; name: string; category: string; quantity: number; minimum_quantity: number; sale_price_cents: number; cost_cents: number; active: boolean; photo_url?: string | null; commission_percent?: number | null; commissions?: Record<string, number>; commission_mode?: 'professional' | 'uniform' | 'custom' }
export type ServicePackageItem = { service_id: string; service_name: string; quantity: number }
export type ServicePackage = { id: string; name: string; description: string | null; price_cents: number; active: boolean; created_at: string; items: ServicePackageItem[] }
export type PackageBalance = { service_id: string; service_name: string; total: number; remaining: number }
export type PackageSale = { id: string; package_id: string; customer_id: string; package_name: string; customer_name: string; amount_cents: number; method: string; status: string; sold_at: string; balances: PackageBalance[] }
export type PackageRedemption = { id: string; sale_id: string; service_id: string; command_item_id: string; package_name: string; redeemed_at: string }
export type BusinessSettings = { id: boolean; name: string; legal_name: string | null; email: string | null; phone: string | null; postal_code: string | null; street: string | null; city: string | null; state: string | null; instagram: string | null; website: string | null }
export type BusinessHour = { weekday: number; opens_at: string; closes_at: string }
export type Operations = { businessHours?: BusinessHour[]; slotIntervalMinutes?: number; commandProfessionals?: {id:string;name:string;photo_url:string|null}[]; commandServices?: {id:string;name:string;price_cents:number;professional_id:string}[]; appointments: Appointment[]; blocks: ScheduleBlock[]; recurringBlocks?: RecurringBlock[]; customers: Customer[]; commands: Command[]; items: Item[]; payments: Payment[]; commissions: Commission[]; sessions: CashSession[]; movements: Movement[]; products: Product[]; packages: ServicePackage[]; packageSales: PackageSale[]; packageRedemptions: PackageRedemption[]; business: BusinessSettings[] }
export const emptyOperations: Operations = { appointments: [], blocks: [], customers: [], commands: [], items: [], payments: [], commissions: [], sessions: [], movements: [], products: [], packages: [], packageSales: [], packageRedemptions: [], business: [] }
export const money = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100)
export const dayKey = (value: string | Date = new Date()) => new Date(value).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
export const dateTime = (value: string) => new Date(value).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })
export const labels: Record<string, string> = { scheduled: 'Agendado', confirmed: 'Confirmado', arrived: 'Cliente chegou', in_service: 'Em atendimento', completed: 'Concluído', cancelled: 'Cancelado', no_show: 'Não compareceu', open: 'Em aberto', awaiting_payment: 'Aguardando pagamento', closed: 'Paga', voided: 'Cancelada', refunded: 'Estornada' }
export const methods: Record<string, string> = { cash: 'Dinheiro', pix: 'Pix', debit: 'Débito', credit: 'Crédito', other: 'Outro' }
const redeemedItems = (state: Operations, command: Command) => new Set(state.packageRedemptions.filter(row => state.items.some(item => item.id === row.command_item_id && item.command_id === command.id)).map(row => row.command_item_id))
export const commandTotal = (state: Operations, command: Command) => {
  const redeemed=redeemedItems(state,command)
  return Math.max(0,state.items.filter(i => i.command_id === command.id && !redeemed.has(i.id)).reduce((s, i) => s + i.unit_price_cents * i.quantity, 0) - command.discount_cents + command.surcharge_cents)
}
export const commandServiceValue = (state: Operations, command: Command) => state.items.filter(i => i.command_id === command.id).reduce((s, i) => s + i.unit_price_cents * i.quantity, 0) - command.discount_cents + command.surcharge_cents
export const commandGrossItemsValue = (state: Operations, command: Command) => state.items.filter(i => i.command_id === command.id).reduce((s, i) => s + i.unit_price_cents * i.quantity, 0)
export function appointmentPlan(state: Operations, appointment: Appointment) {
  return state.packageSales.find(sale=>sale.customer_id===appointment.customer_id&&sale.status==='active'&&sale.balances.some(b=>b.service_id===appointment.service_id&&b.remaining>0));
}
export function projectedCommandTotal(state: Operations,command:Command){
  const redeemed=redeemedItems(state,command);
  const due=state.items.filter(item=>item.command_id===command.id&&!redeemed.has(item.id)).reduce((sum,item)=>sum+item.unit_price_cents*item.quantity,0)-command.discount_cents+command.surcharge_cents;
  if(command.status!=='open')return Math.max(0,due);
  const balances=new Map<string,number>();
  for(const sale of state.packageSales.filter(s=>s.customer_id===command.customer_id&&s.status==='active'))
    for(const b of sale.balances)balances.set(b.service_id,(balances.get(b.service_id)??0)+b.remaining);
  let covered=0;
  for(const item of state.items.filter(i=>i.command_id===command.id&&i.service_id&&!redeemed.has(i.id))){
    const available=balances.get(item.service_id!)??0,quantity=Math.min(available,item.quantity);
    covered+=quantity*item.unit_price_cents;balances.set(item.service_id!,available-quantity);
  }
  return Math.max(0,due-covered);
}
export function commissionPeriodDate(state: Operations, commission: Commission) {
  if (commission.status === 'paid' && commission.paid_at) return dayKey(commission.paid_at)
  const item = state.items.find(value => value.id === commission.command_item_id)
  const command = state.commands.find(value => value.id === item?.command_id)
  const appointment = state.appointments.find(value => value.id === command?.appointment_id)
  return dayKey(command?.occurred_at ?? appointment?.starts_at ?? command?.created_at ?? commission.created_at)
}
export function commissionsInPeriod(state: Operations, filters: { status: string; professional?: string; from?: string; to?: string }) {
  return state.commissions.filter(commission => commission.commission_cents > 0
    && commission.status === filters.status
    && (!filters.professional || commission.professional_id === filters.professional)
    && (!filters.from || commissionPeriodDate(state, commission) >= filters.from)
    && (!filters.to || commissionPeriodDate(state, commission) <= filters.to))
}
export const cashBalance = (state: Operations, session: CashSession) => session.opening_balance_cents + state.movements.filter(m => m.session_id === session.id && m.payment_method === 'cash').reduce((s, m) => s + m.amount_cents, 0)
export function receivedInSession(state: Operations, session: CashSession, method = 'all') {
  const matches = (value: string) => method === 'all' || (method === 'cards' ? ['debit', 'credit'].includes(value) : value === method)
  return state.movements
    .filter(m => m.session_id === session.id && matches(m.payment_method) && ((m.type === 'sale' && m.amount_cents > 0) || (m.type === 'expense' && m.command_id && m.amount_cents < 0)))
    .reduce((sum, movement) => sum + movement.amount_cents, 0)
}
export function cashLedger(state: Operations, filters: { sessionId?: string; month?: string; method?: string; direction?: string; professional?: string; search?: string }) {
  const { sessionId, month, method = 'all', direction = 'all', professional = '', search = '' } = filters
  const query = search.trim().toLocaleLowerCase('pt-BR')
  const movements = state.movements.filter(m => {
    if (month ? dayKey(m.created_at).slice(0, 7) !== month : m.session_id !== sessionId) return false
    if (direction === 'in' && m.amount_cents <= 0 || direction === 'out' && m.amount_cents >= 0) return false
    if (method !== 'all' && !(method === 'cards' ? ['debit', 'credit'].includes(m.payment_method) : m.payment_method === method)) return false
    if (professional && !state.items.some(i => i.command_id === m.command_id && i.professional_id === professional) && !state.commissions.some(c => c.id === m.commission_entry_id && c.professional_id === professional)) return false
    const command = state.commands.find(c => c.id === m.command_id)
    const customer = state.customers.find(c => c.id === command?.customer_id)
    return !query || [m.notes, customer?.name, command?.attendee_name, methods[m.payment_method]].some(value => value?.toLocaleLowerCase('pt-BR').includes(query))
  }).sort((a, b) => b.created_at.localeCompare(a.created_at))
  const incoming = movements.reduce((sum, m) => sum + Math.max(0, m.amount_cents), 0)
  const outgoing = movements.reduce((sum, m) => sum - Math.min(0, m.amount_cents), 0)
  return { movements, incoming, outgoing, balance: incoming - outgoing }
}
export function receivedOnDay(state: Operations, day: string, method = 'all') {
  const matches = (value: string) => method === 'all' || (method === 'cards' ? ['debit', 'credit'].includes(value) : value === method)
  return state.payments.filter(p => !p.reversed_at && dayKey(p.paid_at) === day && matches(p.method)).reduce((sum,p) => sum+p.amount_cents,0)
    + state.packageSales.filter(p => p.status !== 'cancelled' && dayKey(p.sold_at) === day && matches(p.method)).reduce((sum,p) => sum+p.amount_cents,0)
}
const counter = '__counter__'
const cents = (value: number) => Number.isFinite(value) ? Math.round(value) : 0
// A command may contain more than one barber. Allocate its exact cents rather
// than round each share separately, which can make a chart's parts disagree.
export function allocateCents(amount: number, weights: { id: string; weight: number }[]) {
  const grouped = new Map<string, number>()
  for (const entry of weights) grouped.set(entry.id, (grouped.get(entry.id) ?? 0) + Math.max(0, cents(entry.weight)))
  const rows = [...grouped].sort(([a], [b]) => a.localeCompare(b)).map(([id, weight]) => ({ id, weight }))
  const total = rows.reduce((sum, row) => sum + row.weight, 0), absolute = Math.abs(cents(amount)), sign = amount < 0 ? -1 : 1
  if (!total) return new Map([[counter, cents(amount)]])
  const shares = rows.map(row => { const raw = absolute * row.weight / total; return { id: row.id, value: Math.floor(raw), remainder: raw - Math.floor(raw) } })
  const remaining = absolute - shares.reduce((sum, row) => sum + row.value, 0)
  const ranked = [...shares].sort((a, b) => b.remainder - a.remainder || a.id.localeCompare(b.id))
  for (let index = 0; index < remaining; index++) ranked[index % ranked.length].value++
  return new Map(shares.map(row => [row.id, row.value * sign]))
}

// Group before allocating a receipt among professionals. Rounding each tender
// separately would shift cents between barbers when the customer splits a bill.
export function paymentsByCommand(state: Operations, from: string, to: string) {
  const groups = new Map<string, Payment[]>()
  for (const payment of state.payments) {
    if (payment.reversed_at) continue
    const date = dayKey(payment.paid_at)
    if (date < from || date > to) continue
    const payments = groups.get(payment.command_id) ?? []
    payments.push(payment)
    groups.set(payment.command_id, payments)
  }
  return groups
}
export function summarize(state: Operations, from: string, to: string, professional = '') {
  const appointments = state.appointments.filter(a => dayKey(a.starts_at) >= from && dayKey(a.starts_at) <= to && (!professional || a.professional_id === professional))
  const completed = appointments.filter(a => a.status === 'completed')
  const appointmentDates = new Map(state.appointments.map(a => [a.id, a.starts_at]))
  const eligible = state.commands.filter(c => ['awaiting_payment','closed'].includes(c.status))
  const commands = eligible.filter(c => {
    const day = dayKey((c.appointment_id && appointmentDates.get(c.appointment_id)) || c.occurred_at || c.closed_at || c.created_at)
    return day >= from && day <= to
  })
  const covered = new Set(state.packageRedemptions.map(r => r.command_item_id))
  const byCommand = new Map<string, Item[]>()
  for (const item of state.items) {
    const list = byCommand.get(item.command_id) ?? []
    list.push(item)
    byCommand.set(item.command_id, list)
  }
  const selectedCommands = commands.filter(command => !professional || byCommand.get(command.id)?.some(i => i.professional_id === professional))
  const items = selectedCommands.flatMap(command => byCommand.get(command.id) ?? []).filter(i => !professional || i.professional_id === professional)
  function share(command: Command, receivedAmount?: number) {
    const weights = (byCommand.get(command.id) ?? []).filter(i => !covered.has(i.id)).map(i => ({ id: i.professional_id ?? counter, weight: i.unit_price_cents * i.quantity }))
    const total = receivedAmount ?? Math.max(0, weights.reduce((sum, row) => sum + row.weight, 0) + command.surcharge_cents - command.discount_cents)
    return professional ? allocateCents(total, weights).get(professional) ?? 0 : total
  }
  const packageSales = professional ? [] : state.packageSales.filter(sale => dayKey(sale.sold_at) >= from && dayKey(sale.sold_at) <= to && sale.status !== 'cancelled')
  const packageGross = packageSales.reduce((sum, sale) => sum + sale.amount_cents, 0)
  const gross = selectedCommands.reduce((sum, command) => sum + share(command), packageGross)
  const earned = items.reduce((s, i) => s + i.commission_cents, 0)
  const itemIds = new Set(items.map(i => i.id))
  const pending = state.commissions.filter(e => itemIds.has(e.command_item_id) && e.status === 'pending').reduce((s, e) => s + e.commission_cents, 0)
  const paidCommission = state.commissions.filter(e => itemIds.has(e.command_item_id) && e.status === 'paid').reduce((s, e) => s + e.commission_cents, 0)
  let received = packageGross
  const groups = paymentsByCommand(state, from, to)
  for (const command of eligible) {
    const receipts = groups.get(command.id)
    if (receipts) received += share(command, receipts.reduce((sum, row) => sum + row.amount_cents, 0))
  }
  const count = selectedCommands.length + packageSales.length
  return { appointments, completed, gross, earned, pending, paidCommission, received, shop: gross - earned, ticket: count ? Math.round(gross / count) : 0 }
}

export const csvCell = (value: unknown) => '"' + String(value ?? '').replace(/^\s*[=+@-]/, "'$&").replace(/"/g, '""') + '"'
export function exportCsv(filename: string, rows: unknown[][]) {
  void import('./fileExport').then(({ saveExport }) => saveExport(filename, '\ufeff' + rows.map(row => row.map(csvCell).join(';')).join('\r\n'), 'text/csv;charset=utf-8;')).catch(() => { window.alert('Não foi possível exportar. Tente novamente e escolha onde salvar o arquivo.') })
}

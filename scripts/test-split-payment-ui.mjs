/* global structuredClone */
import assert from 'node:assert/strict'
import { chromium, webkit } from '@playwright/test'
import { fixture } from './operations-fixture.mjs'

const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:5191'
const profile = { id: 'p1', name: 'Araújo', email: 'test@example.invalid', active: true }
for (const [engine, width, screen] of [[chromium, 360, 'comandas'], [webkit, 390, 'profissional'], [chromium, 1440, 'caixa']]) {
  const browser = await engine.launch(engine === chromium ? { channel: 'chrome' } : {})
  try {
    const page = await browser.newPage({ viewport: { width, height: 740 }, locale: 'pt-BR' })
    page.setDefaultTimeout(8000)
    const writes = [], planClosures = [], errors = []
    const data = structuredClone(fixture)
    data.commands = [{ ...data.commands[0], status: 'awaiting_payment', closed_at: null }]
    data.items = [data.items[0]]
    data.payments = []
    data.movements = []
    data.packageSales = []
    data.packageRedemptions = []
    page.on('pageerror', error => errors.push(error.message))
    await page.route('**/api/**', async route => {
      const req = route.request(), path = new URL(req.url()).pathname
      if (path.includes('get-session')) return route.fulfill({ json: { user: profile } })
      const body = req.postData() ? req.postDataJSON() : {}
      const action = body.name === 'office_action' ? body.params : body
      let result = {}
      if (path.endsWith('/catalog')) result = { services: [], professionals: [profile], links: [], business: {} }
      if (path.endsWith('/professional/access')) result = { profile }
      if (path.endsWith('/professional/snapshot') || path.endsWith('/rpc')) result = body.name === 'can_access_admin' ? true : data
      if (action.action === 'receive') {
        writes.push(action.payload)
        data.commands[0].status = 'closed'
        const payments = action.payload.payments ?? [{ method: action.payload.method, amount_cents: 4000 }]
        data.payments = payments.map((p, index) => ({ ...p, id: String(index), command_id: 'cmd1', paid_at: new Date().toISOString() }))
        data.movements = data.payments.map(p => ({...fixture.movements[0], id: 'movement-' + p.id, amount_cents: p.amount_cents, payment_method: p.method, created_at: p.paid_at}))
      }
      if (action.action === 'close_package_command' || body.name === 'close_package_command') {
        planClosures.push(action.payload?.id ?? body.params.command_id)
        data.commands[0].status = 'closed'
      }
      return route.fulfill({ json: { data: result, error: null } })
    })
    const button = (name, parent = page) => parent.getByRole('button', { name, exact: true })
    const detailPage = base + (screen === 'profissional' ? '/profissional/atendimentos' : '/admin/comandas') + '?comanda=cmd1'
    async function openPayment(plan = false) {
      if (screen === 'caixa') {
        await page.goto(base + '/admin/caixa')
        await button('Receber').click()
        await button(plan ? 'Concluir' : 'Receber', page.getByRole('dialog')).click()
      } else {
        await page.goto(detailPage)
        await button(plan ? 'Concluir com plano' : screen === 'profissional' ? 'Receber pagamento' : 'Receber no Caixa', page.getByRole('dialog')).click()
      }
    }
    await openPayment()
    const modal = page.getByRole('dialog', { name: screen === 'caixa' ? 'Confirmar pagamento' : 'Registrar recebimento' })
    const confirm = button(screen === 'caixa' ? 'Pagamento recebido' : 'Confirmar pagamento', modal)
    const pix = modal.getByLabel('Pix (R$)'), cash = modal.getByLabel('Dinheiro (R$)')
    await button('Dividir', modal).click()
    assert(await confirm.isDisabled())
    await button('Dinheiro', modal).click()
    await pix.fill('12,34')
    assert.equal(await cash.inputValue(), '27,66')
    assert(await confirm.isEnabled())
    await cash.fill('27.65')
    assert(await confirm.isDisabled())
    await modal.getByText(/Falta.*0,01/).waitFor()
    await cash.fill('27,67')
    assert(await confirm.isDisabled())
    await modal.getByText(/Excede.*0,01/).waitFor()
    for (const invalid of ['-2', '0', '27.666', 'abc']) {
      await cash.fill(invalid)
      assert(await confirm.isDisabled())
    }
    await cash.fill('17.66')
    await button('Crédito', modal).click()
    assert.equal(await modal.getByLabel('Crédito (R$)').inputValue(), '10,00')
    await button('Débito', modal).click()
    assert(await confirm.isDisabled())
    await button('Débito', modal).click()
    assert(await confirm.isEnabled())
    assert(await modal.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
    if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: process.env.SCREENSHOT_DIR + '/' + screen + '-split.png' })
    await confirm.click()
    await modal.waitFor({ state: 'detached' })
    assert.deepEqual(writes, [{ id: 'cmd1', method: 'split', expected_total: 4000, payments: [
      { method: 'pix', amount_cents: 1234 }, { method: 'cash', amount_cents: 1766 }, { method: 'credit', amount_cents: 1000 },
    ] }])
    if (screen !== 'profissional') {
      await page.goto(base + '/admin/caixa')
      const read = async selector => (await page.locator(selector).innerText()).replace(/\s/g, '')
      assert.equal(await read('.finance-main-amount > strong'), 'R$40,00')
      assert.equal(await read('.drawer-summary > b'), 'R$117,66')
      for(const [method, subtotal] of [['Pix','12,34'],['Dinheiro','17,66'],['Cartões','10,00'],['Todos','40,00']]) {
        await button(method, page.locator('.cash-method-filters')).click()
        assert.equal(await read('.finance-main-amount > strong'), 'R$' + subtotal)
      }
      await button('Fechar caixa atual').click()
      const closing = page.getByRole('dialog', { name: 'Fechar caixa' })
      await closing.waitFor()
      assert.deepEqual((await closing.locator('.payment-record').allTextContents()).map(row=>row.replace(/\s/g,'')), [
        'DinheiroR$17,66', 'PixR$12,34', 'CréditoR$10,00', 'TotalrecebidoR$40,00', 'DinheironagavetaR$117,66',
      ])
      await button('Fechar', closing).click()
      await button('Extrato').click()
      assert.equal(await page.locator('.ledger-list button').count(), 3)
      assert.equal(await read('.ledger-balance > strong'), 'R$40,00')
      await page.goto(base + '/admin/relatorios')
      await button('Recebido').click()
      assert.equal(await read('.report-active-amount > strong'), 'R$40,00')
      await page.locator('.payment-record').nth(2).waitFor()
      assert.deepEqual((await page.locator('.payment-record').allTextContents()).map(row=>row.replace(/\s/g,'')), ['DinheiroR$17,66', 'PixR$12,34', 'CréditoR$10,00'])
      if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: process.env.SCREENSHOT_DIR + '/' + screen + '-received.png' })
    }
    await page.goto(detailPage)
    await page.locator('.payment-record').nth(2).waitFor()
    assert.equal(await page.locator('.payment-record').count(), 3)
    for (const payment of data.payments) payment.reversed_at = new Date().toISOString()
    data.commands[0].status = 'awaiting_payment'
    await page.goto(detailPage)
    await page.locator('.payment-record s').nth(2).waitFor()
    assert.equal(await page.locator('.payment-record strong').count(), 0)
    data.payments = []
    await openPayment()
    await button('Dividir', modal).click()
    await button('Dinheiro', modal).click()
    await pix.fill('10')
    data.items[0].unit_price_cents = 4100
    await page.evaluate(() => globalThis.dispatchEvent(new globalThis.Event('focus')))
    await modal.getByText('O total mudou.', { exact: false }).waitFor()
    assert(await confirm.isDisabled())
    assert.equal(writes.length, 1)
    data.items[0].unit_price_cents = 4000
    await openPayment()
    assert.equal(await button('Pix', modal).getAttribute('aria-pressed'), 'true')
    await button('Débito', modal).click()
    await confirm.click()
    await modal.waitFor({ state: 'detached' })
    assert.deepEqual(writes[1], { id: 'cmd1', method: 'debit', expected_total: 4000 })
    data.commands[0].status = 'awaiting_payment'
    data.payments = []
    data.packageRedemptions = [{ command_item_id: 'i1', package_name: 'Plano teste' }]
    await openPayment(true)
    const plan = page.getByRole('dialog', { name: 'Concluir pelo plano' })
    await plan.waitFor()
    assert.equal(await button('Dividir', plan).count(), 0)
    await button('Concluir sem cobrança', plan).click()
    await plan.waitFor({ state: 'detached' })
    assert.deepEqual(planClosures, ['cmd1'])
    assert.equal(writes.length, 2)
    assert.deepEqual(errors, [])
    console.log('PASS', screen, width, 'px')
  } finally {
    await browser.close()
  }
}

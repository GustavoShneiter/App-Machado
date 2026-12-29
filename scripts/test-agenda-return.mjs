import assert from 'node:assert/strict'
import { chromium, webkit } from '@playwright/test'
import { fixture } from './operations-fixture.mjs'

const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:5286'
const professionals = ['Ana', 'Bea', 'Caio'].map((name, i) => ({ id: 'p' + (i + 1), name, active: true }))
for (const [engine, width] of [[chromium, 1440], [webkit, 390]]) {
  const browser = await engine.launch({ headless: true, ...(engine === chromium ? { channel: 'chrome' } : {}) })
  try {
    for (const role of ['admin', 'profissional']) {
      const page = await browser.newPage({ viewport: { width, height: 860 }, timezoneId: 'America/Sao_Paulo' })
      page.setDefaultTimeout(8000)
      const errors = []
      page.on('pageerror', e => errors.push(e.message))
      const data = globalThis.structuredClone(fixture)
      const nextWeek = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(Date.now() + 7 * 86400000)
      data.appointments = [{ ...data.appointments[0], status: 'in_service', starts_at: nextWeek + 'T11:00:00-03:00', ends_at: nextWeek + 'T11:30:00-03:00' }]
      data.commands = [{ ...data.commands[0], status: 'open', closed_at: null }]
      data.items = [{ ...data.items[0], unit_price_cents: 10000 }]
      data.packageSales = []
      data.payments = []
      data.blocks = []
      const receipts = []
      let attempts = 0, account = 'qa'
      await page.route('**/api/**', async route => {
        const req = route.request(), path = new URL(req.url()).pathname, body = req.postData() ? req.postDataJSON() : {}
        if (path.includes('get-session')) return route.fulfill({ json: { user: { id: account, email: 'qa@example.invalid' } } })
        let value = {}
        if (path.endsWith('/catalog')) value = { services: [], professionals, links: [], business: { name: 'Machado' } }
        if (path.endsWith('/professional/access')) value = { profile: { id: 'p1', name: 'Ana', business_name: 'Machado' } }
        if (path.endsWith('/professional/snapshot')) value = data
        if (path.endsWith('/professional/preferences')) value = { visible_cards: [], show_goals: false }
        if (path.endsWith('/rpc')) value = body.name === 'can_access_admin' ? true : data
        const action = (body.params ?? body).action
        if (action === 'set_status') {
          data.appointments[0].status = 'completed'
          data.commands[0].status = 'awaiting_payment'
        }
        if (action === 'receive') {
          receipts.push((body.params ?? body).payload)
          if (++attempts === 1) return route.fulfill({ status: 400, json: { error: { message: 'Falha simulada' } } })
          data.commands[0].status = 'closed'
        }
        return route.fulfill({ json: { data: value, error: null } })
      })
      const button = name => page.getByRole('button', { name, exact: true })
      const agenda = base + '/' + role + '/agenda'
      await page.goto(agenda)
      await button('Próxima semana').click()
      if (role === 'admin') {
        const choose = name => page.locator('.agenda-professionals button').filter({ hasText: name }).click()
        const roundTrip = async names => {
          await page.locator('a[href="/admin/clientes"]:visible').first().click()
          await page.waitForURL('**/admin/clientes')
          await page.locator('a[href="/admin/agenda"]:visible').first().click()
          await page.waitForURL(agenda)
          await page.locator('.agenda-professionals').waitFor()
          assert.deepEqual(await page.locator('.agenda-professionals button.active small').allTextContents(), names)
          await page.reload()
          await page.locator('.agenda-professional-column').first().waitFor()
          assert.deepEqual(await page.locator('.agenda-professionals button.active small').allTextContents(), names)
          assert.equal(await page.locator('.agenda-professional-column').count(), names.length)
        }
        await choose('Caio')
        await choose('Bea')
        await roundTrip(['Ana', 'Bea', 'Caio'])
        await choose('Ana')
        await roundTrip(['Bea', 'Caio'])
        await choose('Bea')
        await roundTrip(['Caio'])
        await choose('Ana')
      }
      await button('Grade de horários').click()
      await page.goto('about:blank')
      await page.goto(agenda)
      await page.locator('.agenda-event').first().click()
      await button('Ver atendimento e pagamento').click()
      await page.locator('.command-finalize').click()
      await button('Dividir').click()
      await button('Dinheiro').click()
      await page.getByLabel('Pix (R$)').fill('40')
      assert.equal(await page.getByLabel('Dinheiro (R$)').inputValue(), '60,00')
      await button('Confirmar pagamento').click()
      await page.locator('[role=dialog] .form-error').waitFor()
      assert.notEqual(page.url(), agenda)
      await button('Confirmar pagamento').click()
      await page.waitForURL(agenda)
      await page.locator('.agenda-event.paid-command').waitFor()
      assert.equal(await page.locator('.agenda-professional-column').count(), role === 'admin' ? 2 : 1)
      assert.equal(attempts, 2)
      assert.deepEqual(receipts[0], { id: 'cmd1', method: 'split', expected_total: 10000, payments: [
        { method: 'pix', amount_cents: 4000 }, { method: 'cash', amount_cents: 6000 },
      ] })
      assert.deepEqual(receipts[1], receipts[0])
      // A direct link to Orders must remain there after receipt.
      data.commands[0].status = 'awaiting_payment'
      const direct = base + (role === 'admin' ? '/admin/comandas' : '/profissional/atendimentos') + '?comanda=cmd1'
      await page.goto(direct)
      await page.getByRole('dialog').getByRole('button', { name: role === 'admin' ? 'Receber no Caixa' : 'Receber pagamento', exact: true }).click()
      await button('Confirmar pagamento').click()
      await page.getByRole('dialog').waitFor({ state: 'detached' })
      assert.equal(attempts, 3)
      assert.equal(page.url(), direct)
      if (role === 'admin') {
        await page.clock.setFixedTime(new Date(Date.now() + 86400000))
        account = 'qa-other'
        await page.goto(agenda)
        await page.locator('.agenda-professionals button.active').waitFor()
        assert.deepEqual(await page.locator('.agenda-professionals button.active small').allTextContents(), ['Ana'])
        assert.equal(await button('Lista').getAttribute('aria-pressed'), 'true')
        account = 'qa'
        await page.reload()
        await page.locator('.agenda-professional-column').nth(1).waitFor()
        const tomorrow = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(Date.now() + 86400000)
        assert.equal(await page.locator('.agenda-week button.active strong').innerText(), String(Number(tomorrow.slice(-2))))
        assert.deepEqual(await page.locator('.agenda-professionals button.active small').allTextContents(), ['Ana', 'Caio'])
      }
      assert.deepEqual(errors, [])
      console.log('PASS', role, width, 'agenda selection, date, failed payment and retry')
      await page.close()
    }
  } finally { await browser.close() }
}

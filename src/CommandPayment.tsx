import { useState } from 'react'
import { Check, Gift, Split } from 'lucide-react'
import { methods, money } from './operations'
import './command-payment.css'

type Portion = { method: string; amount_cents: number }
type Receipt = { method: string; expected_total: number } | { method: 'split'; payments: Portion[]; expected_total: number }
type Draft = { method: string; input?: string }

function cents(input: string) {
  if (!/^\d{1,8}([.,]\d{0,2})?$/.test(input)) return 0
  const [whole, fraction = ''] = input.split(/[.,]/)
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
}

// An untouched field can absorb the remainder. Never overwrite an amount the cashier typed.
function allocate(drafts: Draft[], total: number) {
  const payments = drafts.map(({ method, input }) => ({ method, amount_cents: cents(input ?? '') }))
  const unfilled = drafts.filter(row => row.input === undefined)
  const remaining = total - payments.reduce((sum, row) => sum + row.amount_cents, 0)
  if (unfilled.length === 1 && remaining > 0) {
    payments[drafts.indexOf(unfilled[0])].amount_cents = remaining
  }
  return payments
}

export function CommandPayment({ total, plan, disabled, error, label, onConfirm }: {
  total: number
  plan: { name: string; service: string } | null
  disabled: boolean
  error: string
  label: string
  onConfirm: (receipt: Receipt) => void
}) {
  const [initialTotal] = useState(total)
  const changed = total !== initialTotal
  const [split, setSplit] = useState(false)
  const [drafts, setDrafts] = useState<Draft[]>([{ method: 'pix' }])
  const dividing = split && !plan
  const payments = allocate(drafts, total)
  const sum = payments.reduce((value, row) => value + row.amount_cents, 0)
  const difference = total - sum
  const valid = !changed && (!!plan || total > 0) && (!dividing || (payments.length > 1 && !difference && payments.every(row => row.amount_cents > 0)))
  function choose(method: string) {
    if (!dividing) return setDrafts([{ method }])
    if (!drafts.some(row => row.method === method)) return setDrafts([...drafts, { method }])
    if (drafts.length > 1) setDrafts(drafts.filter(row => row.method !== method))
  }
  return <>
    {plan ? <div className="command-package used">
      <Gift />
      <div>
        <strong>Sessão coberta pelo plano</strong>
        <small>{plan.name} · {plan.service}</small>
      </div>
    </div> : <fieldset className="payment-methods command-payment" disabled={disabled || changed}>
      <legend>Recebimento</legend>
      <div>
        {Object.entries(methods).map(([method, name]) => {
          const selected = drafts.some(row => row.method === method)
          return <button key={method} type="button" aria-pressed={selected}
            className={selected ? 'selected' : ''} onClick={() => choose(method)}>
            {selected && <Check size={14} aria-hidden="true" />}{name}
          </button>
        })}
        {total > 1 && <button type="button" className="payment-split" aria-pressed={dividing}
          onClick={() => { setSplit(!split); setDrafts([{ method: drafts[0].method }]) }}>
          <Split size={14} aria-hidden="true" />Dividir
        </button>}
      </div>
      {dividing && (drafts.length === 1
        ? <p role="status">Selecione mais uma forma de pagamento.</p>
        : <section className="payment-portions" aria-label="Valores por forma de pagamento">
          <p>O restante é calculado no último campo livre.</p>
          {drafts.map(({ method, input }, index) => {
            const amount = payments[index].amount_cents
            const invalid = !!input && !amount
            return <label className="field" key={method}>
              <span>{methods[method]} (R$)</span>
              <input inputMode="decimal" placeholder="0,00" aria-invalid={invalid}
                value={input ?? (amount ? (amount / 100).toFixed(2).replace('.', ',') : '')}
                onFocus={event => event.currentTarget.select()}
                onBlur={() => {
                  if (input && amount) setDrafts(drafts.map(row => row.method === method
                    ? { method, input: (amount / 100).toFixed(2).replace('.', ',') } : row))
                }}
                onChange={event => setDrafts(drafts.map(row => row.method === method
                  ? { method, input: event.target.value } : row))} />
            </label>
          })}
          <output aria-live="polite">
            <span>Soma <strong>{money(sum)}</strong></span>
            {difference !== 0 && <strong>{difference > 0 ? 'Falta' : 'Excede'} {money(Math.abs(difference))}</strong>}
            {valid && <strong>Valor completo</strong>}
          </output>
          {payments.some((row, i) => !row.amount_cents && (drafts[i].input || difference <= 0)) &&
            <p className="form-error">Use valores positivos com até duas casas decimais.</p>}
        </section>)}
    </fieldset>}
    {changed && <p className="form-error" role="alert">O total mudou. Feche e abra o recebimento para conferir os valores.</p>}
    {!changed && !plan && !total && <p className="form-error" role="alert">Defina um valor positivo para receber.</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <button className="primary" disabled={disabled || !valid}
      onClick={() => onConfirm(dividing ? { method: 'split', payments, expected_total: total } : { method: drafts[0].method, expected_total: total })}>
      {plan ? 'Concluir sem cobrança' : label}
    </button>
  </>
}

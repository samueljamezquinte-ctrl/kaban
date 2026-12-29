import { useState, type FormEvent } from 'react'
import { Plus, Settings2 } from 'lucide-react'
import type { Account, Data, Installment } from '../lib/types'
import type { Store } from '../data/store'
import { cardSummary, installmentStatus, type CardState } from '../lib/cards'
import { evaluateAmount } from '../lib/money'
import { formatDate, manilaNow, shiftMonth } from '../lib/dates'
import { Bar, ConfirmButton, Money, ScreenHeader, Sheet, useSave } from '../ui/kit'

interface Props {
  data: Data
  store: Store
  write: (work: () => Promise<void>) => Promise<void>
  onEdit: (a: Account | null) => void
  onPay: (card: Account, amount: number) => void
  onHistory: (a: Account) => void
  onBack: () => void
}

export function dueText(state: CardState, daysLeft: number) {
  if (state === 'overdue') return 'Overdue'
  if (state === 'paid') return 'Paid'
  if (state === 'none') return 'Nothing due'
  return daysLeft === 0 ? 'Due today' : `Due in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`
}

export function Cards({ data, store, write, onEdit, onPay, onHistory, onBack }: Props) {
  const today = manilaNow().date
  const cards = data.accounts.filter((a) => a.type === 'credit' && !a.archived).sort((a, b) => a.name.localeCompare(b.name))
  const [adding, setAdding] = useState<Account | null>(null)
  const { error, busy, run } = useSave()

  return (
    <div className="space-y-3">
      <ScreenHeader title="Credit cards" onBack={onBack} />
      {!cards.length && <p className="text-muted">No cards yet. Never enter a card number or CVV; a nickname is enough.</p>}
      {error && <p role="alert" className="text-neg">{error}</p>}
      {cards.map((card) => {
        const s = cardSummary(data, card, today)
        const plans = data.installments.filter((i) => i.card_id === card.id)
          .map((i) => ({ i, st: installmentStatus(data, i, today) })).filter((x) => x.st.remaining > 0)
        const spent = data.transactions.filter((t) => t.type === 'expense' && t.account_id === card.id && t.date.startsWith(today.slice(0, 7)))
          .reduce((sum, t) => sum + t.amount, 0)
        const row = (label: string, value: React.ReactNode) => <p className="flex justify-between gap-2 text-sm"><span className="text-muted">{label}</span><span className="text-right">{value}</span></p>
        return (
          <section key={card.id} className="card space-y-2" aria-label={card.name}>
            <div className="flex items-center gap-2">
              <span className="h-10 w-1.5 shrink-0 rounded-full" style={{ background: card.color }} />
              <button className="min-h-11 min-w-0 flex-1 text-left" onClick={() => onHistory(card)}>
                <span className="block truncate font-medium">{card.name}</span>
                <span className="block truncate text-sm text-muted">{[card.institution, card.owner_label].filter(Boolean).join(' · ')}</span>
              </button>
              <button className="icon-btn text-muted" aria-label={`Edit ${card.name}`} onClick={() => onEdit(card)}><Settings2 size={18} /></button>
            </div>
            <div className="flex justify-between gap-2">
              <span><span className="block text-sm text-muted">Outstanding</span><Money value={s.owed} className="text-xl font-semibold" /></span>
              <span className="text-right"><span className="block text-sm text-muted">Available credit</span><Money value={s.availableCredit} className="text-xl font-semibold" /></span>
            </div>
            <Bar percent={s.utilization} warn={s.utilization >= 80} />
            {row(`${s.utilization}% of limit used`, <Money value={s.limit} />)}
            {row(`Statement of ${formatDate(s.close)}`, <Money value={s.statementAmount} />)}
            {row('Still to pay', <Money value={s.amountDue} className="font-semibold" />)}
            {row('Minimum due (estimate)', <Money value={s.minimum} />)}
            {row('Payment due', <span className={s.state === 'overdue' ? 'text-neg' : ''}>{formatDate(s.dueDate)} · {dueText(s.state, s.daysLeft)}</span>)}
            {row('Next statement', formatDate(s.nextClose))}
            {row('Spent this month', <Money value={spent} />)}
            {s.owed > 0 && <button className="btn-primary w-full" onClick={() => onPay(card, s.amountDue || Math.max(0, s.owed - plans.reduce((sum, x) => sum + x.st.unbilled, 0)))}>Record payment</button>}
            {!!plans.length && (
              <div className="border-t border-line pt-2">
                <p className="font-medium">Installments</p>
                {plans.map(({ i, st }) => (
                  <div key={i.id} className="flex items-center gap-2 py-1 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{i.name || 'Installment'}</span>
                      <span className="block text-muted"><Money value={st.monthly} /> a month · {st.remaining} of {i.months} left · ends {formatDate(st.endDate)}</span>
                    </span>
                    {!i.transaction_id && <button className="min-h-11 px-2 text-neg" disabled={busy} aria-label={`Remove ${i.name}`} onClick={() => run(() => write(() => store.remove('installments', i.id)))}>✕</button>}
                  </div>
                ))}
                {row('Not billed yet', <Money value={plans.reduce((sum, x) => sum + x.st.unbilled, 0)} />)}
                <p className="pt-1 text-sm font-medium">Coming months</p>
                {[1, 2, 3].map((n) => {
                  const month = shiftMonth(s.close.slice(0, 7), n)
                  const total = plans.reduce((sum, { i, st }) => {
                    const left = st.remaining - n
                    return left < 0 ? sum : sum + (left === 0 ? st.total - st.monthly * (i.months - 1) : st.monthly)
                  }, 0)
                  return <div key={month}>{row(`Statement in ${formatDate(`${month}-01`).slice(3)}`, <Money value={total} />)}</div>
                })}
              </div>
            )}
            <button className="min-h-11 text-sm text-accent" onClick={() => setAdding(card)}>+ Add an installment you're already paying</button>
          </section>
        )
      })}
      <button className="btn w-full" onClick={() => onEdit(null)}><Plus size={18} /> Add credit card</button>
      <p className="text-sm text-muted">Reminders appear on Home 7 days, 3 days and on the due date, when you open the app. Kaban can't send notifications yet, so keep a phone reminder too.</p>
      {adding && <ExistingInstallment card={adding} store={store} write={write} onClose={() => setAdding(null)} />}
    </div>
  )
}

function ExistingInstallment({ card, store, write, onClose }: { card: Account; store: Store; write: Props['write']; onClose: () => void }) {
  const [plan, setPlan] = useState<Installment>(() => ({
    id: crypto.randomUUID(), card_id: card.id, transaction_id: null, name: '', total: 0, months: 12, start_date: manilaNow().date,
  }))
  const [monthly, setMonthly] = useState('')
  const { error, setError, busy, run } = useSave()

  function submit(e: FormEvent) {
    e.preventDefault()
    const m = evaluateAmount(monthly)
    if (!m || m <= 0) return setError('Enter the monthly amount.')
    if (!Number.isInteger(plan.months) || plan.months < 2 || plan.months > 60) return setError('Months must be between 2 and 60.')
    run(() => write(() => store.put('installments', [{ ...plan, name: plan.name.trim(), total: m * plan.months }])), onClose)
  }

  return (
    <Sheet title="Existing installment" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-sm text-muted">The months you still owe must already be part of the card's "amount you owe". This records no new expense.</p>
        <label className="block"><span className="label">What was it?</span><input className="field" value={plan.name} onChange={(e) => setPlan({ ...plan, name: e.target.value })} /></label>
        <label className="block"><span className="label">Monthly amount (₱)</span><input className="field" inputMode="decimal" value={monthly} onChange={(e) => setMonthly(e.target.value)} /></label>
        <label className="block"><span className="label">Total number of months</span><input className="field" type="number" min={2} max={60} value={plan.months || ''} onChange={(e) => setPlan({ ...plan, months: Number(e.target.value) })} /></label>
        <label className="block"><span className="label">Date of the first monthly billing</span><input className="field" type="date" required value={plan.start_date} onChange={(e) => setPlan({ ...plan, start_date: e.target.value })} /></label>
        {error && <p role="alert" className="text-neg">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>Save</button>
        <ConfirmButton label="Cancel" confirmLabel="Tap again to close" onConfirm={onClose} />
      </form>
    </Sheet>
  )
}

import type { Account, Data, Recurring } from '../lib/types'
import type { Store } from '../data/store'
import { advance, dueBy, occurrenceId, toTransaction } from '../lib/planning'
import { addDays, formatDate, manilaNow } from '../lib/dates'
import { validateTransaction } from '../lib/finance'
import { cardSummary } from '../lib/cards'
import { dueText } from '../screens/Cards'
import { recurringName } from '../screens/RecurringList'
import { ConfirmButton, Money, useSave } from './kit'

interface Props { data: Data; store: Store; write: (work: () => Promise<void>) => Promise<void>; onPay: (card: Account, amount: number) => void }

/** Bills and other repeating items due in the next 30 days, plus overdue ones. */
export function Upcoming({ data, store, write, onPay }: Props) {
  const today = manilaNow().date
  const due = dueBy(data.recurring, addDays(today, 30))
  const { error, busy, run } = useSave()
  // Only the earliest occurrence of each item can be recorded or skipped.
  const first = new Set(data.recurring.map((r) => occurrenceId(r)))

  const record = (r: Recurring) => run(() => write(async () => {
    const tx = toTransaction(r)
    const problem = validateTransaction(tx, data.accounts.filter((a) => !a.archived))
    if (problem) throw new Error(`${problem} Edit this item under More > Recurring and bills.`)
    await store.saveTransaction(tx)
    await store.put('recurring', [advance(r)])
  }))

  const cards = data.accounts.filter((a) => a.type === 'credit' && !a.archived)
    .map((card) => ({ card, s: cardSummary(data, card, today) }))
    .filter((x) => x.s.state !== 'none' || x.s.owed > 0)
    .sort((a, b) => a.s.dueDate.localeCompare(b.s.dueDate))

  if (!due.length && !cards.length) return null
  return (
    <section className="card">
      <h2 className="font-semibold">Upcoming</h2>
      {error && <p role="alert" className="text-sm text-neg">{error}</p>}
      {cards.map(({ card, s }) => (
        <div key={card.id} className="border-b border-line py-2 last:border-0">
          <p className="flex justify-between gap-2"><span className="min-w-0 truncate">{card.name}</span><Money value={s.amountDue} className="font-medium" /></p>
          <p className={`text-sm ${s.state === 'overdue' || (s.state === 'due' && s.daysLeft <= 7) ? 'font-semibold text-neg' : 'text-muted'}`}>
            {dueText(s.state, s.daysLeft)}{s.state !== 'none' && ` · ${formatDate(s.dueDate)}`}
          </p>
          <p className="text-sm text-muted">Next statement {formatDate(s.nextClose)}</p>
          {s.amountDue > 0 && <button className="btn mt-1 w-full" onClick={() => onPay(card, s.amountDue)} aria-label={`Pay ${card.name}`}>Record payment</button>}
        </div>
      ))}
      {due.slice(0, 8).map((r) => (
        <div key={occurrenceId(r)} className="border-b border-line py-2 last:border-0">
          <p className="flex justify-between gap-2"><span className="min-w-0 truncate">{recurringName(data, r)}</span><Money value={r.amount} className="font-medium" /></p>
          <p className={`text-sm ${r.next_date < today ? 'text-neg' : 'text-muted'}`}>
            {r.next_date < today ? 'Overdue' : r.next_date === today ? 'Due today' : 'Upcoming'} · {formatDate(r.next_date)}
          </p>
          {first.has(occurrenceId(r)) && (
            <div className="mt-1 grid grid-cols-2 gap-2">
              <button className="btn" disabled={busy} onClick={() => record(r)} aria-label={`Record ${recurringName(data, r)}`}>
                {r.type === 'expense' ? 'Mark paid' : 'Record'}
              </button>
              <ConfirmButton label="Skip" confirmLabel="Tap to skip" disabled={busy} onConfirm={() => run(() => write(() => store.put('recurring', [advance(r)])))} />
            </div>
          )}
        </div>
      ))}
    </section>
  )
}

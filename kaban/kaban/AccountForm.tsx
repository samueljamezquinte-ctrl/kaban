import { useState, type FormEvent } from 'react'
import type { Account, AccountType, Person, Transaction } from '../lib/types'
import { evaluateAmount, toInput } from '../lib/money'
import { manilaNow } from '../lib/dates'
import { isDebt } from '../lib/finance'
import { INSTITUTIONS } from '../data/defaults'
import { ConfirmButton, Money, Sheet } from './kit'

export const ACCOUNT_TYPES: Record<AccountType, string> = {
  savings: 'Savings account', checking: 'Checking account', digital: 'Digital bank', ewallet: 'E-wallet',
  cash: 'Cash', investment: 'Investment account', other: 'Other asset', credit: 'Credit card', loan: 'Loan (money you owe)',
}
const COLORS = ['#3e6b52', '#3565a8', '#9b3d3d', '#7a5ea8', '#a8742f', '#4b5157']

interface Props {
  initial: Account | null
  balance: number
  onSave: (a: Account) => Promise<void>
  onAdjust: (t: Transaction) => Promise<void>
  onClose: () => void
  newType?: AccountType
  people?: Person[]
}

export function AccountForm({ initial, balance, onSave, onAdjust, onClose, newType = 'savings', people = [] }: Props) {
  const [a, setA] = useState<Account>(() => initial ?? {
    id: crypto.randomUUID(), name: '', institution: '', type: newType, opening_balance: 0,
    owner_label: people.find((p) => p.you)?.name || 'Me', color: COLORS[0], archived: false,
  })
  // For cards and loans the form shows "amount owed" as a positive number.
  const [opening, setOpening] = useState(initial ? toInput(isDebt(initial) ? -initial.opening_balance : initial.opening_balance) : '')
  const [limit, setLimit] = useState(initial?.credit_limit != null ? toInput(initial.credit_limit) : '')
  const [statementDay, setStatementDay] = useState(String(initial?.statement_day ?? ''))
  const [dueDay, setDueDay] = useState(String(initial?.due_day ?? ''))
  const [minPercent, setMinPercent] = useState(String(initial?.min_percent ?? 3))
  const [minAmount, setMinAmount] = useState(toInput(initial?.min_amount ?? 50000))
  const debt = isDebt(a)
  const credit = a.type === 'credit'
  const [actual, setActual] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (patch: Partial<Account>) => { setA((x) => ({ ...x, ...patch })); setError('') }

  async function run(work: () => Promise<void>) {
    setBusy(true)
    try { await work(); onClose() }
    catch (e) { setError(`Not saved. ${(e as Error).message}`); setBusy(false) }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const value = opening.trim() ? evaluateAmount(opening) : 0
    if (!a.name.trim()) return setError('Give the account a name.')
    if (value === null) return setError('Enter a valid amount.')
    let card: Partial<Account> = { credit_limit: null, statement_day: null, due_day: null, min_percent: null, min_amount: null, tracked_since: null }
    if (credit) {
      const l = evaluateAmount(limit), sd = Number(statementDay), dd = Number(dueDay), mp = Number(minPercent), ma = evaluateAmount(minAmount || '0')
      const day = (n: number) => Number.isInteger(n) && n >= 1 && n <= 31
      if (l === null || l < 0) return setError('Enter the credit limit.')
      if (!day(sd) || !day(dd)) return setError('Statement and due days must be between 1 and 31.')
      if (!Number.isInteger(mp) || mp < 0 || mp > 100 || ma === null || ma < 0) return setError('Check the minimum payment settings.')
      card = { credit_limit: l, statement_day: sd, due_day: dd, min_percent: mp, min_amount: ma, tracked_since: initial?.tracked_since ?? manilaNow().date }
    }
    run(() => onSave({ ...a, ...card, name: a.name.trim(), institution: a.institution.trim(), opening_balance: debt ? -value : value }))
  }

  function reconcile() {
    const entered = evaluateAmount(actual)
    if (entered === null) return setError('Enter the balance your bank shows.')
    const value = debt ? -entered : entered
    if (value === balance) return setError('Already matches. Nothing to adjust.')
    run(() => onAdjust({
      id: crypto.randomUUID(), type: 'adjustment', amount: value - balance, ...manilaNow(), account_id: a.id,
      to_account_id: null, category_id: null, merchant: '', payment_method: '', fund_id: null, fund_withdraw: false,
      description: 'Balance reconciliation', notes: '', tags: [],
    }))
  }

  return (
    <Sheet title={initial ? 'Edit account' : 'Add account'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block"><span className="label">Account name</span>
          <input className="field" value={a.name} maxLength={80} placeholder="e.g. Payroll" onChange={(e) => set({ name: e.target.value })} /></label>
        <label className="block"><span className="label">Bank or institution (pick or type your own)</span>
          <input className="field" list="institutions" value={a.institution} onChange={(e) => set({ institution: e.target.value })} />
          <datalist id="institutions">{INSTITUTIONS.map((i) => <option key={i} value={i} />)}</datalist></label>
        <div className="flex flex-wrap gap-2">
          {INSTITUTIONS.map((i) => (
            <button type="button" key={i} onClick={() => set({ institution: i })}
              className={`min-h-10 rounded-full border px-3 text-sm ${a.institution === i ? 'border-accent bg-soft' : 'border-line bg-card'}`}>{i}</button>
          ))}
        </div>
        <label className="block"><span className="label">Account type</span>
          <select className="field" value={a.type} onChange={(e) => set({ type: e.target.value as AccountType })}>
            {Object.entries(ACCOUNT_TYPES).filter(([k]) => !initial || isDebt({ type: k }) === isDebt(initial)).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></label>
        <label className="block"><span className="label">{debt ? 'Amount you owe (before your first recorded transaction)' : 'Opening balance (before your first recorded transaction)'}</span>
          <input className="field" inputMode="decimal" placeholder="0.00" value={opening} onChange={(e) => { setOpening(e.target.value); setError('') }} /></label>
        {credit && (
          <div className="grid grid-cols-2 gap-3">
            <label className="col-span-2"><span className="label">Credit limit (₱)</span><input className="field" inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} /></label>
            <label><span className="label">Statement day</span><input className="field" inputMode="numeric" placeholder="1–31" value={statementDay} onChange={(e) => setStatementDay(e.target.value)} /></label>
            <label><span className="label">Payment due day</span><input className="field" inputMode="numeric" placeholder="1–31" value={dueDay} onChange={(e) => setDueDay(e.target.value)} /></label>
            <label><span className="label">Minimum due %</span><input className="field" inputMode="numeric" value={minPercent} onChange={(e) => setMinPercent(e.target.value)} /></label>
            <label><span className="label">At least (₱)</span><input className="field" inputMode="decimal" value={minAmount} onChange={(e) => setMinAmount(e.target.value)} /></label>
            <p className="col-span-2 text-sm text-muted">Copy these from your statement. Don't enter the card number or CVV.</p>
          </div>
        )}
        <label className="block"><span className="label">Owner</span>
          {people.length > 1
            ? <select className="field" value={a.owner_label} onChange={(e) => set({ owner_label: e.target.value })}>
                {[...new Set([...people.map((p) => p.name).filter(Boolean), 'Shared', a.owner_label])].map((o) => <option key={o}>{o}</option>)}
              </select>
            : <input className="field" value={a.owner_label} onChange={(e) => set({ owner_label: e.target.value })} />}</label>
        <div><span className="label">Color</span>
          <div className="flex gap-2">
            {COLORS.map((c) => (
              <button type="button" key={c} aria-label={`Color ${c}`} aria-pressed={a.color === c} onClick={() => set({ color: c })}
                className={`size-11 rounded-full border-4 ${a.color === c ? 'border-ink' : 'border-transparent'}`} style={{ background: c }} />
            ))}
          </div></div>
        {error && <p role="alert" className="text-center text-neg">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>Save account</button>

        {initial && !a.archived && (
          <div className="card space-y-3">
            <p className="font-medium">Reconcile</p>
            <p className="text-sm text-muted">Kaban shows <Money value={debt ? -balance : balance} />{debt && ' owed'}. If your bank shows something else, enter it and Kaban records the difference as an adjustment (not income or expense).</p>
            <input className="field" inputMode="decimal" aria-label="Actual balance" placeholder="Actual balance" value={actual}
              onChange={(e) => { setActual(e.target.value); setError('') }} />
            <button type="button" className="btn w-full" disabled={busy || !actual} onClick={reconcile}>Adjust balance</button>
          </div>
        )}
        {initial && (a.archived
          ? <button type="button" className="btn w-full" disabled={busy} onClick={() => run(() => onSave({ ...initial, archived: false }))}>Restore account</button>
          : balance === 0
            ? <ConfirmButton label="Archive account" confirmLabel="Tap again to archive" disabled={busy} onConfirm={() => run(() => onSave({ ...initial, archived: true }))} />
            : <p className="text-center text-sm text-muted">To archive this account, first bring its balance to ₱0.00.</p>)}
      </form>
    </Sheet>
  )
}

import { useState, type FormEvent } from 'react'
import type { Account, AccountType, Transaction } from '../lib/types'
import { evaluateAmount, toInput } from '../lib/money'
import { manilaNow } from '../lib/dates'
import { INSTITUTIONS } from '../data/defaults'
import { ConfirmButton, Money, Sheet } from './kit'

export const ACCOUNT_TYPES: Record<AccountType, string> = {
  savings: 'Savings account', checking: 'Checking account', digital: 'Digital bank', ewallet: 'E-wallet',
  cash: 'Cash', investment: 'Investment account', other: 'Other asset',
}
const COLORS = ['#3e6b52', '#3565a8', '#9b3d3d', '#7a5ea8', '#a8742f', '#4b5157']

interface Props {
  initial: Account | null
  balance: number
  onSave: (a: Account) => Promise<void>
  onAdjust: (t: Transaction) => Promise<void>
  onClose: () => void
}

export function AccountForm({ initial, balance, onSave, onAdjust, onClose }: Props) {
  const [a, setA] = useState<Account>(() => initial ?? {
    id: crypto.randomUUID(), name: '', institution: '', type: 'savings', opening_balance: 0,
    owner_label: 'Me', color: COLORS[0], archived: false,
  })
  const [opening, setOpening] = useState(initial ? toInput(initial.opening_balance) : '')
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
    if (value === null) return setError('Enter a valid opening balance.')
    run(() => onSave({ ...a, name: a.name.trim(), institution: a.institution.trim(), opening_balance: value }))
  }

  function reconcile() {
    const value = evaluateAmount(actual)
    if (value === null) return setError('Enter the balance your bank shows.')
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
            {Object.entries(ACCOUNT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></label>
        <label className="block"><span className="label">Opening balance (before your first recorded transaction)</span>
          <input className="field" inputMode="decimal" placeholder="0.00" value={opening} onChange={(e) => { setOpening(e.target.value); setError('') }} /></label>
        <label className="block"><span className="label">Owner</span>
          <input className="field" value={a.owner_label} onChange={(e) => set({ owner_label: e.target.value })} /></label>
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
            <p className="text-sm text-muted">Kaban shows <Money value={balance} />. If your bank shows something else, enter it and Kaban records the difference as an adjustment (not income or expense).</p>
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

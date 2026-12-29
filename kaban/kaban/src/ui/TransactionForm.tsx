import { useState, type FormEvent } from 'react'
import { Copy } from 'lucide-react'
import type { Data, Transaction, TxType } from '../lib/types'
import { evaluateAmount, formatPeso, toInput } from '../lib/money'
import { manilaNow } from '../lib/dates'
import { validateTransaction } from '../lib/finance'
import { ConfirmButton, Sheet } from './kit'

const METHODS = ['Cash', 'Debit card', 'Bank transfer', 'QR Ph', 'E-wallet', 'Check', 'Other']

interface Props {
  data: Data
  initial: Transaction | null
  onSave: (t: Transaction) => Promise<void>
  onDelete: (id: string) => Promise<void>
  onClose: () => void
}

export function TransactionForm({ data, initial, onSave, onDelete, onClose }: Props) {
  const open = data.accounts.filter((a) => !a.archived)
  const [id, setId] = useState(() => initial?.id ?? crypto.randomUUID())
  const [isEdit, setIsEdit] = useState(!!initial)
  const [t, setT] = useState<Omit<Transaction, 'id' | 'amount'>>(() => initial ?? {
    type: 'expense', ...manilaNow(), account_id: open[0]?.id ?? '', to_account_id: null,
    category_id: null, merchant: '', payment_method: '', description: '', notes: '', tags: [],
  })
  const [amount, setAmount] = useState(initial ? toInput(initial.amount) : '')
  const [tags, setTags] = useState(initial?.tags.join(', ') ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (patch: Partial<Transaction>) => { setT((x) => ({ ...x, ...patch })); setError('') }

  const value = evaluateAmount(amount)
  const isSum = /[+\-−×÷*/]/.test(amount.replace(/^-/, ''))
  const chosen = data.categories.find((c) => c.id === t.category_id)
  const parentId = chosen ? chosen.parent_id ?? chosen.id : ''
  const sorted = data.categories.filter((c) => c.kind === t.type).sort((a, b) => a.sort_order - b.sort_order)
  const children = sorted.filter((c) => c.parent_id === parentId && parentId)
  const choices = data.accounts.filter((a) => !a.archived || a.id === t.account_id || a.id === t.to_account_id)

  async function run(work: () => Promise<void>) {
    setBusy(true)
    try { await work(); onClose() }
    catch (e) { setError(`Not saved. ${(e as Error).message}`); setBusy(false) }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const tx: Transaction = {
      ...t, id, amount: value ?? 0,
      to_account_id: t.type === 'transfer' ? t.to_account_id : null,
      category_id: t.type === 'expense' || t.type === 'income' ? t.category_id : null,
      tags: [...new Set(tags.split(',').map((s) => s.trim()).filter(Boolean))],
    }
    const problem = validateTransaction(tx, data.accounts)
    if (problem) return setError(problem)
    run(() => onSave(tx))
  }

  function duplicate() {
    setId(crypto.randomUUID())
    setIsEdit(false)
    set(manilaNow())
  }

  return (
    <Sheet title={isEdit ? 'Edit transaction' : 'Add transaction'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {t.type !== 'adjustment' && (
          <div className="grid grid-cols-3 gap-2">
            {(['expense', 'income', 'transfer'] as TxType[]).map((type) => (
              <button type="button" key={type} aria-pressed={t.type === type}
                onClick={() => set({ type, category_id: type === t.type ? t.category_id : null })}
                className={`${t.type === type ? 'btn-primary' : 'btn'} capitalize`}>{type}</button>
            ))}
          </div>
        )}
        <div>
          <label className="label" htmlFor="amount">Amount (₱)</label>
          <input id="amount" className="field !min-h-16 text-center !text-3xl font-semibold" inputMode="decimal"
            autoComplete="off" autoFocus={!isEdit} placeholder="0.00" value={amount}
            onChange={(e) => { setAmount(e.target.value); setError('') }} />
          <div className="mt-2 grid grid-cols-5 gap-2">
            {['+', '−', '×', '÷'].map((op) => (
              <button type="button" key={op} className="btn text-xl" onMouseDown={(e) => e.preventDefault()} onClick={() => setAmount((a) => a + op)}>{op}</button>
            ))}
            <button type="button" className="btn text-xl" aria-label="Calculate" onMouseDown={(e) => e.preventDefault()}
              onClick={() => value !== null && setAmount(toInput(value))}>=</button>
          </div>
          {isSum && <p className="mt-1 text-center text-sm text-muted">{value === null ? 'Finish the calculation' : `= ${formatPeso(value)}`}</p>}
        </div>

        <div className={t.type === 'transfer' ? 'grid grid-cols-2 gap-3' : ''}>
          <label className="block"><span className="label">{t.type === 'transfer' ? 'From' : 'Account'}</span>
            <select className="field" value={t.account_id} onChange={(e) => set({ account_id: e.target.value })}>
              {choices.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
          {t.type === 'transfer' && (
            <label className="block"><span className="label">To</span>
              <select className="field" value={t.to_account_id ?? ''} onChange={(e) => set({ to_account_id: e.target.value })}>
                <option value="">Choose…</option>
                {choices.filter((a) => a.id !== t.account_id).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
          )}
        </div>

        {(t.type === 'expense' || t.type === 'income') && (
          <div className="grid grid-cols-2 gap-3">
            <label className="block"><span className="label">Category</span>
              <select className="field" value={parentId} onChange={(e) => set({ category_id: e.target.value || null })}>
                <option value="">Uncategorized</option>
                {sorted.filter((c) => !c.parent_id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="block"><span className="label">Subcategory</span>
              <select className="field" disabled={!children.length} value={chosen?.parent_id ? chosen.id : ''}
                onChange={(e) => set({ category_id: e.target.value || parentId })}>
                <option value="">—</option>
                {children.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className="label">Date</span>
            <input type="date" className="field" value={t.date} onChange={(e) => set({ date: e.target.value })} /></label>
          <label className="block"><span className="label">Time</span>
            <input type="time" className="field" value={t.time} onChange={(e) => set({ time: e.target.value })} /></label>
        </div>

        <label className="block"><span className="label">{t.type === 'income' ? 'Payer' : 'Merchant or payee'}</span>
          <input className="field" value={t.merchant} onChange={(e) => set({ merchant: e.target.value })} /></label>

        <details className="card" open={!!(t.description || t.notes || tags || t.payment_method)}>
          <summary className="min-h-6 font-medium">More details</summary>
          <div className="mt-3 space-y-3">
            <label className="block"><span className="label">Payment method</span>
              <select className="field" value={t.payment_method} onChange={(e) => set({ payment_method: e.target.value })}>
                <option value="">—</option>{METHODS.map((m) => <option key={m}>{m}</option>)}
              </select></label>
            <label className="block"><span className="label">Description</span>
              <input className="field" value={t.description} onChange={(e) => set({ description: e.target.value })} /></label>
            <label className="block"><span className="label">Notes</span>
              <textarea className="field py-2" rows={3} value={t.notes} onChange={(e) => set({ notes: e.target.value })} /></label>
            <label className="block"><span className="label">Tags (separate with commas)</span>
              <input className="field" value={tags} onChange={(e) => setTags(e.target.value)} /></label>
          </div>
        </details>

        {error && <p role="alert" className="text-center text-neg">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        {isEdit && (
          <div className="grid grid-cols-2 gap-3">
            {t.type !== 'adjustment'
              ? <button type="button" className="btn" onClick={duplicate}><Copy size={18} /> Duplicate</button> : <span />}
            <ConfirmButton label="Delete" confirmLabel="Tap again to delete" disabled={busy}
              onConfirm={() => run(() => onDelete(id))} />
          </div>
        )}
      </form>
    </Sheet>
  )
}

import { useRef, useState, type FormEvent } from 'react'
import { Copy } from 'lucide-react'
import type { Data, Frequency, Transaction, TxType } from '../lib/types'
import { evaluateAmount, formatPeso, toInput } from '../lib/money'
import { manilaNow, nextDate } from '../lib/dates'
import { fundBalance } from '../lib/planning'
import { isDebt, validateTransaction } from '../lib/finance'
import { ConfirmButton, Sheet } from './kit'

const METHODS = ['Cash', 'Debit card', 'Bank transfer', 'QR Ph', 'E-wallet', 'Check', 'Other']

interface Props {
  data: Data
  initial: Transaction | null
  preset?: Partial<Transaction>
  onPlan: (t: Transaction, months: number) => Promise<void>
  onSave: (t: Transaction) => Promise<void>
  onDelete: (id: string) => Promise<void>
  onRepeat: (t: Transaction, frequency: Frequency) => Promise<void>
  onClose: () => void
}

export function TransactionForm({ data, initial, preset, onPlan, onSave, onDelete, onRepeat, onClose }: Props) {
  const open = data.accounts.filter((a) => !a.archived)
  const [id, setId] = useState(() => initial?.id ?? crypto.randomUUID())
  const [isEdit, setIsEdit] = useState(!!initial)
  const [t, setT] = useState<Omit<Transaction, 'id' | 'amount'>>(() => initial ?? {
    type: 'expense', ...manilaNow(), account_id: (open.find((a) => !isDebt(a)) ?? open[0])?.id ?? '', to_account_id: null,
    category_id: null, merchant: '', payment_method: '', description: '', notes: '', tags: [], fund_id: null, fund_withdraw: false,
    ...preset,
  })
  const [months, setMonths] = useState(() => data.installments.find((i) => i.transaction_id === initial?.id)?.months ?? 0)
  const [repeat, setRepeat] = useState<Frequency | ''>('')
  const [amount, setAmount] = useState(initial ? toInput(initial.amount) : preset?.amount ? toInput(preset.amount) : '')
  const [tags, setTags] = useState(initial?.tags.join(', ') ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState('')
  const amountBox = useRef<HTMLInputElement>(null)
  const set = (patch: Partial<Transaction>) => { setT((x) => ({ ...x, ...patch })); setError(''); setSaved('') }

  const value = evaluateAmount(amount)
  const isSum = /[+\-−×÷*/]/.test(amount.replace(/^-/, ''))
  const chosen = data.categories.find((c) => c.id === t.category_id)
  const parentId = chosen ? chosen.parent_id ?? chosen.id : ''
  const sorted = data.categories.filter((c) => c.kind === t.type).sort((a, b) => a.sort_order - b.sort_order)
  const children = sorted.filter((c) => c.parent_id === parentId && parentId)
  const choices = data.accounts.filter((a) => !a.archived || a.id === t.account_id || a.id === t.to_account_id)

  async function run(work: () => Promise<void>, after: () => void = onClose) {
    setBusy(true)
    try { await work(); after() }
    catch (e) { setError(`Not saved. ${(e as Error).message}`); setBusy(false) }
  }

  // Keeps the type, account and date, so a stack of receipts is quick to enter.
  function startNext(done: Transaction) {
    setId(crypto.randomUUID())
    setT((x) => ({ ...x, time: manilaNow().time, to_account_id: null, category_id: null, merchant: '', payment_method: '',
      description: '', notes: '', tags: [], fund_id: null, fund_withdraw: false }))
    setAmount(''); setTags(''); setMonths(0); setRepeat(''); setBusy(false)
    setSaved(`Saved ${formatPeso(done.amount)}. Enter the next one.`)
    amountBox.current?.focus()
    amountBox.current?.scrollIntoView({ block: 'center' })
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const addNew = !!(e.nativeEvent as SubmitEvent).submitter?.dataset.addNew
    setSaved('')
    const tx: Transaction = {
      ...t, id, amount: value ?? 0,
      to_account_id: t.type === 'transfer' ? t.to_account_id : null,
      category_id: t.type === 'expense' || t.type === 'income' ? t.category_id : null,
      fund_id: t.type === 'expense' || t.type === 'transfer' ? t.fund_id : null,
      fund_withdraw: t.type === 'transfer' && !!t.fund_id && t.fund_withdraw,
      tags: [...new Set(tags.split(',').map((s) => s.trim()).filter(Boolean))],
    }
    const problem = validateTransaction(tx, data.accounts)
    if (problem) return setError(problem)
    if (tx.fund_id && (tx.type === 'expense' || tx.fund_withdraw)) {
      const old = initial && initial.id === tx.id && initial.fund_id === tx.fund_id && isEdit ? initial : null
      const back = old ? (old.type === 'expense' || old.fund_withdraw ? old.amount : -old.amount) : 0
      if (tx.amount > fundBalance(data, tx.fund_id) + back) return setError("That's more than the fund has set aside.")
    }
    run(async () => {
      await onSave(tx)
      await onPlan(tx, tx.type === 'expense' && data.accounts.find((a) => a.id === tx.account_id)?.type === 'credit' ? months : 0)
      if (repeat && !isEdit) await onRepeat(tx, repeat)
    }, addNew ? () => startNext(tx) : onClose)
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
        {saved && <p role="status" className="rounded-xl bg-soft p-3 text-center text-sm font-medium text-accent">{saved}</p>}
        <div>
          <label className="label" htmlFor="amount">Amount (₱)</label>
          <input id="amount" ref={amountBox} className="field !h-16 text-center !text-3xl font-semibold" inputMode="decimal"
            autoComplete="off" autoFocus={!isEdit} placeholder="0.00" value={amount}
            onChange={(e) => { setAmount(e.target.value); setError(''); setSaved('') }} />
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
          <label className="block"><span className="label">{t.type === 'transfer' ? 'From' : 'Account or card'}</span>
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

        {t.type === 'expense' && data.accounts.find((a) => a.id === t.account_id)?.type === 'credit' && (
          <label className="block"><span className="label">Pay in installments</span>
            <select className="field" value={months} onChange={(e) => setMonths(Number(e.target.value))}>
              <option value={0}>No, pay in full</option>
              {[...new Set([3, 6, 9, 12, 18, 24, 36, months])].filter(Boolean).sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n} months</option>)}
            </select>
            {months > 0 && value !== null && value > 0 && <span className="text-sm text-muted">About {formatPeso(Math.floor(value / months))} a month. If there is interest, enter the total you will pay.</span>}
          </label>
        )}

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

        {(t.type === 'expense' || t.type === 'transfer') && data.funds.length > 0 && (
          <label className="block"><span className="label">{t.type === 'expense' ? 'Paid from a goal or fund' : 'Goal or fund'}</span>
            <select className="field" value={t.fund_id ? `${t.fund_withdraw ? '-' : '+'}${t.fund_id}` : ''}
              onChange={(e) => set({ fund_id: e.target.value.slice(1) || null, fund_withdraw: e.target.value.startsWith('-') })}>
              <option value="">None</option>
              {data.funds.filter((f) => f.status !== 'archived' || f.id === t.fund_id).flatMap((f) =>
                t.type === 'expense'
                  ? [<option key={f.id} value={`${t.fund_withdraw ? '-' : '+'}${f.id}`}>{f.name}</option>]
                  : [<option key={`+${f.id}`} value={`+${f.id}`}>Adds to {f.name}</option>,
                     <option key={`-${f.id}`} value={`-${f.id}`}>Takes from {f.name}</option>])}
            </select></label>
        )}

        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className="label">Date</span>
            <input type="date" className="field" value={t.date} onChange={(e) => set({ date: e.target.value })} /></label>
          <label className="block"><span className="label">Time</span>
            <input type="time" className="field" value={t.time} onChange={(e) => set({ time: e.target.value })} /></label>
        </div>

        <label className="block"><span className="label">{t.type === 'income' ? 'Payer' : 'Merchant or payee'}</span>
          <input className="field" value={t.merchant} onChange={(e) => set({ merchant: e.target.value })} /></label>

        {!isEdit && t.type !== 'adjustment' && (
          <label className="block"><span className="label">Repeat</span>
            <select className="field" value={repeat} onChange={(e) => setRepeat(e.target.value as Frequency | '')}>
              <option value="">Never</option><option value="weekly">Every week</option><option value="monthly">Every month</option><option value="yearly">Every year</option>
            </select>
            {repeat && <span className="text-sm text-muted">Next one: {nextDate(t.date || manilaNow().date, repeat, Number((t.date || manilaNow().date).slice(8)))}. It will wait under Upcoming for you to record.</span>}
          </label>
        )}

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
        {!isEdit && <button className="btn w-full" data-add-new="1" disabled={busy}>Save and add new</button>}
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

import { useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import type { Data, Frequency, Recurring } from '../lib/types'
import type { Store } from '../data/store'
import { evaluateAmount, toInput } from '../lib/money'
import { formatDate, manilaNow } from '../lib/dates'
import { ConfirmButton, Money, ScreenHeader, Sheet, useSave } from '../ui/kit'

interface Props { data: Data; store: Store; write: (work: () => Promise<void>) => Promise<void>; onBack: () => void }

export const recurringName = (data: Data, r: Recurring) =>
  r.merchant || data.categories.find((c) => c.id === r.category_id)?.name || (r.type === 'transfer' ? 'Transfer' : 'Repeating item')

export function RecurringList({ data, store, write, onBack }: Props) {
  const [editing, setEditing] = useState<{ r: Recurring | null } | null>(null)
  return (
    <div className="space-y-3">
      <ScreenHeader title="Recurring and bills" onBack={onBack} />
      <p className="text-sm text-muted">Bills, subscriptions, salary and regular transfers. Nothing is recorded until you tap Record on the Home screen.</p>
      {[...data.recurring].sort((a, b) => a.next_date.localeCompare(b.next_date)).map((r) => (
        <button key={r.id} className="card flex w-full items-center justify-between gap-2 text-left" onClick={() => setEditing({ r })}>
          <span className="min-w-0"><span className="block truncate font-medium">{recurringName(data, r)}</span>
            <span className="block text-sm text-muted">{r.active ? `${r.frequency} · next ${formatDate(r.next_date)}` : 'Paused'}</span></span>
          <Money value={r.type === 'expense' ? -r.amount : r.amount} />
        </button>
      ))}
      <button className="btn w-full" onClick={() => setEditing({ r: null })}><Plus size={18} /> Add recurring</button>
      {editing && <RecurringForm data={data} store={store} write={write} initial={editing.r} onClose={() => setEditing(null)} />}
    </div>
  )
}

function RecurringForm({ data, store, write, initial, onClose }: Omit<Props, 'onBack'> & { initial: Recurring | null; onClose: () => void }) {
  const open = data.accounts.filter((a) => !a.archived)
  const [r, setR] = useState<Recurring>(() => initial ?? {
    id: crypto.randomUUID(), type: 'expense', amount: 0, account_id: open[0]?.id ?? '', to_account_id: null, category_id: null,
    fund_id: null, fund_withdraw: false, merchant: '', frequency: 'monthly', next_date: manilaNow().date, anchor_day: 1, active: true,
  })
  const [amount, setAmount] = useState(initial ? toInput(initial.amount) : '')
  const { error, setError, busy, run } = useSave()
  const set = (p: Partial<Recurring>) => { setR((x) => ({ ...x, ...p })); setError('') }

  function submit(e: FormEvent) {
    e.preventDefault()
    const v = evaluateAmount(amount)
    if (!v || v <= 0) return setError('Enter an amount.')
    if (!r.account_id) return setError('Choose an account.')
    if (r.type === 'transfer' && (!r.to_account_id || r.to_account_id === r.account_id)) return setError('Choose two different accounts.')
    if (!r.next_date) return setError('Choose the next date.')
    // Keep the original day of month unless the date was changed.
    const anchor = initial && initial.next_date === r.next_date ? initial.anchor_day : Number(r.next_date.slice(8))
    run(() => write(() => store.put('recurring', [{
      ...r, amount: v, anchor_day: anchor, merchant: r.merchant.trim(),
      to_account_id: r.type === 'transfer' ? r.to_account_id : null,
      category_id: r.type === 'transfer' ? null : r.category_id,
      fund_id: r.type === 'income' ? null : r.fund_id,
    }])), onClose)
  }

  const cats = data.categories.filter((c) => c.kind === r.type).sort((a, b) => a.sort_order - b.sort_order)
  return (
    <Sheet title={initial ? 'Edit recurring' : 'New recurring'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-3 gap-2">
          {(['expense', 'income', 'transfer'] as const).map((t) => (
            <button type="button" key={t} className={`${r.type === t ? 'btn-primary' : 'btn'} capitalize`} onClick={() => set({ type: t, category_id: null, fund_id: null })}>{t}</button>
          ))}
        </div>
        <label className="block"><span className="label">Name</span>
          <input className="field" value={r.merchant} placeholder="e.g. Internet bill" onChange={(e) => set({ merchant: e.target.value })} /></label>
        <label className="block"><span className="label">Amount (₱)</span>
          <input className="field" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label className="block"><span className="label">{r.type === 'transfer' ? 'From' : 'Account'}</span>
          <select className="field" value={r.account_id} onChange={(e) => set({ account_id: e.target.value })}>
            {open.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select></label>
        {r.type === 'transfer' ? (
          <label className="block"><span className="label">To</span>
            <select className="field" value={r.to_account_id ?? ''} onChange={(e) => set({ to_account_id: e.target.value })}>
              <option value="">Choose…</option>
              {open.filter((a) => a.id !== r.account_id).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select></label>
        ) : (
          <label className="block"><span className="label">Category</span>
            <select className="field" value={r.category_id ?? ''} onChange={(e) => set({ category_id: e.target.value || null })}>
              <option value="">Uncategorized</option>
              {cats.filter((c) => !c.parent_id).flatMap((p) => [p, ...cats.filter((c) => c.parent_id === p.id)])
                .map((c) => <option key={c.id} value={c.id}>{c.parent_id ? '— ' : ''}{c.name}</option>)}
            </select></label>
        )}
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className="label">Repeats</span>
            <select className="field" value={r.frequency} onChange={(e) => set({ frequency: e.target.value as Frequency })}>
              <option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option>
            </select></label>
          <label className="block"><span className="label">Next date</span>
            <input type="date" className="field" value={r.next_date} onChange={(e) => set({ next_date: e.target.value })} /></label>
        </div>
        <label className="flex min-h-11 items-center justify-between"><span>Active</span>
          <input type="checkbox" className="size-6 accent-(--accent)" checked={r.active} onChange={(e) => set({ active: e.target.checked })} /></label>
        {error && <p role="alert" className="text-neg">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>Save</button>
        {initial && <ConfirmButton label="Delete" confirmLabel="Tap again to delete" disabled={busy}
          onConfirm={() => run(() => write(() => store.remove('recurring', r.id)), onClose)} />}
      </form>
    </Sheet>
  )
}

import { Plus, Settings2 } from 'lucide-react'
import type { Account, Data } from '../lib/types'
import { balances, isDebt, totals } from '../lib/finance'
import { Money } from '../ui/kit'
import { ACCOUNT_TYPES } from '../ui/AccountForm'

interface Props { data: Data; onEdit: (a: Account | null) => void; onHistory: (a: Account) => void }

export function Accounts({ data, onEdit, onHistory }: Props) {
  const bal = balances(data.accounts, data.transactions)
  const open = data.accounts.filter((a) => !a.archived).sort((a, b) => a.name.localeCompare(b.name))
  const archived = data.accounts.filter((a) => a.archived)
  const card = (a: Account) => (
    <div key={a.id} className="card flex items-center gap-2 !p-2">
      <button className="flex min-h-14 min-w-0 flex-1 items-center gap-3 text-left" onClick={() => onHistory(a)}>
        <span className="h-10 w-1.5 shrink-0 rounded-full" style={{ background: a.color }} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{a.name}</span>
          <span className="block truncate text-sm text-muted">{[a.institution, ACCOUNT_TYPES[a.type], a.owner_label].filter(Boolean).join(' · ')}</span>
        </span>
        <span className="text-right">
          <Money value={isDebt(a) ? -(bal.get(a.id) ?? 0) : bal.get(a.id) ?? 0} className="font-semibold" />
          {isDebt(a) && <span className="block text-xs text-muted">owed</span>}
        </span>
      </button>
      <button className="icon-btn text-muted" onClick={() => onEdit(a)} aria-label={`Edit ${a.name}`}><Settings2 size={18} /></button>
    </div>
  )
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">Accounts</h1>
      <p className="text-muted">Total assets <Money value={totals(data.accounts, data.transactions).assets} className="font-semibold text-ink" /></p>
      {open.filter((a) => !isDebt(a)).map(card)}
      {open.some(isDebt) && <>
        <p className="pt-2 text-muted">Total owed <Money value={totals(data.accounts, data.transactions).liabilities} className="font-semibold text-ink" /></p>
        {open.filter(isDebt).map(card)}
      </>}
      <button className="btn w-full" onClick={() => onEdit(null)}><Plus size={18} /> Add account</button>
      {!!archived.length && <details><summary className="min-h-11 text-muted">Archived ({archived.length})</summary><div className="space-y-3">{archived.map(card)}</div></details>}
    </div>
  )
}

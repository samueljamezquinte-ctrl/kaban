import { useState, type FormEvent } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Copy, Pencil } from 'lucide-react'
import type { Budget, Category, Data } from '../lib/types'
import type { Store } from '../data/store'
import { alertLevel, budgetFor, budgetLine, stepPeriod, type BudgetLine, type Period } from '../lib/planning'
import { evaluateAmount, toInput } from '../lib/money'
import { formatDate, manilaNow, monthLabel, weekStart } from '../lib/dates'
import { Bar, ConfirmButton, Money, ScreenHeader, Sheet, useSave } from '../ui/kit'

export const periodLabel = (p: Period, start: string) => (p === 'monthly' ? monthLabel(start.slice(0, 7)) : `Week of ${formatDate(start)}`)

interface Props {
  data: Data
  store: Store
  write: (work: () => Promise<void>) => Promise<void>
  thresholds: number[]
  setThresholds: (t: number[]) => void
  onBack: () => void
}

export function Budgets({ data, store, write, thresholds, setThresholds, onBack }: Props) {
  const today = manilaNow().date
  const [period, setPeriod] = useState<Period>('monthly')
  const [start, setStart] = useState(`${today.slice(0, 7)}-01`)
  const [open, setOpen] = useState('')
  const [editing, setEditing] = useState<Category | null>(null)
  const [alerts, setAlerts] = useState(thresholds.join(', '))
  const { error, run, busy } = useSave()
  const choose = (p: Period) => { setPeriod(p); setStart(p === 'monthly' ? `${today.slice(0, 7)}-01` : weekStart(today)) }
  const cats = data.categories.filter((c) => c.kind === 'expense').sort((a, b) => a.sort_order - b.sort_order)
  const parents = cats.filter((c) => !c.parent_id)

  const previous = stepPeriod(period, start, -1)
  const copies: Budget[] = cats.flatMap((c) => {
    const before = budgetFor(data.budgets, c.id, period, previous)
    return before?.amount && !budgetFor(data.budgets, c.id, period, start)
      ? [{ ...before, id: crypto.randomUUID(), start_date: start }] : []
  })

  const figures = (l: BudgetLine) => l.set ? (
    <>
      <Bar percent={l.percent} warn={alertLevel(l, thresholds) !== null} />
      <span className="mt-1 flex flex-wrap justify-between gap-x-2 text-sm text-muted">
        <span><Money value={l.spent} /> of <Money value={l.budget + l.carried} /> · {l.percent}%</span>
        <span className={l.remaining < 0 ? 'text-neg' : ''}>{l.remaining < 0 ? 'Over by ' : 'Left '}<Money value={Math.abs(l.remaining)} /></span>
      </span>
      {l.carried > 0 && <span className="block text-xs text-muted">Includes <Money value={l.carried} /> rolled over</span>}
    </>
  ) : <span className="block text-sm text-muted">No budget{l.spent > 0 && <> · spent <Money value={l.spent} /></>}</span>

  const row = (c: Category, child: boolean) => (
    <div className="flex items-start gap-1">
      <button className="min-h-12 min-w-0 flex-1 py-2 text-left" aria-expanded={child ? undefined : open === c.id}
        onClick={() => (child ? setEditing(c) : setOpen(open === c.id ? '' : c.id))}>
        <span className="flex items-center gap-1 font-medium">{c.name}{!child && <ChevronDown size={14} className={open === c.id ? 'rotate-180' : ''} />}</span>
        {figures(budgetLine(data, c.id, period, start))}
      </button>
      <button className="icon-btn text-muted" aria-label={`Set budget for ${c.name}`} onClick={() => setEditing(c)}><Pencil size={16} /></button>
    </div>
  )

  return (
    <div className="space-y-3">
      <ScreenHeader title="Budgets" onBack={onBack} />
      <div className="grid grid-cols-2 gap-2">
        {(['monthly', 'weekly'] as const).map((p) => (
          <button key={p} className={`${period === p ? 'btn-primary' : 'btn'} capitalize`} onClick={() => choose(p)}>{p}</button>
        ))}
      </div>
      <div className="flex items-center justify-between">
        <button className="icon-btn" aria-label="Previous period" onClick={() => setStart(previous)}><ChevronLeft /></button>
        <h2 className="font-semibold">{periodLabel(period, start)}</h2>
        <button className="icon-btn" aria-label="Next period" onClick={() => setStart(stepPeriod(period, start, 1))}><ChevronRight /></button>
      </div>
      {!!copies.length && <button className="btn w-full" disabled={busy} onClick={() => run(() => write(() => store.put('budgets', copies)))}><Copy size={18} /> Copy previous budgets ({copies.length})</button>}
      {error && <p role="alert" className="text-neg">{error}</p>}
      {parents.map((p) => (
        <div key={p.id} className="card !p-3">
          {row(p, false)}
          {open === p.id && <div className="mt-2 ml-2 border-l border-line pl-3">
            {cats.filter((c) => c.parent_id === p.id).map((c) => <div key={c.id}>{row(c, true)}</div>)}
          </div>}
        </div>
      ))}
      <label className="card block"><span className="label">Alert me at these percentages</span>
        <input className="field" inputMode="decimal" value={alerts} onChange={(e) => setAlerts(e.target.value)}
          onBlur={() => {
            const list = [...new Set(alerts.split(/[,\s]+/).map(Number).filter((n) => Number.isInteger(n) && n > 0 && n <= 200))].sort((a, b) => a - b)
            if (list.length) setThresholds(list)
            setAlerts((list.length ? list : thresholds).join(', '))
          }} /></label>
      {editing && <BudgetForm data={data} category={editing} period={period} start={start} store={store} write={write} onClose={() => setEditing(null)} />}
    </div>
  )
}

function BudgetForm({ data, category, period, start, store, write, onClose }:
  { data: Data; category: Category; period: Period; start: string; store: Store; write: Props['write']; onClose: () => void }) {
  const current = budgetFor(data.budgets, category.id, period, start)
  const exact = current?.start_date === start ? current : null
  const [amount, setAmount] = useState(current?.amount ? toInput(current.amount) : '')
  const [recurring, setRecurring] = useState(current?.recurring ?? true)
  const [rollover, setRollover] = useState(current?.rollover ?? false)
  const [id] = useState(() => exact?.id ?? crypto.randomUUID())
  const { error, setError, busy, run } = useSave()
  const save = (value: number, repeats: boolean) => run(() => write(() => store.put('budgets',
    [{ id, category_id: category.id, period, start_date: start, amount: value, recurring: repeats, rollover }])), onClose)

  function submit(e: FormEvent) {
    e.preventDefault()
    const v = evaluateAmount(amount)
    if (v === null || v < 0) return setError('Enter an amount.')
    save(v, recurring)
  }

  return (
    <Sheet title={`${category.name} budget`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <label className="block"><span className="label">{periodLabel(period, start)} (₱)</span>
          <input className="field" inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label className="flex min-h-11 items-center justify-between gap-3"><span>Repeat every {period === 'monthly' ? 'month' : 'week'} from here</span>
          <input type="checkbox" className="size-6 accent-(--accent)" checked={recurring} onChange={(e) => setRecurring(e.target.checked)} /></label>
        <label className="flex min-h-11 items-center justify-between gap-3"><span>Roll unused money into the next one</span>
          <input type="checkbox" className="size-6 accent-(--accent)" checked={rollover} onChange={(e) => setRollover(e.target.checked)} /></label>
        {error && <p role="alert" className="text-neg">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>Save budget</button>
        {!!current?.amount && <ConfirmButton label={recurring ? 'Remove from here onward' : 'Remove'} confirmLabel="Tap again to remove" disabled={busy}
          onConfirm={() => save(0, current.recurring)} />}
        <div className="card">
          <p className="font-medium">History</p>
          {[0, 1, 2, 3, 4, 5].map((n) => {
            const s = stepPeriod(period, start, -n)
            const l = budgetLine(data, category.id, period, s)
            return (
              <p key={s} className="flex flex-wrap justify-between gap-x-2 py-1 text-sm">
                <span>{periodLabel(period, s)}</span>
                <span><Money value={l.spent} /> {l.set ? <>of <Money value={l.budget + l.carried} /></> : <span className="text-muted">(no budget)</span>}</span>
              </p>
            )
          })}
        </div>
      </form>
    </Sheet>
  )
}

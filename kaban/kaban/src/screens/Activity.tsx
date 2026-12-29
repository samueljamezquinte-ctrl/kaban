import { useState } from 'react'
import { CalendarDays, List, Search, SlidersHorizontal } from 'lucide-react'
import type { Data, Transaction } from '../lib/types'
import { daysInMonth, formatDate, manilaNow, weekdayOfFirst } from '../lib/dates'
import { evaluateAmount } from '../lib/money'
import { monthSummary } from '../lib/finance'
import { Money, MonthSwitcher, TxRow } from '../ui/kit'

export interface Filters { q: string; type: string; account: string; category: string; from: string; to: string; min: string; max: string }
export const NO_FILTERS: Filters = { q: '', type: '', account: '', category: '', from: '', to: '', min: '', max: '' }

export function filterTransactions(data: Data, f: Filters): Transaction[] {
  const byId = new Map(data.categories.map((c) => [c.id, c]))
  const min = evaluateAmount(f.min), max = evaluateAmount(f.max)
  const q = f.q.trim().toLowerCase()
  return data.transactions.filter((t) => {
    const cat = t.category_id ? byId.get(t.category_id) : undefined
    if (f.type && t.type !== f.type) return false
    if (f.account && t.account_id !== f.account && t.to_account_id !== f.account) return false
    if (f.category && cat?.id !== f.category && cat?.parent_id !== f.category) return false
    if (f.from && t.date < f.from) return false
    if (f.to && t.date > f.to) return false
    if (min !== null && Math.abs(t.amount) < min) return false
    if (max !== null && Math.abs(t.amount) > max) return false
    return !q || [t.merchant, t.description, t.notes, cat?.name, ...t.tags].join(' ').toLowerCase().includes(q)
  })
}

interface Props { data: Data; filters: Filters; setFilters: (f: Filters) => void; openTx: (t: Transaction) => void }

export function Activity({ data, filters, setFilters, openTx }: Props) {
  const [month, setMonth] = useState(manilaNow().date.slice(0, 7))
  const [view, setView] = useState<'list' | 'calendar'>('list')
  const [day, setDay] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const set = (p: Partial<Filters>) => setFilters({ ...filters, ...p })
  const active = Object.values(filters).some(Boolean)
  const matches = filterTransactions(data, filters)
  // Searching or filtering looks across all months.
  const scoped = active ? matches : matches.filter((t) => t.date.startsWith(month))
  const shown = (view === 'calendar' && day ? scoped.filter((t) => t.date === day) : scoped)
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))
  const days = [...new Set(shown.map((t) => t.date))]
  const summary = monthSummary(data.transactions, month)
  const spentOn = (d: string) => data.transactions.some((t) => t.date === d)

  return (
    <div className="space-y-3">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Activity</h1>
        <button className="icon-btn" aria-label={view === 'list' ? 'Calendar view' : 'List view'}
          onClick={() => { setView(view === 'list' ? 'calendar' : 'list'); setFilters(NO_FILTERS); setDay('') }}>
          {view === 'list' ? <CalendarDays /> : <List />}
        </button>
      </header>

      {view === 'list' && (
        <div className="flex gap-2">
          <label className="relative min-w-0 flex-1">
            <Search size={18} className="absolute top-3.5 left-3 text-muted" />
            <input className="field !pl-10" type="search" placeholder="Search merchant, notes, tags" aria-label="Search"
              value={filters.q} onChange={(e) => set({ q: e.target.value })} />
          </label>
          <button className="btn" aria-label="Filters" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>
            <SlidersHorizontal size={18} />
          </button>
        </div>
      )}

      {view === 'list' && showFilters && (
        <div className="card grid grid-cols-2 gap-3">
          <label><span className="label">Type</span>
            <select className="field" value={filters.type} onChange={(e) => set({ type: e.target.value })}>
              <option value="">All</option>
              {['expense', 'income', 'transfer', 'adjustment'].map((x) => <option key={x}>{x}</option>)}
            </select></label>
          <label><span className="label">Account</span>
            <select className="field" value={filters.account} onChange={(e) => set({ account: e.target.value })}>
              <option value="">All</option>
              {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select></label>
          <label className="col-span-2"><span className="label">Category</span>
            <select className="field" value={filters.category} onChange={(e) => set({ category: e.target.value })}>
              <option value="">All</option>
              {data.categories.filter((c) => !c.parent_id).flatMap((p) => [p, ...data.categories.filter((c) => c.parent_id === p.id)])
                .map((c) => <option key={c.id} value={c.id}>{c.parent_id ? '— ' : ''}{c.name}</option>)}
            </select></label>
          <label><span className="label">From date</span><input type="date" className="field" value={filters.from} onChange={(e) => set({ from: e.target.value })} /></label>
          <label><span className="label">To date</span><input type="date" className="field" value={filters.to} onChange={(e) => set({ to: e.target.value })} /></label>
          <label><span className="label">Min ₱</span><input className="field" inputMode="decimal" value={filters.min} onChange={(e) => set({ min: e.target.value })} /></label>
          <label><span className="label">Max ₱</span><input className="field" inputMode="decimal" value={filters.max} onChange={(e) => set({ max: e.target.value })} /></label>
        </div>
      )}

      {active ? (
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted">{shown.length} result{shown.length === 1 ? '' : 's'} across all dates</p>
          <button className="min-h-11 text-sm text-accent" onClick={() => setFilters(NO_FILTERS)}>Clear</button>
        </div>
      ) : (
        <>
          <MonthSwitcher month={month} onChange={(m) => { setMonth(m); setDay('') }} />
          <p className="flex justify-center gap-4 text-sm text-muted">
            <span>In <Money value={summary.income} /></span><span>Out <Money value={summary.expense} /></span>
          </p>
        </>
      )}

      {view === 'calendar' && (
        <div className="card grid grid-cols-7 gap-1 text-center">
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <span key={i} className="text-xs text-muted">{d}</span>)}
          {Array.from({ length: weekdayOfFirst(month) }, (_, i) => <span key={`b${i}`} />)}
          {Array.from({ length: daysInMonth(month) }, (_, i) => {
            const d = `${month}-${String(i + 1).padStart(2, '0')}`
            return (
              <button key={d} onClick={() => setDay(day === d ? '' : d)} aria-label={formatDate(d)} aria-pressed={day === d}
                className={`flex min-h-11 flex-col items-center justify-center rounded-lg ${day === d ? 'bg-accent text-onaccent' : ''}`}>
                {i + 1}<span className={`size-1.5 rounded-full ${spentOn(d) ? (day === d ? 'bg-onaccent' : 'bg-accent') : ''}`} />
              </button>
            )
          })}
        </div>
      )}

      {!shown.length && <p className="py-8 text-center text-muted">No transactions to show.</p>}
      {days.map((d) => (
        <section key={d} className="card !py-2">
          <h3 className="pt-2 text-sm font-medium text-muted">{formatDate(d)}</h3>
          {shown.filter((t) => t.date === d).map((t) => <TxRow key={t.id} tx={t} data={data} onClick={() => openTx(t)} />)}
        </section>
      ))}
    </div>
  )
}

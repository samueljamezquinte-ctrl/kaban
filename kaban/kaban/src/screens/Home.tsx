import { useState } from 'react'
import { ChevronDown, Eye, EyeOff } from 'lucide-react'
import type { Data, Transaction } from '../lib/types'
import { monthSummary, spendingByParent, totals } from '../lib/finance'
import { manilaNow, monthLabel, shiftMonth } from '../lib/dates'
import { formatPeso } from '../lib/money'
import { Money, MonthSwitcher, TxRow } from '../ui/kit'

interface Props {
  data: Data
  hidden: boolean
  toggleHidden: () => void
  openTx: (t: Transaction) => void
  goAccounts: () => void
  goActivity: () => void
}

export function Home({ data, hidden, toggleHidden, openTx, goAccounts, goActivity }: Props) {
  const current = manilaNow().date.slice(0, 7)
  const [month, setMonth] = useState(current)
  const [openCat, setOpenCat] = useState<string | null | undefined>()
  const t = totals(data.accounts, data.transactions)
  const s = monthSummary(data.transactions, month)
  const prev = monthSummary(data.transactions, shiftMonth(month, -1))
  const spending = spendingByParent(data.transactions, data.categories, month)
  const recent = [...data.transactions].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)).slice(0, 5)

  const insights: string[] = []
  if (prev.expense > 0 && s.expense > 0) {
    const diff = s.expense - prev.expense
    if (diff !== 0) {
      const pct = Math.round((Math.abs(diff) * 100) / prev.expense)
      insights.push(`Spending is ${hidden ? '' : formatPeso(Math.abs(diff)) + ' '}(${pct}%) ${diff > 0 ? 'higher' : 'lower'} than in ${monthLabel(shiftMonth(month, -1))}${month === current ? ' (this month is still in progress)' : ''}.`)
    }
  }
  if (spending[0]) insights.push(`${spending[0].name} is the largest category at ${Math.round((spending[0].total * 100) / s.expense)}% of spending.`)

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Kaban</h1>
        <button className="icon-btn" onClick={toggleHidden} aria-label={hidden ? 'Show balances' : 'Hide balances'}>
          {hidden ? <EyeOff /> : <Eye />}
        </button>
      </header>

      <button onClick={goAccounts} className="block w-full rounded-3xl bg-accent p-5 text-left text-onaccent">
        <span className="text-sm opacity-80">Total cash and bank balances</span>
        <Money value={t.cash} className="mt-1 block text-4xl font-bold" />
        <span className="mt-4 grid grid-cols-2 gap-y-2 text-sm">
          <span><span className="block opacity-80">Net worth</span><Money value={t.netWorth} className="font-semibold" /></span>
          <span><span className="block opacity-80">Investments</span><Money value={t.investments} className="font-semibold" /></span>
          <span><span className="block opacity-80">Total assets</span><Money value={t.assets} className="font-semibold" /></span>
          <span><span className="block opacity-80">Liabilities</span><Money value={t.liabilities} className="font-semibold" /></span>
        </span>
        <span className="mt-3 block text-xs opacity-80">Credit cards and loans aren't tracked yet, so they are not subtracted.</span>
      </button>

      <MonthSwitcher month={month} onChange={setMonth} />
      <section className="grid grid-cols-2 gap-3">
        <div className="card"><p className="text-sm text-muted">Income</p><Money value={s.income} className="text-lg font-semibold text-accent" /></div>
        <div className="card"><p className="text-sm text-muted">Expenses</p><Money value={s.expense} className="text-lg font-semibold" /></div>
        <div className="card"><p className="text-sm text-muted">Cash flow</p><Money value={s.cashFlow} sign className={`text-lg font-semibold ${s.cashFlow < 0 ? 'text-neg' : ''}`} /></div>
        <div className="card"><p className="text-sm text-muted">Savings rate</p><span className="text-lg font-semibold">{s.savingsRate === null ? '—' : `${s.savingsRate}%`}</span></div>
      </section>

      <section className="card">
        <h2 className="mb-1 font-semibold">Where it went</h2>
        {!spending.length && <p className="text-sm text-muted">No expenses recorded this month.</p>}
        {spending.map((c) => (
          <div key={c.id ?? 'none'}>
            <button className="block min-h-12 w-full py-2 text-left" aria-expanded={openCat === c.id}
              onClick={() => setOpenCat(openCat === c.id ? undefined : c.id)}>
              <span className="flex justify-between gap-2">
                <span className="flex items-center gap-1">{c.name}<ChevronDown size={14} className={openCat === c.id ? 'rotate-180' : ''} /></span>
                <Money value={c.total} className="font-medium" />
              </span>
              <span className="mt-1 block h-1.5 rounded-full bg-soft">
                <span className="block h-full rounded-full bg-accent" style={{ width: `${(c.total * 100) / s.expense}%` }} />
              </span>
            </button>
            {openCat === c.id && c.children.map((k) => (
              <p key={k.id ?? 'none'} className="flex justify-between py-1 pl-4 text-sm text-muted"><span>{k.name}</span><Money value={k.total} /></p>
            ))}
          </div>
        ))}
      </section>

      {!!insights.length && (
        <section className="card">
          <h2 className="mb-1 font-semibold">Insights</h2>
          {insights.map((i) => <p key={i} className="py-1 text-sm">{i}</p>)}
        </section>
      )}

      <section className="card">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Recent</h2>
          <button className="min-h-11 text-sm text-accent" onClick={goActivity}>See all</button>
        </div>
        {!recent.length && <p className="text-sm text-muted">Nothing yet. Tap + to add your first transaction.</p>}
        {recent.map((x) => <TxRow key={x.id} tx={x} data={data} onClick={() => openTx(x)} />)}
      </section>
    </div>
  )
}

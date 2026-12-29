import { useState, type ReactNode } from 'react'
import { ChevronDown, Eye, EyeOff } from 'lucide-react'
import type { Data, Transaction } from '../lib/types'
import { monthSummary, spendingByParent, totals } from '../lib/finance'
import { manilaNow, monthLabel, shiftMonth } from '../lib/dates'
import { formatPeso } from '../lib/money'
import { cardSummary } from '../lib/cards'
import { alertLevel, availableToSpend, budgetLine, fundBalance, investmentContributions, savingsContributions } from '../lib/planning'
import { Bar, Money, MonthSwitcher, Sheet, TxRow } from '../ui/kit'

interface Props {
  data: Data
  hidden: boolean
  toggleHidden: () => void
  openTx: (t: Transaction) => void
  goAccounts: () => void
  goActivity: () => void
  goBudgets: () => void
  goGoals: () => void
  thresholds: number[]
  upcoming: ReactNode
}

export function Home({ data, hidden, toggleHidden, openTx, goAccounts, goActivity, goBudgets, goGoals, thresholds, upcoming }: Props) {
  const current = manilaNow().date.slice(0, 7)
  const [month, setMonth] = useState(current)
  const [openCat, setOpenCat] = useState<string | null | undefined>()
  const t = totals(data.accounts, data.transactions)
  const s = monthSummary(data.transactions, month)
  const prev = monthSummary(data.transactions, shiftMonth(month, -1))
  const spending = spendingByParent(data.transactions, data.categories, month)
  const recent = [...data.transactions].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)).slice(0, 5)

  const today = manilaNow().date
  const spend = availableToSpend(data, today)
  const [explain, setExplain] = useState(false)
  const budgets = data.categories.filter((c) => c.kind === 'expense' && !c.parent_id).sort((a, b) => a.sort_order - b.sort_order)
    .map((c) => ({ c, l: budgetLine(data, c.id, 'monthly', `${month}-01`) })).filter((x) => x.l.set)
  const funds = data.funds.filter((f) => f.status !== 'archived')

  const insights: string[] = []
  for (const card of data.accounts.filter((a) => a.type === 'credit' && !a.archived)) {
    const c = cardSummary(data, card, today)
    if (c.state === 'overdue') insights.push(`${card.name} has a payment past its due date.`)
    else if (c.state === 'due' && c.daysLeft <= 7) insights.push(`${card.name} payment is due ${c.daysLeft === 0 ? 'today' : `in ${c.daysLeft} day${c.daysLeft === 1 ? '' : 's'}`}.`)
  }
  for (const { c, l } of budgets) {
    if (alertLevel(l, thresholds) !== null) insights.push(`${c.name} has used ${l.percent}% of its budget.`)
  }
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

      <div className="rounded-3xl bg-accent p-5 text-onaccent">
        <button className="block min-h-11 w-full text-left" onClick={() => setExplain(true)}>
          <span className="text-sm opacity-80">Available to Spend · tap for details</span>
          <Money value={spend.available} className="mt-1 block text-4xl font-bold" />
        </button>
        <button onClick={goAccounts} className="mt-4 grid w-full grid-cols-2 gap-y-2 text-left text-sm">
          <span><span className="block opacity-80">Cash and bank</span><Money value={t.cash} className="font-semibold" /></span>
          <span><span className="block opacity-80">Set aside</span><Money value={spend.setAside} className="font-semibold" /></span>
          <span><span className="block opacity-80">Investments</span><Money value={t.investments} className="font-semibold" /></span>
          <span><span className="block opacity-80">Total assets</span><Money value={t.assets} className="font-semibold" /></span>
          <span><span className="block opacity-80">Card balances</span><Money value={t.cards} className="font-semibold" /></span>
          <span><span className="block opacity-80">Loans</span><Money value={t.loans} className="font-semibold" /></span>
          <span><span className="block opacity-80">Net worth</span><Money value={t.netWorth} className="font-semibold" /></span>
        </button>
      </div>
      {explain && (
        <Sheet title="Available to Spend" onClose={() => setExplain(false)}>
          <div className="card space-y-2">
            {([['Cash and bank balances', spend.cash], ['Set aside in goals and funds', -spend.setAside], ['Bills still due this month', -spend.bills],
              ['Investment transfers still due', -spend.investing], ['Planned contributions not yet made', -spend.planned], ['Card balances to pay', -spend.cards]] as const).map(([label, v]) => (
              <p key={label} className="flex justify-between gap-2"><span>{label}</span><Money value={v} /></p>
            ))}
            <p className="flex justify-between gap-2 border-t border-line pt-2 font-semibold"><span>Available to Spend</span><Money value={spend.available} /></p>
          </div>
          <p className="mt-3 text-sm text-muted">Budgets are limits, so they aren't subtracted. Installment months not billed yet are not subtracted.</p>
        </Sheet>
      )}

      <MonthSwitcher month={month} onChange={setMonth} />
      <section className="grid grid-cols-2 gap-3">
        <div className="card"><p className="text-sm text-muted">Income</p><Money value={s.income} className="text-lg font-semibold text-accent" /></div>
        <div className="card"><p className="text-sm text-muted">Expenses</p><Money value={s.expense} className="text-lg font-semibold" /></div>
        <div className="card"><p className="text-sm text-muted">Cash flow</p><Money value={s.cashFlow} sign className={`text-lg font-semibold ${s.cashFlow < 0 ? 'text-neg' : ''}`} /></div>
        <div className="card"><p className="text-sm text-muted">Savings rate</p><span className="text-lg font-semibold">{s.savingsRate === null ? '—' : `${s.savingsRate}%`}</span></div>
        <div className="card"><p className="text-sm text-muted">Put into savings</p><Money value={savingsContributions(data, month)} className="text-lg font-semibold" /></div>
        <div className="card"><p className="text-sm text-muted">Invested</p><Money value={investmentContributions(data, month)} className="text-lg font-semibold" /></div>
      </section>

      <section className="card">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Budgets</h2>
          <button className="min-h-11 text-sm text-accent" onClick={goBudgets}>{budgets.length ? 'See all' : 'Set budgets'}</button>
        </div>
        {budgets.map(({ c, l }) => (
          <button key={c.id} className="block w-full py-2 text-left" onClick={goBudgets}>
            <span className="flex justify-between gap-2"><span>{c.name}</span><span className="text-sm text-muted">{l.percent}%</span></span>
            <Bar percent={l.percent} warn={alertLevel(l, thresholds) !== null} />
            <span className="flex justify-between gap-2 text-sm text-muted">
              <span><Money value={l.spent} /> of <Money value={l.budget + l.carried} /></span>
              <span>{l.remaining < 0 ? 'Over ' : 'Left '}<Money value={Math.abs(l.remaining)} /></span>
            </span>
          </button>
        ))}
      </section>

      {upcoming}

      {!!funds.length && (
        <section className="card">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Goals and funds</h2>
            <button className="min-h-11 text-sm text-accent" onClick={goGoals}>See all</button>
          </div>
          {funds.slice(0, 4).map((f) => {
            const pct = Math.floor((Math.max(0, fundBalance(data, f.id)) * 100) / f.target_amount)
            return (
              <button key={f.id} className="block w-full py-2 text-left" onClick={goGoals}>
                <span className="flex justify-between gap-2"><span className="truncate">{f.name}</span><span className="text-sm text-muted">{pct}%</span></span>
                <Bar percent={pct} />
              </button>
            )
          })}
        </section>
      )}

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

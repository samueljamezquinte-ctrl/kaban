// Plain statements about the recorded figures. No advice and no judgement.
import type { Data } from './types'
import { monthSummary, spendingByParent } from './finance'
import { daysInMonth, monthLabel, shiftMonth } from './dates'
import { alertLevel, budgetLine, fundBalance } from './planning'
import { cardSummary } from './cards'

export function insights(data: Data, today: string, thresholds: number[], money: (centavos: number) => string): string[] {
  const out: string[] = []
  const month = today.slice(0, 7), last = shiftMonth(month, -1), before = shiftMonth(month, -2)

  for (const card of data.accounts.filter((a) => a.type === 'credit' && !a.archived)) {
    const c = cardSummary(data, card, today)
    if (c.state === 'overdue') out.push(`${card.name} has a payment past its due date.`)
    else if (c.state === 'due' && c.daysLeft <= 7) out.push(`${card.name} payment is due ${c.daysLeft === 0 ? 'today' : `in ${c.daysLeft} day${c.daysLeft === 1 ? '' : 's'}`}.`)
  }
  for (const c of data.categories.filter((x) => x.kind === 'expense' && !x.parent_id)) {
    const l = budgetLine(data, c.id, 'monthly', `${month}-01`)
    if (l.set && alertLevel(l, thresholds) !== null) out.push(`${c.name} has used ${l.percent}% of its budget.`)
  }

  // Compare the same number of days, so a month in progress isn't set against a full one.
  const day = Number(today.slice(8))
  const lastEnd = day >= daysInMonth(month) ? 31 : day
  const slice = (m: string, end: number) => data.transactions.filter((t) => t.date.startsWith(m) && Number(t.date.slice(8)) <= end)
  const now = slice(month, day), then = slice(last, lastEnd)
  const a = monthSummary(now, month).expense, b = monthSummary(then, last).expense
  if (a > 0 && b > 0 && a !== b) {
    out.push(`Spending so far is ${Math.round((Math.abs(a - b) * 100) / b)}% (${money(Math.abs(a - b))}) ${a > b ? 'higher' : 'lower'} than at this point in ${monthLabel(last)}.`)
    const x = spendingByParent(now, data.categories, month), y = spendingByParent(then, data.categories, last)
    const names = [...new Set([...x, ...y].map((c) => c.name))]
    const moved = names.map((n) => ({ n, d: (x.find((c) => c.name === n)?.total ?? 0) - (y.find((c) => c.name === n)?.total ?? 0) }))
      .sort((p, q) => Math.abs(q.d) - Math.abs(p.d))[0]
    if (moved?.d) out.push(`${moved.n} spending ${moved.d > 0 ? 'increased' : 'decreased'} by ${money(Math.abs(moved.d))} over the same days.`)
  }

  const r1 = monthSummary(data.transactions, last).savingsRate, r0 = monthSummary(data.transactions, before).savingsRate
  if (r1 !== null && r0 !== null && r1 !== r0)
    out.push(`Savings rate ${r1 > r0 ? 'improved' : 'fell'} by ${Math.abs(r1 - r0)} percentage point${Math.abs(r1 - r0) === 1 ? '' : 's'} in ${monthLabel(last)}, to ${r1}%.`)

  const top = spendingByParent(data.transactions, data.categories, month)[0]
  const total = monthSummary(data.transactions, month).expense
  if (top && total > 0) out.push(`${top.name} is the largest category this month at ${Math.round((top.total * 100) / total)}% of spending.`)

  for (const f of data.funds.filter((x) => x.status === 'active' && x.target_amount > 0)) {
    if (fundBalance(data, f.id) >= f.target_amount) out.push(`${f.name} has reached its target.`)
  }
  return out
}

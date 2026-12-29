import type { Data } from './types'
import { monthSummary, spendingByParent, totals } from './finance'
import { investmentContributions, savingsContributions } from './planning'
import { shiftMonth } from './dates'

export function monthReport(data: Data, month: string) {
  const cards = new Set(data.accounts.filter((a) => a.type === 'credit').map((a) => a.id))
  return {
    month,
    ...monthSummary(data.transactions, month),
    saved: savingsContributions(data, month),
    invested: investmentContributions(data, month),
    cardSpend: data.transactions.filter((t) => t.type === 'expense' && cards.has(t.account_id) && t.date.startsWith(month))
      .reduce((s, t) => s + t.amount, 0),
    categories: spendingByParent(data.transactions, data.categories, month),
  }
}

/** Percentage change, or null when there is nothing to compare with. */
export const change = (from: number, to: number) => (from === 0 ? null : Math.round(((to - from) * 100) / Math.abs(from)))

/** Position at the end of a date (opening balances plus everything up to then). */
export const positionAt = (data: Data, date: string) => totals(data.accounts, data.transactions.filter((t) => t.date <= date))

/** Months from the first record to now, oldest first. */
export function activeMonths(data: Data, today: string): string[] {
  const dates = [...data.transactions.map((t) => t.date), ...data.fund_entries.map((e) => e.date)].sort()
  const last = today.slice(0, 7)
  let m = dates[0]?.slice(0, 7) ?? last
  const out: string[] = []
  for (; m <= last && out.length < 600; m = shiftMonth(m, 1)) out.push(m)
  return out
}

export function yearReport(data: Data, year: number, today: string) {
  const months = activeMonths(data, today).filter((m) => m.startsWith(String(year))).map((m) => monthReport(data, m))
  const sum = (k: 'income' | 'expense' | 'saved' | 'invested') => months.reduce((s, m) => s + m[k], 0)
  const income = sum('income'), expense = sum('expense')
  const cats = new Map<string, number>()
  for (const m of months) for (const c of m.categories) cats.set(c.name, (cats.get(c.name) ?? 0) + c.total)
  // The month still in progress would always look cheapest, so it is left out of the rankings.
  const complete = months.filter((m) => m.month < today.slice(0, 7))
  const ranked = [...complete].sort((a, b) => b.expense - a.expense)
  const end = `${year}-12-31` < today ? `${year}-12-31` : today
  const debtStart = positionAt(data, `${year - 1}-12-31`).liabilities
  const debtEnd = positionAt(data, end).liabilities
  return {
    year, months, income, expense,
    saved: sum('saved'), invested: sum('invested'),
    savingsRate: income > 0 ? Math.round(((income - expense) * 100) / income) : null,
    averageSpend: months.length ? Math.round(expense / months.length) : 0,
    categories: [...cats].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total),
    highestMonths: ranked.slice(0, 3),
    lowestMonths: [...ranked].reverse().slice(0, 3),
    debtStart, debtEnd, debtReduction: debtStart - debtEnd,
    netWorth: months.map((m) => ({ month: m.month, value: positionAt(data, `${m.month}-31`).netWorth })),
  }
}

/*
 * PLANNING RULES
 * - Funds (goals and sinking funds) are labels on money you already have. They never add to assets.
 * - Fund balance = set-aside entries + transfers into it − transfers or expenses paid out of it.
 * - A budget marked "repeats" applies to its period and every later one until changed.
 * - Rollover carries unused money forward. Overspending is not carried.
 * - Available to Spend = cash and bank balances
 *                        − money set aside in funds held in those accounts
 *                        − repeating expenses and loan payments still due this month (and overdue)
 *                        − repeating transfers out to investments still due this month
 *                        − card balances, except installment months not billed yet
 *                        − planned fund contributions not yet made this month
 *   Budgets are spending limits and are not subtracted.
 */
import type { Budget, Data, Fund, Recurring, Transaction } from './types'
import { addDays, daysInMonth, monthOf, monthsBetween, nextDate, shiftMonth } from './dates'
import { LIQUID_TYPES, totals } from './finance'
import { cardDebtToPay } from './cards'

// ---------- Funds ----------

function fundMovements(data: Data, fundId: string): { date: string; amount: number }[] {
  return [
    ...data.fund_entries.filter((e) => e.fund_id === fundId),
    ...data.transactions.filter((t) => t.fund_id === fundId).map((t) => ({
      date: t.date, amount: t.type === 'expense' || t.fund_withdraw ? -t.amount : t.amount,
    })),
  ]
}

export function fundBalance(data: Data, fundId: string): number {
  return fundMovements(data, fundId).reduce((s, m) => s + m.amount, 0)
}

export function contributedIn(data: Data, fundId: string, month: string): number {
  return fundMovements(data, fundId).filter((m) => monthOf(m.date) === month && m.amount > 0).reduce((s, m) => s + m.amount, 0)
}

/** Net money set aside (or released) across all funds in a month. */
export function savingsContributions(data: Data, month: string): number {
  return data.funds.flatMap((f) => fundMovements(data, f.id)).filter((m) => monthOf(m.date) === month).reduce((s, m) => s + m.amount, 0)
}

/** Net money transferred into investment accounts in a month. */
export function investmentContributions(data: Data, month: string): number {
  const inv = new Set(data.accounts.filter((a) => a.type === 'investment').map((a) => a.id))
  let total = 0
  for (const t of data.transactions) {
    if (t.type !== 'transfer' || monthOf(t.date) !== month) continue
    if (inv.has(t.to_account_id!) && !inv.has(t.account_id)) total += t.amount
    if (inv.has(t.account_id) && !inv.has(t.to_account_id!)) total -= t.amount
  }
  return total
}

/** (target − balance) ÷ whole months left (at least 1), rounded up to the centavo. */
export function requiredMonthly(target: number, balance: number, targetDate: string, today: string): number {
  const remaining = Math.max(0, target - balance)
  const months = Math.max(1, monthsBetween(monthOf(today), monthOf(targetDate)))
  return Math.ceil(remaining / months)
}

/** Month the target is reached at this monthly amount, or null if never. */
export function completionMonth(target: number, balance: number, monthly: number, today: string): string | null {
  if (balance >= target) return monthOf(today)
  if (monthly <= 0) return null
  const months = Math.ceil((target - balance) / monthly)
  return months > 1200 ? null : shiftMonth(monthOf(today), months)
}

// ---------- Budgets ----------

export type Period = Budget['period']
export const periodEnd = (period: Period, start: string) =>
  period === 'weekly' ? addDays(start, 6) : `${monthOf(start)}-${String(daysInMonth(monthOf(start))).padStart(2, '0')}`
export const stepPeriod = (period: Period, start: string, by: number) =>
  period === 'weekly' ? addDays(start, 7 * by) : `${shiftMonth(monthOf(start), by)}-01`

export function spentOn(data: Data, categoryId: string, period: Period, start: string): number {
  const ids = new Set(data.categories.filter((c) => c.id === categoryId || c.parent_id === categoryId).map((c) => c.id))
  const end = periodEnd(period, start)
  return data.transactions
    .filter((t) => t.type === 'expense' && t.category_id && ids.has(t.category_id) && t.date >= start && t.date <= end)
    .reduce((s, t) => s + t.amount, 0)
}

export function budgetFor(budgets: Budget[], categoryId: string, period: Period, start: string): Budget | null {
  let best: Budget | null = null
  for (const b of budgets) {
    if (b.category_id !== categoryId || b.period !== period) continue
    if (b.start_date === start) return b
    if (b.recurring && b.start_date < start && (!best || b.start_date > best.start_date)) best = b
  }
  return best
}

export interface BudgetLine { budget: number; carried: number; spent: number; remaining: number; percent: number; set: boolean }

const line = (budget: number, carried: number, spent: number, set: boolean): BudgetLine => {
  const total = budget + carried
  return { budget, carried, spent, set, remaining: total - spent, percent: total > 0 ? Math.floor((spent * 100) / total) : spent > 0 ? 100 : 0 }
}

/** One category's own budget for a period, including rolled-over money. */
function ownLine(data: Data, categoryId: string, period: Period, start: string): BudgetLine {
  const mine = data.budgets.filter((b) => b.category_id === categoryId && b.period === period && b.start_date <= start)
  const spent = spentOn(data, categoryId, period, start)
  const current = budgetFor(data.budgets, categoryId, period, start)
  if (!current || !current.amount) return line(0, 0, spent, false)
  let carried = 0
  if (current.rollover) {
    let p = mine.map((b) => b.start_date).sort()[0]
    for (let i = 0; p < start && i < 600; i++, p = stepPeriod(period, p, 1)) {
      const b = budgetFor(data.budgets, categoryId, period, p)
      carried = b?.rollover && b.amount ? Math.max(0, b.amount + carried - spentOn(data, categoryId, period, p)) : 0
    }
  }
  return line(current.amount, carried, spent, true)
}

/** A parent uses its own budget if it has one, otherwise the sum of its subcategory budgets. */
export function budgetLine(data: Data, categoryId: string, period: Period, start: string): BudgetLine {
  const own = ownLine(data, categoryId, period, start)
  if (own.set) return own
  const kids = data.categories.filter((c) => c.parent_id === categoryId)
    .map((c) => ownLine(data, c.id, period, start)).filter((l) => l.set)
  if (!kids.length) return own
  const sum = (k: 'budget' | 'carried') => kids.reduce((s, l) => s + l[k], 0)
  return line(sum('budget'), sum('carried'), own.spent, true)
}

/** Highest alert threshold reached, or null. */
export function alertLevel(l: BudgetLine, thresholds: number[]): number | null {
  if (!l.set) return null
  const hit = thresholds.filter((t) => l.percent >= t)
  return hit.length ? Math.max(...hit) : null
}

// ---------- Recurring ----------

/** Each occurrence always gets the same id, so recording it twice cannot duplicate it. */
export const occurrenceId = (r: Recurring) => r.id.slice(0, 28) + r.next_date.replace(/-/g, '')

export function toTransaction(r: Recurring): Transaction {
  return {
    id: occurrenceId(r), type: r.type, amount: r.amount, date: r.next_date, time: '12:00', account_id: r.account_id,
    to_account_id: r.to_account_id, category_id: r.category_id, fund_id: r.fund_id, fund_withdraw: r.fund_withdraw,
    merchant: r.merchant, payment_method: '', description: '', notes: '', tags: [],
  }
}

export const advance = (r: Recurring): Recurring => ({ ...r, next_date: nextDate(r.next_date, r.frequency, r.anchor_day) })

/** Every unrecorded occurrence up to a date, including overdue ones. */
export function dueBy(recurring: Recurring[], until: string): Recurring[] {
  const out: Recurring[] = []
  for (let r of recurring.filter((x) => x.active)) {
    for (let i = 0; r.next_date <= until && i < 60; i++, r = advance(r)) out.push(r)
  }
  return out.sort((a, b) => a.next_date.localeCompare(b.next_date))
}

// ---------- Available to Spend ----------

export function availableToSpend(data: Data, today: string) {
  const month = monthOf(today)
  const end = `${month}-${String(daysInMonth(month)).padStart(2, '0')}`
  const liquid = new Set(data.accounts.filter((a) => LIQUID_TYPES.includes(a.type)).map((a) => a.id))
  const counts = (f: Fund) => !f.account_id || liquid.has(f.account_id)
  const due = dueBy(data.recurring, end)

  const cash = totals(data.accounts, data.transactions).cash
  const funds = data.funds.filter((f) => f.status !== 'archived' && counts(f))
  const setAside = funds.reduce((s, f) => s + Math.max(0, fundBalance(data, f.id)), 0)
  const typeOf = new Map(data.accounts.map((x) => [x.id, x.type]))
  // A repeating expense paid out of a fund is already covered by the money set aside.
  const bills = due.filter((r) => liquid.has(r.account_id) && !r.fund_id &&
    (r.type === 'expense' || (r.type === 'transfer' && typeOf.get(r.to_account_id!) === 'loan'))).reduce((s, r) => s + r.amount, 0)
  const investing = due.filter((r) => r.type === 'transfer' && liquid.has(r.account_id) && typeOf.get(r.to_account_id!) === 'investment' && !r.fund_id)
    .reduce((s, r) => s + r.amount, 0)
  const cards = cardDebtToPay(data, today)
  const planned = funds.filter((f) => f.status === 'active').reduce((s, f) => {
    const still = f.monthly_contribution - contributedIn(data, f.id, month)
    return s + Math.max(0, Math.min(still, f.target_amount - fundBalance(data, f.id)))
  }, 0)
  return { cash, setAside, bills, investing, planned, cards, available: cash - setAside - bills - investing - planned - cards }
}

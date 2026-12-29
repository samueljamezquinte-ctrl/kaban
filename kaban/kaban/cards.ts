/*
 * CREDIT CARD RULES
 * - What you owe = the card account's negative balance.
 * - Purchases are expenses on the day you buy. Payments are transfers to the card.
 * - A statement closes on the statement day (or the month's last day if shorter).
 *   It is due on the next due day after it closes.
 * - Statement amount = owed at closing − installment months not billed yet.
 * - Money sent to the card after closing pays that statement.
 * - Installments: the whole purchase is owed (and uses your limit) at once;
 *   one month is billed on each statement. Any leftover centavos go on the last month.
 */
import type { Account, Data, Installment } from './types'
import { daysInMonth, monthOf, shiftMonth } from './dates'
import { balances } from './finance'

const onDay = (month: string, day: number) => `${month}-${String(Math.min(day, daysInMonth(month))).padStart(2, '0')}`

export function lastClose(statementDay: number, today: string): string {
  const here = onDay(monthOf(today), statementDay)
  return here <= today ? here : onDay(shiftMonth(monthOf(today), -1), statementDay)
}
export const stepClose = (close: string, statementDay: number, by: number) => onDay(shiftMonth(monthOf(close), by), statementDay)

export function dueAfter(close: string, dueDay: number): string {
  const here = onDay(monthOf(close), dueDay)
  return here > close ? here : onDay(shiftMonth(monthOf(close), 1), dueDay)
}

export const daysUntil = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)

export const installmentTotal = (data: Data, i: Installment) =>
  data.transactions.find((t) => t.id === i.transaction_id)?.amount ?? i.total

/** How many months have been billed by the statement closing on `close`. */
export function billedMonths(i: Installment, statementDay: number, close: string): number {
  let first = onDay(monthOf(i.start_date), statementDay)
  if (first < i.start_date) first = stepClose(first, statementDay, 1)
  if (close < first) return 0
  const n = (d: string) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7))
  return Math.min(i.months, n(close) - n(first) + 1)
}

export function installmentStatus(data: Data, i: Installment, today: string) {
  const day = data.accounts.find((a) => a.id === i.card_id)?.statement_day ?? 1
  const total = installmentTotal(data, i)
  const monthly = Math.floor(total / i.months)
  const billed = billedMonths(i, day, lastClose(day, today))
  const unbilled = billed >= i.months ? 0 : total - monthly * billed
  let first = onDay(monthOf(i.start_date), day)
  if (first < i.start_date) first = stepClose(first, day, 1)
  return { total, monthly, billed, remaining: i.months - billed, unbilled, endDate: stepClose(first, day, i.months - 1) }
}

function unbilledAt(data: Data, card: Account, close: string): number {
  return data.installments.filter((i) => i.card_id === card.id).reduce((sum, i) => {
    // A purchase made after this statement closed is not part of it at all.
    if (i.transaction_id && i.start_date > close) return sum
    const total = installmentTotal(data, i)
    const billed = billedMonths(i, card.statement_day!, close)
    return sum + (billed >= i.months ? 0 : total - Math.floor(total / i.months) * billed)
  }, 0)
}

function owedAt(data: Data, card: Account, date: string): number {
  return -balances([card], data.transactions.filter((t) => t.date <= date)).get(card.id)!
}

/** Money that reached the card after `after` (payments, refunds, credits). */
function creditsAfter(data: Data, cardId: string, after: string, until: string): number {
  return data.transactions.filter((t) => t.date > after && t.date <= until).reduce((sum, t) => {
    if (t.type === 'transfer' && t.to_account_id === cardId) return sum + t.amount
    if (t.account_id === cardId && (t.type === 'income' || (t.type === 'adjustment' && t.amount > 0))) return sum + t.amount
    return sum
  }, 0)
}

export type CardState = 'none' | 'paid' | 'due' | 'overdue'

export function cardSummary(data: Data, card: Account, today: string) {
  const day = card.statement_day ?? 1
  const dueDay = card.due_day ?? 1
  const since = card.tracked_since ?? '0000-00-00'
  const owed = -balances([card], data.transactions).get(card.id)!
  const close = lastClose(day, today)
  const dueDate = dueAfter(close, dueDay)

  /** A statement that was already past due when the card was added is ignored. */
  const statement = (c: string) => {
    const amount = dueAfter(c, dueDay) < since ? 0 : Math.max(0, owedAt(data, card, c) - unbilledAt(data, card, c))
    return { amount, unpaid: Math.max(0, amount - creditsAfter(data, card.id, c, today)) }
  }
  const current = statement(close)
  const previousClose = stepClose(close, day, -1)
  const previous = dueAfter(previousClose, dueDay) < today ? statement(previousClose).unpaid : 0

  const amountDue = current.unpaid
  const pastDue = dueDate < today ? amountDue : Math.min(previous, amountDue)
  const state: CardState = pastDue > 0 ? 'overdue' : amountDue > 0 ? 'due' : current.amount > 0 ? 'paid' : 'none'
  const minimum = Math.min(amountDue, Math.max(card.min_amount ?? 0, Math.ceil((amountDue * (card.min_percent ?? 0)) / 100)))
  return {
    owed, limit: card.credit_limit ?? 0, availableCredit: (card.credit_limit ?? 0) - owed,
    utilization: card.credit_limit ? Math.round((Math.max(0, owed) * 100) / card.credit_limit) : 0,
    close, nextClose: stepClose(close, day, 1), dueDate, daysLeft: daysUntil(today, dueDate),
    statementAmount: current.amount, amountDue, minimum, pastDue, state,
  }
}

/** Card money that cash should cover now: everything owed except unbilled installment months. */
export function cardDebtToPay(data: Data, today: string): number {
  return data.accounts.filter((a) => a.type === 'credit').reduce((sum, card) => {
    const owed = -balances([card], data.transactions).get(card.id)!
    const later = data.installments.filter((i) => i.card_id === card.id)
      .reduce((s, i) => s + installmentStatus(data, i, today).unbilled, 0)
    return sum + Math.max(0, owed - later)
  }, 0)
}

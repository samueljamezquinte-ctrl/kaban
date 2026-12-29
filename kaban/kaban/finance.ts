/*
 * CALCULATION RULES
 * 1. Balance = opening + income − expenses − transfers out + transfers in + adjustments.
 *    Balances are always recalculated from records, never stored, so edits and deletes
 *    automatically reverse their old effect.
 * 2. Transfers are never income or expense.
 * 3. Adjustments (from reconciling) change a balance but are not income or expense.
 * 4. Net worth = assets − liabilities. Cards and loans hold a negative balance: what you owe.
 *    Paying them is a transfer, so it is never a second expense.
 */
import type { Account, Category, Transaction } from './types'
import { MAX_CENTAVOS } from './money'

export const LIQUID_TYPES = ['savings', 'checking', 'digital', 'ewallet', 'cash']

export const isDebt = (a: { type: string }) => a.type === 'credit' || a.type === 'loan'

export function balances(accounts: Account[], txs: Transaction[]): Map<string, number> {
  const result = new Map(accounts.map((a) => [a.id, a.opening_balance]))
  const add = (id: string, v: number) => result.set(id, (result.get(id) ?? 0) + v)
  for (const t of txs) {
    if (t.type === 'income' || t.type === 'adjustment') add(t.account_id, t.amount)
    else {
      add(t.account_id, -t.amount)
      if (t.type === 'transfer' && t.to_account_id) add(t.to_account_id, t.amount)
    }
  }
  return result
}

export function totals(accounts: Account[], txs: Transaction[]) {
  const bal = balances(accounts, txs)
  let cash = 0, investments = 0, other = 0, cards = 0, loans = 0
  for (const a of accounts) {
    const v = bal.get(a.id) ?? 0
    if (isDebt(a)) {
      if (v > 0) other += v // overpaid: the bank owes you
      else if (a.type === 'credit') cards -= v
      else loans -= v
    } else if (LIQUID_TYPES.includes(a.type)) cash += v
    else if (a.type === 'investment') investments += v
    else other += v
  }
  const assets = cash + investments + other
  const liabilities = cards + loans
  return { cash, investments, other, assets, cards, loans, liabilities, netWorth: assets - liabilities }
}

export function monthSummary(txs: Transaction[], month: string) {
  let income = 0, expense = 0
  for (const t of txs) {
    if (!t.date.startsWith(month)) continue
    if (t.type === 'income') income += t.amount
    else if (t.type === 'expense') expense += t.amount
  }
  const cashFlow = income - expense
  // Share of income not spent. Unknown when there is no income.
  const savingsRate = income > 0 ? Math.round((cashFlow * 100) / income) : null
  return { income, expense, cashFlow, savingsRate }
}

/** Expense totals by parent category for a month, biggest first. */
export function spendingByParent(txs: Transaction[], categories: Category[], month: string) {
  const byId = new Map(categories.map((c) => [c.id, c]))
  const sums = new Map<string | null, { total: number; children: Map<string | null, number> }>()
  for (const t of txs) {
    if (t.type !== 'expense' || !t.date.startsWith(month)) continue
    const c = t.category_id ? byId.get(t.category_id) : undefined
    const parent = c ? (c.parent_id ?? c.id) : null
    const child = c?.parent_id ? c.id : null
    const s = sums.get(parent) ?? { total: 0, children: new Map() }
    s.total += t.amount
    s.children.set(child, (s.children.get(child) ?? 0) + t.amount)
    sums.set(parent, s)
  }
  return [...sums]
    .map(([id, s]) => ({
      id,
      name: id ? byId.get(id)!.name : 'Uncategorized',
      total: s.total,
      children: [...s.children]
        .map(([cid, total]) => ({ id: cid, name: cid ? byId.get(cid)!.name : 'No subcategory', total }))
        .sort((a, b) => b.total - a.total),
    }))
    .sort((a, b) => b.total - a.total)
}

/** Returns a message if the transaction can't be saved, otherwise null. */
export function validateTransaction(t: Transaction, accounts: Account[]): string | null {
  if (!Number.isSafeInteger(t.amount) || Math.abs(t.amount) > MAX_CENTAVOS) return 'Enter a valid amount.'
  if (t.type === 'adjustment' ? t.amount === 0 : t.amount <= 0) return 'Amount must be more than zero.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t.date)) return 'Choose a date.'
  if (!/^\d{2}:\d{2}/.test(t.time)) return 'Choose a time.'
  if (!accounts.some((a) => a.id === t.account_id)) return 'Choose an account.'
  if (t.type === 'transfer') {
    if (!accounts.some((a) => a.id === t.to_account_id)) return 'Choose the account to transfer to.'
    if (t.to_account_id === t.account_id) return 'Choose two different accounts.'
  }
  return null
}

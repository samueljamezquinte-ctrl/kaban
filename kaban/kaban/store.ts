import type { Account, Budget, Category, Data, Fund, FundEntry, Installment, Recurring, Transaction } from '../lib/types'

export interface PlanRows {
  accounts: Account; categories: Category; transactions: Transaction; funds: Fund; fund_entries: FundEntry
  budgets: Budget; recurring: Recurring; installments: Installment
}

/** The columns the app owns, per table. Database bookkeeping columns are never written or backed up. */
export const COLUMNS: { [K in keyof PlanRows]: (keyof PlanRows[K])[] } = {
  accounts: ['id', 'name', 'institution', 'type', 'opening_balance', 'owner_label', 'color', 'archived', 'credit_limit', 'statement_day', 'due_day', 'min_percent', 'min_amount', 'tracked_since'],
  categories: ['id', 'parent_id', 'kind', 'name', 'sort_order'],
  funds: ['id', 'kind', 'name', 'target_amount', 'target_date', 'monthly_contribution', 'account_id', 'status'],
  transactions: ['id', 'type', 'amount', 'date', 'time', 'account_id', 'to_account_id', 'category_id', 'merchant', 'payment_method', 'description', 'notes', 'tags', 'fund_id', 'fund_withdraw'],
  fund_entries: ['id', 'fund_id', 'amount', 'date', 'note'],
  budgets: ['id', 'category_id', 'period', 'start_date', 'amount', 'recurring', 'rollover'],
  recurring: ['id', 'type', 'amount', 'account_id', 'to_account_id', 'category_id', 'fund_id', 'fund_withdraw', 'merchant', 'frequency', 'next_date', 'anchor_day', 'active'],
  installments: ['id', 'card_id', 'transaction_id', 'name', 'total', 'months', 'start_date'],
}

export function pick<K extends keyof PlanRows>(table: K, row: PlanRows[K]): PlanRows[K] {
  return Object.fromEntries(COLUMNS[table].map((c) => [c, row[c] ?? null])) as unknown as PlanRows[K]
}

export interface Store {
  put<K extends keyof PlanRows>(table: K, rows: PlanRows[K][]): Promise<void>
  remove(table: keyof PlanRows, id: string): Promise<void>
  load(): Promise<Data>
  // Saving with an existing id replaces that record, so a retry never creates a duplicate.
  saveAccount(a: Account): Promise<void>
  saveTransaction(t: Transaction): Promise<void>
  deleteTransaction(id: string): Promise<void>
  saveCategories(c: Category[]): Promise<void>
  deleteCategory(id: string): Promise<void>
}

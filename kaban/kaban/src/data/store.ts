import type { Account, Budget, Category, Data, Fund, FundEntry, Installment, Recurring, Transaction } from '../lib/types'

export interface PlanRows { funds: Fund; fund_entries: FundEntry; budgets: Budget; recurring: Recurring; installments: Installment }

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

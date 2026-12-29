import type { Account, Category, Data, Transaction } from '../lib/types'

export interface Store {
  load(): Promise<Data>
  // Saving with an existing id replaces that record, so a retry never creates a duplicate.
  saveAccount(a: Account): Promise<void>
  saveTransaction(t: Transaction): Promise<void>
  deleteTransaction(id: string): Promise<void>
  saveCategories(c: Category[]): Promise<void>
  deleteCategory(id: string): Promise<void>
}

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Account, Budget, Category, Fund, FundEntry, Recurring, Transaction } from '../lib/types'
import type { Store } from './store'

/** Reads every row. Supabase returns at most ~1,000 per request, so keep asking. */
export async function fetchAll<T>(db: SupabaseClient, table: string): Promise<T[]> {
  const rows: T[] = []
  for (;;) {
    const { data, error } = await db.from(table).select('*').order('id').range(rows.length, rows.length + 999)
    if (error) {
      if (/funds|fund_entries|budgets|recurring/.test(error.message))
        throw new Error('The database needs the Phase 2 update. Run 0002_planning.sql in Supabase. (' + error.message + ')')
      throw new Error(error.message)
    }
    if (!data.length) return rows
    rows.push(...(data as T[]))
  }
}

export function cloudStore(db: SupabaseClient): Store {
  let householdId: string | null = null
  const household = async () => {
    if (householdId) return householdId
    const { data: auth } = await db.auth.getUser()
    const { data, error } = await db.from('household_members')
      .select('household_id').eq('user_id', auth.user?.id ?? '').limit(1).single()
    if (error) throw new Error('Could not find your household. Was the database script run? ' + error.message)
    return (householdId = data.household_id as string)
  }
  const ok = ({ error }: { error: { message: string } | null }) => {
    if (error) throw new Error(error.message)
  }
  const put = async (table: string, rows: object[]) => {
    const household_id = await household()
    ok(await db.from(table).upsert(rows.map((r) => ({ ...r, household_id }))))
  }

  return {
    async load() {
      const [funds, fund_entries, budgets, recurring] = await Promise.all([
        fetchAll<Fund>(db, 'funds'), fetchAll<FundEntry>(db, 'fund_entries'),
        fetchAll<Budget>(db, 'budgets'), fetchAll<Recurring>(db, 'recurring'),
      ])
      const [accounts, categories, transactions] = await Promise.all([
        fetchAll<Account>(db, 'accounts'),
        fetchAll<Category>(db, 'categories'),
        fetchAll<Transaction>(db, 'transactions'),
      ])
      // Database sends times as HH:MM:SS
      return { funds, fund_entries, budgets, recurring, accounts, categories, transactions: transactions.map((t) => ({ ...t, time: t.time.slice(0, 5) })) }
    },
    saveAccount: ({ id, name, institution, type, opening_balance, owner_label, color, archived }) =>
      put('accounts', [{ id, name, institution, type, opening_balance, owner_label, color, archived }]),
    saveTransaction: ({ id, type, amount, date, time, account_id, to_account_id, category_id, merchant, payment_method, description, notes, tags, fund_id, fund_withdraw }) =>
      put('transactions', [{ id, type, amount, date, time, account_id, to_account_id, category_id, merchant, payment_method, description, notes, tags, fund_id, fund_withdraw }]),
    put: (table, rows) => put(table, rows),
    async remove(table, id) { ok(await db.from(table).delete().eq('id', id)) },
    saveCategories: (cs) =>
      put('categories', cs.map(({ id, parent_id, kind, name, sort_order }) => ({ id, parent_id, kind, name, sort_order }))),
    async deleteTransaction(id) { ok(await db.from('transactions').delete().eq('id', id)) },
    async deleteCategory(id) { ok(await db.from('categories').delete().eq('id', id)) },
  }
}

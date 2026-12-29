import type { Data } from '../lib/types'
import type { Store } from './store'
import { sampleData } from './sample'

const KEY = 'kaban-sample-data-v3'

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  return list.some((x) => x.id === item.id)
    ? list.map((x) => (x.id === item.id ? item : x))
    : [...list, item]
}

/** Sample-data mode. Lives only in this browser and never touches Supabase. */
export function demoStore(): Store & { reset(): void } {
  let data: Data
  try {
    data = JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? sampleData()
  } catch {
    data = sampleData()
  }
  const persist = () => {
    try { localStorage.setItem(KEY, JSON.stringify(data)) } catch { /* private mode: keep in memory */ }
  }
  const change = async (next: Partial<Data>) => { data = { ...data, ...next }; persist() }

  return {
    load: async () => structuredClone(data),
    saveAccount: (a) => change({ accounts: upsert(data.accounts, a) }),
    saveTransaction: (t) => change({ transactions: upsert(data.transactions, t) }),
    deleteTransaction: (id) => change({
      transactions: data.transactions.filter((t) => t.id !== id),
      installments: data.installments.filter((i) => i.transaction_id !== id),
    }),
    saveCategories: (cs) => change({ categories: cs.reduce(upsert, data.categories) }),
    deleteCategory: (id) => {
      const gone = new Set(data.categories.filter((c) => c.id === id || c.parent_id === id).map((c) => c.id))
      return change({
        categories: data.categories.filter((c) => !gone.has(c.id)),
        budgets: data.budgets.filter((b) => !gone.has(b.category_id)),
        recurring: data.recurring.map((r) => (r.category_id && gone.has(r.category_id) ? { ...r, category_id: null } : r)),
        transactions: data.transactions.map((t) =>
          t.category_id && gone.has(t.category_id) ? { ...t, category_id: null } : t),
      })
    },
    put: (table, rows) => change({ [table]: (rows as { id: string }[]).reduce(upsert, data[table] as { id: string }[]) }),
    remove: (table, id) => {
      const without = (l: { id: string }[]) => l.filter((x) => x.id !== id)
      if (table !== 'funds') return change({ [table]: without(data[table]) })
      return change({
        funds: without(data.funds) as Data['funds'],
        fund_entries: data.fund_entries.filter((e) => e.fund_id !== id),
        transactions: data.transactions.map((t) => (t.fund_id === id ? { ...t, fund_id: null } : t)),
        recurring: data.recurring.map((r) => (r.fund_id === id ? { ...r, fund_id: null } : r)),
      })
    },
    reset: () => { data = sampleData(); persist() },
  }
}

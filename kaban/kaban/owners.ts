import type { Data } from './types'

/** Choices for "who does this belong to". */
export const ownersOf = (data: Data): string[] => [...new Set([
  ...(data.people ?? []).map((p) => p.name).filter(Boolean),
  'Shared',
  ...data.accounts.map((a) => a.owner_label).filter(Boolean),
])]

/** Income and expenses between two dates, optionally for the accounts of one owner. */
export function rangeReport(data: Data, from: string, to: string, owner: string | null) {
  const accounts = new Map(data.accounts.map((a) => [a.id, a]))
  const categories = new Map(data.categories.map((c) => [c.id, c]))
  const byCategory = new Map<string, number>(), byMerchant = new Map<string, number>(), byOwner = new Map<string, number>()
  let income = 0, expense = 0
  const txs = data.transactions.filter((t) => t.date >= from && t.date <= to && (t.type === 'income' || t.type === 'expense')
    && (owner === null || accounts.get(t.account_id)?.owner_label === owner))
  const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v)
  for (const t of txs) {
    if (t.type === 'income') { income += t.amount; continue }
    expense += t.amount
    const c = t.category_id ? categories.get(t.category_id) : undefined
    add(byCategory, (c?.parent_id ? categories.get(c.parent_id)?.name : c?.name) ?? 'Uncategorized', t.amount)
    if (t.merchant.trim()) add(byMerchant, t.merchant.trim(), t.amount)
    add(byOwner, accounts.get(t.account_id)?.owner_label || 'Not set', t.amount)
  }
  const sorted = (m: Map<string, number>) => [...m].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total)
  return { income, expense, cashFlow: income - expense, transactions: txs, categories: sorted(byCategory), merchants: sorted(byMerchant).slice(0, 10), owners: sorted(byOwner) }
}

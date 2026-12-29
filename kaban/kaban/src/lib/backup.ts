import type { Budget, Category, Data } from './types'
import { COLUMNS, pick, type PlanRows } from '../data/store'

export type Table = keyof PlanRows
// Order matters: a record is restored after the things it points to.
export const TABLES: Table[] = ['accounts', 'categories', 'funds', 'transactions', 'fund_entries', 'budgets', 'recurring', 'installments']

export function makeBackup(data: Data, now = new Date()): string {
  const tables = Object.fromEntries(TABLES.map((t) => [t, (data[t] as never[]).map((r) => pick(t, r))]))
  return JSON.stringify({ app: 'kaban', version: 1, exported_at: now.toISOString(), data: tables }, null, 1)
}

export function parseBackup(text: string): Data {
  let file: { app?: string; version?: number; data?: Record<string, unknown> }
  try { file = JSON.parse(text) } catch { throw new Error('This file is not a Kaban backup.') }
  if (file?.app !== 'kaban' || file.version !== 1 || !file.data) throw new Error('This file is not a Kaban backup.')
  const data = file.data as unknown as Data
  for (const t of TABLES) {
    if (!Array.isArray(data[t]) || data[t].some((r) => !r || typeof r.id !== 'string')) throw new Error(`The backup is damaged (${t}).`)
  }
  const accounts = new Set(data.accounts.map((a) => a.id))
  if (data.transactions.some((t) => !accounts.has(t.account_id) || !Number.isSafeInteger(t.amount))) throw new Error('The backup is damaged (transactions).')
  return data
}

const same = (table: Table, a: object, b: object) =>
  COLUMNS[table].every((c) => JSON.stringify((a as never)[c] ?? null) === JSON.stringify((b as never)[c] ?? null))

/**
 * What a restore would write. Records are matched by id, so restoring twice adds nothing.
 * Nothing is ever deleted. Existing records change only when `replace` is on.
 */
export function planRestore(current: Data, backup: Data, replace: boolean) {
  // A new account already has starter categories: reuse them instead of making twins.
  const catMap = new Map<string, string>()
  const have = new Set(current.categories.map((c) => c.id))
  const key = (c: Category, parent: string | null) => `${c.kind}|${parent}|${c.name.trim().toLowerCase()}`
  const byName = new Map(current.categories.map((c) => [key(c, c.parent_id), c.id]))
  const mapped = (id: string | null) => (id ? catMap.get(id) ?? id : null)
  const ordered = [...backup.categories].sort((a, b) => Number(!!a.parent_id) - Number(!!b.parent_id))
  for (const c of ordered) {
    if (have.has(c.id)) continue
    const twin = byName.get(key(c, mapped(c.parent_id)))
    if (twin) catMap.set(c.id, twin)
  }
  const slot = (b: Budget) => `${b.category_id}|${b.period}|${b.start_date}`
  const budgetSlots = new Map(current.budgets.map((b) => [slot(b), b.id]))

  const plan = {} as Record<Table, object[]>
  let added = 0, replaced = 0
  for (const table of TABLES) {
    const existing = new Map((current[table] as { id: string }[]).map((r) => [r.id, r]))
    let rows = (table === 'categories' ? ordered.filter((c) => !catMap.has(c.id)) : backup[table]) as unknown as Record<string, unknown>[]
    rows = rows.map((r) => {
      const next = { ...r }
      if ('category_id' in next) next.category_id = mapped(next.category_id as string | null)
      if (table === 'categories') next.parent_id = mapped(next.parent_id as string | null)
      if (table === 'budgets') next.id = budgetSlots.get(slot(next as unknown as Budget)) ?? next.id
      return next
    })
    plan[table] = rows.filter((r) => {
      const old = existing.get(r.id as string)
      if (!old) return ++added > 0
      return replace && !same(table, old, r) && ++replaced > 0
    }).map((r) => pick(table, r as never))
  }
  return { plan, added, replaced }
}

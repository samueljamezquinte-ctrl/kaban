import { describe, expect, it } from 'vitest'
import { offlineStore, type Local, type Remote } from '../data/offline'
import { insights } from './insights'
import { rangeReport } from './owners'
import type { Data, Transaction } from './types'

const empty = (): Data => ({ accounts: [], categories: [], transactions: [], funds: [], fund_entries: [], budgets: [], recurring: [], installments: [] })
const tx = (id: string, extra: Partial<Transaction> = {}): Transaction => ({
  id, type: 'expense', amount: 10000, date: '2026-12-10', time: '12:00', account_id: 'a', to_account_id: null, category_id: null,
  merchant: 'Shop', payment_method: '', description: '', notes: '', tags: [], fund_id: null, fund_withdraw: false, ...extra,
})

function setup() {
  const kv = new Map<string, unknown>()
  const local: Local = {
    get: async <T>(k: string) => structuredClone(kv.get(k)) as T | undefined,
    set: async (k, v) => { kv.set(k, structuredClone(v)) },
    del: async (k) => { kv.delete(k) },
  }
  const server = empty()
  const net = { up: true, reject: '', sent: 0 }
  const guard = () => { if (!net.up) throw new Error('TypeError: Load failed') }
  const insert = (table: 'transactions' | 'installments' | 'recurring', row: { id: string }) => {
    const list = server[table] as { id: string }[]
    if (!list.some((r) => r.id === row.id)) list.push(row)
  }
  const remote = {
    load: async () => { guard(); return structuredClone(server) },
    saveTransaction: async (t: Transaction) => { guard(); server.transactions = [...server.transactions.filter((x) => x.id !== t.id), t] },
    insertOnce: async (table: 'transactions', row: Transaction) => { guard(); if (net.reject) throw new Error(net.reject); net.sent++; insert(table, row) },
    put: async () => { guard() },
    deleteTransaction: async () => { guard() },
    advanceRecurring: async () => { guard() },
  } as unknown as Remote
  return { server, net, store: offlineStore(remote, local, 'u1', () => net.up), reopen: () => offlineStore(remote, local, 'u1', () => net.up) }
}

describe('offline queue', () => {
  it('keeps an entry made offline, shows it, and sends it once', async () => {
    const s = setup()
    await s.store.load()
    s.net.up = false
    await s.store.saveTransaction(tx('1'))
    const again = s.reopen() // app closed and reopened without signal
    expect((await again.load()).transactions.map((t) => t.pending)).toEqual(['waiting'])
    s.net.up = true
    const data = await again.load()
    await again.sync()
    expect(data.transactions).toHaveLength(1)
    expect(data.transactions[0].pending).toBeUndefined()
    expect(s.net.sent).toBe(1)
    expect(await again.pending()).toEqual([])
  })
  it('keeps a rejected entry with its reason until discarded', async () => {
    const s = setup()
    await s.store.load()
    s.net.up = false
    await s.store.saveTransaction(tx('1'))
    s.net.up = true
    s.net.reject = 'account is missing'
    const data = await s.store.load()
    expect(data.transactions[0].pending).toBe('account is missing')
    expect(await s.store.pending()).toHaveLength(1)
    await s.store.discard('transactions:1')
    expect((await s.store.load()).transactions).toEqual([])
  })
  it('does not queue edits to saved records', async () => {
    const s = setup()
    s.server.transactions.push(tx('1'))
    await s.store.load()
    s.net.up = false
    await expect(s.store.saveTransaction(tx('1', { amount: 5 }))).rejects.toThrow(/needs internet/)
  })
  it('two quick saves both stay queued', async () => {
    const s = setup()
    await s.store.load()
    s.net.up = false
    await Promise.all([s.store.saveTransaction(tx('1')), s.store.saveTransaction(tx('2'))])
    expect(await s.store.pending()).toHaveLength(2)
  })
})

describe('insights and custom report', () => {
  const data = empty()
  data.accounts = [
    { id: 'a', name: 'A', institution: '', type: 'savings', opening_balance: 0, owner_label: 'Sam', color: '', archived: false },
    { id: 'b', name: 'B', institution: '', type: 'savings', opening_balance: 0, owner_label: 'Shared', color: '', archived: false },
  ]
  data.transactions = [
    tx('1', { date: '2026-11-05', amount: 10000 }), tx('2', { date: '2026-11-28', amount: 90000 }),
    tx('3', { date: '2026-12-05', amount: 12000 }), tx('4', { date: '2026-12-06', amount: 3000, account_id: 'b' }),
  ]
  it('compares the same days of each month', () => {
    const list = insights(data, '2026-12-10', [80], (v) => `P${v / 100}`)
    expect(list).toContain('Spending so far is 50% (P50) higher than at this point in Nov 2026.')
  })
  it('filters by owner', () => {
    expect(rangeReport(data, '2026-12-01', '2026-12-31', null).expense).toBe(15000)
    expect(rangeReport(data, '2026-12-01', '2026-12-31', 'Shared').expense).toBe(3000)
  })
})

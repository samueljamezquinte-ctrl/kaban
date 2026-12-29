import { describe, expect, it } from 'vitest'
import { balances, monthSummary, spendingByParent, totals, validateTransaction } from './finance'
import { evaluateAmount, formatPeso } from './money'
import { manilaNow, formatDate, shiftMonth, daysInMonth } from './dates'
import type { Account, Category, Transaction } from './types'
import { demoStore } from '../data/demo'
import { fetchAll } from '../data/cloud'
import { reorder } from '../screens/Categories'

const acct = (id: string, opening: number, type: Account['type'] = 'savings'): Account =>
  ({ id, name: id, institution: '', type, opening_balance: opening, owner_label: '', color: '', archived: false })
const tx = (o: Partial<Transaction>): Transaction => ({
  id: Math.random().toString(), type: 'expense', amount: 100, date: '2026-12-10', time: '12:00', account_id: 'a',
  to_account_id: null, category_id: null, merchant: '', payment_method: '', description: '', notes: '', tags: [], fund_id: null, fund_withdraw: false, ...o,
})
const accounts = [acct('a', 1_000_000), acct('b', 500_000, 'ewallet')]
const bal = (txs: Transaction[]) => Object.fromEntries(balances(accounts, txs))

describe('balances and reports', () => {
  it('expense reduces the balance', () => expect(bal([tx({ amount: 25_050 })]).a).toBe(974_950))
  it('income increases the balance', () => expect(bal([tx({ type: 'income', amount: 25_050 })]).a).toBe(1_025_050))
  it('transfer moves money without changing net worth, income or expense', () => {
    const t = [tx({ type: 'transfer', amount: 300_000, to_account_id: 'b' })]
    expect(bal(t)).toEqual({ a: 700_000, b: 800_000 })
    expect(totals(accounts, t).netWorth).toBe(totals(accounts, []).netWorth)
    expect(monthSummary(t, '2026-12')).toMatchObject({ income: 0, expense: 0 })
  })
  it('adjustments change balances but not income or expense', () => {
    const t = [tx({ type: 'adjustment', amount: -5_000 })]
    expect(bal(t).a).toBe(995_000)
    expect(monthSummary(t, '2026-12')).toMatchObject({ income: 0, expense: 0 })
  })
  it('monthly totals only include that month', () => {
    const t = [tx({ type: 'income', amount: 10_000 }), tx({ amount: 2_500 }), tx({ amount: 999, date: '2026-11-30' })]
    expect(monthSummary(t, '2026-12')).toEqual({ income: 10_000, expense: 2_500, cashFlow: 7_500, savingsRate: 75 })
    expect(monthSummary([], '2026-12').savingsRate).toBeNull()
  })
  it('net worth adds cash, investments and other assets', () => {
    const all = [...accounts, acct('i', 2_000_000, 'investment'), acct('o', 1, 'other')]
    expect(totals(all, [])).toMatchObject({ cash: 1_500_000, investments: 2_000_000, other: 1, liabilities: 0, netWorth: 3_500_001 })
  })
  it('rolls child categories up into parents', () => {
    const cats: Category[] = [
      { id: 'p', parent_id: null, kind: 'expense', name: 'Home', sort_order: 0 },
      { id: 'c', parent_id: 'p', kind: 'expense', name: 'Rent', sort_order: 0 },
    ]
    const r = spendingByParent([tx({ category_id: 'c' }), tx({ category_id: 'p', amount: 50 }), tx({ amount: 1 })], cats, '2026-12')
    expect(r.map((x) => [x.name, x.total])).toEqual([['Home', 150], ['Uncategorized', 1]])
  })
  it('rejects bad transactions', () => {
    expect(validateTransaction(tx({ amount: 0 }), accounts)).toBeTruthy()
    expect(validateTransaction(tx({ amount: -5 }), accounts)).toBeTruthy()
    expect(validateTransaction(tx({ type: 'transfer', to_account_id: 'a' }), accounts)).toBeTruthy()
    expect(validateTransaction(tx({}), accounts)).toBeNull()
  })
})

describe('saving, editing and deleting', () => {
  it('editing replaces the old effect, retries do not duplicate, delete reverses it', async () => {
    const store = demoStore()
    const before = await store.load()
    const a = before.accounts[0].id
    const start = balances(before.accounts, before.transactions).get(a)!
    const now = async () => { const d = await store.load(); return balances(d.accounts, d.transactions).get(a) }
    const t = tx({ id: 'x', account_id: a, amount: 10_000 })
    await store.saveTransaction(t)
    await store.saveTransaction(t)
    expect(await now()).toBe(start - 10_000)
    await store.saveTransaction({ ...t, amount: 4_000 })
    expect(await now()).toBe(start - 4_000)
    await store.deleteTransaction('x')
    expect(await now()).toBe(start)
  })
  it('deleting a parent category keeps the transactions', async () => {
    const store = demoStore()
    const d = await store.load()
    const parent = d.categories.find((c) => c.name === 'Household')!
    await store.deleteCategory(parent.id)
    const after = await store.load()
    expect(after.transactions.length).toBe(d.transactions.length)
    expect(after.categories.some((c) => c.parent_id === parent.id)).toBe(false)
  })
  it('loads every row even when the server returns small pages', async () => {
    const all = Array.from({ length: 2345 }, (_, i) => i)
    const db = { from: () => ({ select: () => ({ order: () => ({
      range: async (f: number, t: number) => ({ data: all.slice(f, Math.min(t + 1, f + 500)), error: null }),
    }) }) }) }
    expect(await fetchAll(db as never, 'x')).toEqual(all)
  })
  it('reorders categories', () => {
    const l = ['a', 'b', 'c'].map((id, i): Category => ({ id, parent_id: null, kind: 'expense', name: id, sort_order: i }))
    expect(reorder(l, 'c', 'a').map((c) => [c.id, c.sort_order])).toEqual([['c', 0], ['a', 1], ['b', 2]])
  })
})

describe('money and dates', () => {
  it.each([
    ['120,860', 12_086_000], ['0.1+0.2', 30], ['100/3', 3333], ['2+3×4', 1400], ['(2+3)*4', 2000],
    ['1.005', 101], ['10-12.5', -250], ['500÷2', 25_000],
  ])('%s', (input, expected) => expect(evaluateAmount(input)).toBe(expected))
  it.each(['', 'abc', '1/0', '5+', '1..2', '2(3)', '99999999999'])('rejects "%s"', (s) => expect(evaluateAmount(s)).toBeNull())
  it('formats pesos', () => {
    expect(formatPeso(12_086_000)).toBe('₱120,860.00')
    expect(formatPeso(-5)).toBe('−₱0.05')
  })
  it('uses Manila time and DD MMM YYYY', () => {
    expect(manilaNow(new Date('2026-12-31T17:00:00Z'))).toEqual({ date: '2027-01-01', time: '01:00' })
    expect(formatDate('2027-01-01')).toBe('01 Jan 2027')
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2027-01', -1)).toBe('2026-12')
    expect(daysInMonth('2028-02')).toBe(29)
  })
})

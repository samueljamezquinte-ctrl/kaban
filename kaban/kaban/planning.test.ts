import { describe, expect, it } from 'vitest'
import { advance, alertLevel, availableToSpend, budgetLine, completionMonth, dueBy, fundBalance, requiredMonthly, savingsContributions, toTransaction } from './planning'
import { monthSummary, totals } from './finance'
import { nextDate, weekStart } from './dates'
import type { Budget, Data, Recurring, Transaction } from './types'

const tx = (o: Partial<Transaction>): Transaction => ({
  id: Math.random().toString(), type: 'expense', amount: 100, date: '2026-12-10', time: '12:00', account_id: 'a',
  to_account_id: null, category_id: null, merchant: '', payment_method: '', description: '', notes: '', tags: [],
  fund_id: null, fund_withdraw: false, ...o,
})
const base = (): Data => ({
  accounts: ['a', 'b', 'i'].map((id) => ({ id, name: id, institution: '', type: id === 'i' ? 'investment' as const : 'savings' as const,
    opening_balance: id === 'a' ? 100_000 : 0, owner_label: '', color: '', archived: false })),
  categories: [
    { id: 'p', parent_id: null, kind: 'expense', name: 'P', sort_order: 0 },
    { id: 'c', parent_id: 'p', kind: 'expense', name: 'C', sort_order: 0 },
  ],
  transactions: [], funds: [], fund_entries: [], budgets: [], recurring: [], installments: [],
})
const fund = { id: 'f', kind: 'sinking' as const, name: 'F', target_amount: 50_000, target_date: null, monthly_contribution: 0, account_id: 'a', status: 'active' as const }
const rec: Recurring = { id: '11111111-2222-4333-8444-555555555555', type: 'expense', amount: 3_000, account_id: 'a', to_account_id: null,
  category_id: null, fund_id: null, fund_withdraw: false, merchant: 'Rent', frequency: 'monthly', next_date: '2026-12-31', anchor_day: 31, active: true }
const budget = (o: Partial<Budget>): Budget => ({ id: Math.random().toString(), category_id: 'p', period: 'monthly', start_date: '2026-10-01', amount: 1_000, recurring: true, rollover: false, ...o })

describe('funds', () => {
  const d = base()
  d.funds = [fund]
  d.fund_entries = [{ id: '1', fund_id: 'f', amount: 20_000, date: '2026-12-01', note: '' }]
  it('setting money aside does not change assets or income', () => {
    expect(totals(d.accounts, d.transactions).netWorth).toBe(100_000)
    expect(monthSummary(d.transactions, '2026-12').income).toBe(0)
    expect(fundBalance(d, 'f')).toBe(20_000)
  })
  it('a contribution by transfer adds, and paying from the fund releases', () => {
    const e = { ...d, transactions: [
      tx({ type: 'transfer', to_account_id: 'b', amount: 5_000, fund_id: 'f' }),
      tx({ amount: 8_000, fund_id: 'f' }),
    ] }
    expect(fundBalance(e, 'f')).toBe(17_000)
    expect(savingsContributions(e, '2026-12')).toBe(17_000)
    expect(monthSummary(e.transactions, '2026-12')).toMatchObject({ income: 0, expense: 8_000 })
    expect(totals(e.accounts, e.transactions).netWorth).toBe(92_000)
    // paying from a fund does not reduce Available to Spend a second time
    expect(availableToSpend(e, '2026-12-15').available).toBe(92_000 - 17_000)
  })
  it('works out the monthly amount and completion month', () => {
    expect(requiredMonthly(10_000, 0, '2027-03-15', '2026-12-30')).toBe(3_334)
    expect(requiredMonthly(10_000, 2_000, '2026-12-01', '2026-12-30')).toBe(8_000)
    expect(completionMonth(10_000, 1_000, 3_000, '2026-12-30')).toBe('2027-03')
    expect(completionMonth(10_000, 0, 0, '2026-12-30')).toBeNull()
  })
})

describe('budgets', () => {
  it('repeats, counts subcategory spending and alerts', () => {
    const d = base()
    d.budgets = [budget({})]
    d.transactions = [tx({ category_id: 'c', amount: 850 })]
    const l = budgetLine(d, 'p', 'monthly', '2026-12-01')
    expect(l).toMatchObject({ budget: 1_000, spent: 850, remaining: 150, percent: 85 })
    expect(alertLevel(l, [80, 90, 100])).toBe(80)
  })
  it('a one-off does not repeat', () => {
    const d = base()
    d.budgets = [budget({ recurring: false })]
    expect(budgetLine(d, 'p', 'monthly', '2026-11-01').set).toBe(false)
  })
  it('rolls over unused money but not overspending', () => {
    const d = base()
    d.budgets = [budget({ rollover: true })]
    d.transactions = [tx({ category_id: 'p', amount: 400, date: '2026-10-05' }), tx({ category_id: 'p', amount: 5_000, date: '2026-11-05' })]
    expect(budgetLine(d, 'p', 'monthly', '2026-11-01').carried).toBe(600)
    expect(budgetLine(d, 'p', 'monthly', '2026-12-01').carried).toBe(0)
    expect(budgetLine(d, 'p', 'monthly', '2027-01-01').carried).toBe(1_000)
  })
  it('a parent without its own budget adds up its subcategories', () => {
    const d = base()
    d.budgets = [budget({ category_id: 'c', amount: 300 })]
    expect(budgetLine(d, 'p', 'monthly', '2026-12-01')).toMatchObject({ budget: 300, set: true })
  })
  it('weeks run Monday to Sunday', () => {
    expect(weekStart('2027-01-03')).toBe('2026-12-28')
    const d = base()
    d.budgets = [budget({ period: 'weekly', start_date: '2026-12-28' })]
    d.transactions = [tx({ category_id: 'p', date: '2027-01-03' }), tx({ category_id: 'p', date: '2027-01-04' })]
    expect(budgetLine(d, 'p', 'weekly', '2026-12-28').spent).toBe(100)
  })
})

describe('recurring and Available to Spend', () => {
  it('keeps the day of month across short months and years', () => {
    expect(nextDate('2027-01-31', 'monthly', 31)).toBe('2027-02-28')
    expect(nextDate('2027-02-28', 'monthly', 31)).toBe('2027-03-31')
    expect(nextDate('2028-02-29', 'yearly', 29)).toBe('2029-02-28')
    expect(advance(rec).next_date).toBe('2027-01-31')
  })
  it('gives each occurrence one stable, valid id', () => {
    expect(toTransaction(rec).id).toBe(toTransaction(rec).id)
    expect(toTransaction(rec).id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
    expect(toTransaction(advance(rec)).id).not.toBe(toTransaction(rec).id)
  })
  it('lists every missed occurrence', () => {
    expect(dueBy([{ ...rec, next_date: '2026-10-31' }], '2026-12-31').map((r) => r.next_date)).toEqual(['2026-10-31', '2026-11-30', '2026-12-31'])
  })
  it('subtracts set-aside money, bills and planned contributions', () => {
    const d = base()
    d.funds = [{ ...fund, monthly_contribution: 7_000 }]
    d.fund_entries = [{ id: '1', fund_id: 'f', amount: 20_000, date: '2026-11-01', note: '' }]
    d.recurring = [rec, { ...rec, type: 'transfer', to_account_id: 'i', amount: 1_000 }]
    expect(availableToSpend(d, '2026-12-15')).toEqual({ cash: 100_000, setAside: 20_000, bills: 3_000, investing: 1_000, planned: 7_000, cards: 0, available: 69_000 })
  })
})

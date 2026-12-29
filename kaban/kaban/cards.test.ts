import { describe, expect, it } from 'vitest'
import { cardSummary, dueAfter, installmentStatus, lastClose } from './cards'
import { monthSummary, totals } from './finance'
import { availableToSpend } from './planning'
import type { Account, Data, Transaction } from './types'
import { demoStore } from '../data/demo'

const card: Account = { id: 'c', name: 'Card', institution: '', type: 'credit', opening_balance: 0, owner_label: '', color: '', archived: false,
  credit_limit: 100_000, statement_day: 15, due_day: 5, min_percent: 3, min_amount: 500, tracked_since: '2026-01-01' }
const bank: Account = { ...card, id: 'b', type: 'savings', opening_balance: 500_000 }
const tx = (o: Partial<Transaction>): Transaction => ({
  id: Math.random().toString(), type: 'expense', amount: 100, date: '2026-12-10', time: '12:00', account_id: 'c',
  to_account_id: null, category_id: null, merchant: '', payment_method: '', description: '', notes: '', tags: [],
  fund_id: null, fund_withdraw: false, ...o,
})
const data = (transactions: Transaction[] = [], extra: Partial<Data> = {}): Data => ({
  accounts: [bank, card], categories: [], transactions, funds: [], fund_entries: [], budgets: [], recurring: [], installments: [], ...extra,
})
const pay = (amount: number, date: string) => tx({ type: 'transfer', account_id: 'b', to_account_id: 'c', amount, date })

describe('card dates', () => {
  it('handle month ends, leap years and year changes', () => {
    expect(lastClose(31, '2027-03-01')).toBe('2027-02-28')
    expect(lastClose(31, '2028-03-01')).toBe('2028-02-29')
    expect(lastClose(15, '2027-01-10')).toBe('2026-12-15')
    expect(dueAfter('2026-12-15', 5)).toBe('2027-01-05')
    expect(dueAfter('2026-12-05', 28)).toBe('2026-12-28')
    expect(dueAfter('2027-01-31', 30)).toBe('2027-02-28')
  })
})

describe('purchases and payments', () => {
  const buy = tx({ amount: 20_000 })
  it('a purchase is an expense and a liability; paying it adds no expense', () => {
    let d = data([buy])
    expect(monthSummary(d.transactions, '2026-12').expense).toBe(20_000)
    expect(totals(d.accounts, d.transactions)).toMatchObject({ cash: 500_000, cards: 20_000, netWorth: 480_000 })
    expect(cardSummary(d, card, '2026-12-12').availableCredit).toBe(80_000)
    d = data([buy, pay(20_000, '2026-12-20')])
    expect(monthSummary(d.transactions, '2026-12').expense).toBe(20_000)
    expect(totals(d.accounts, d.transactions)).toMatchObject({ cash: 480_000, cards: 0, netWorth: 480_000 })
  })
  it('tracks a statement from due to paid', () => {
    expect(cardSummary(data([buy]), card, '2026-12-20')).toMatchObject({ state: 'due', amountDue: 20_000, minimum: 600, dueDate: '2027-01-05', daysLeft: 16 })
    expect(cardSummary(data([buy, pay(5_000, '2026-12-21')]), card, '2026-12-22').amountDue).toBe(15_000)
    expect(cardSummary(data([buy, pay(20_000, '2026-12-21')]), card, '2026-12-22').state).toBe('paid')
  })
  it('flags overdue amounts, including after the next statement closes', () => {
    expect(cardSummary(data([buy]), card, '2027-01-06')).toMatchObject({ state: 'overdue', pastDue: 20_000 })
    expect(cardSummary(data([buy]), card, '2027-01-20')).toMatchObject({ state: 'overdue', pastDue: 20_000, dueDate: '2027-02-05' })
  })
  it('does not call an opening amount overdue on a newly added card', () => {
    const fresh = { ...card, opening_balance: -9_000, tracked_since: '2026-12-10' }
    const d = data([], { accounts: [bank, fresh] })
    expect(cardSummary(d, fresh, '2026-12-12').state).toBe('none')
    expect(cardSummary(d, fresh, '2026-12-16')).toMatchObject({ state: 'due', amountDue: 9_000, pastDue: 0 })
  })
  it('cash needed for the card is taken out of Available to Spend once', () => {
    expect(availableToSpend(data([buy]), '2026-12-20').available).toBe(480_000)
    expect(availableToSpend(data([buy, pay(20_000, '2026-12-20')]), '2026-12-20').available).toBe(480_000)
  })
})

describe('installments', () => {
  const buy = tx({ id: 'p', amount: 10_000 })
  const plan = { id: 'i', card_id: 'c', transaction_id: 'p', name: 'Phone', total: 10_000, months: 3, start_date: '2026-12-10' }
  const d = data([buy], { installments: [plan] })
  it('owes it all but bills one month per statement', () => {
    expect(cardSummary(d, card, '2026-12-20')).toMatchObject({ owed: 10_000, amountDue: 3_333 })
    expect(installmentStatus(d, plan, '2026-12-20')).toMatchObject({ monthly: 3_333, billed: 1, remaining: 2, unbilled: 6_667, endDate: '2027-02-15' })
    expect(installmentStatus(d, plan, '2027-02-15')).toMatchObject({ billed: 3, unbilled: 0 })
    expect(availableToSpend(d, '2026-12-20').cards).toBe(3_333)
    expect(monthSummary(d.transactions, '2026-12').expense).toBe(10_000)
  })
  it('adds each month to the statement and clears when paid', () => {
    const paid = data([buy, pay(3_333, '2026-12-28'), pay(3_333, '2027-01-28')], { installments: [plan] })
    expect(cardSummary(paid, card, '2027-01-20').amountDue).toBe(3_333)
    expect(cardSummary(paid, card, '2027-02-20')).toMatchObject({ amountDue: 3_334, pastDue: 0 })
  })
  it('is removed when its purchase is deleted', async () => {
    const store = demoStore()
    await store.saveTransaction({ ...buy, id: 'zz' })
    await store.put('installments', [{ ...plan, transaction_id: 'zz' }])
    await store.deleteTransaction('zz')
    expect((await store.load()).installments.some((i) => i.id === 'i')).toBe(false)
  })
})

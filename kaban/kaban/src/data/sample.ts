import type { Account, Budget, Category, Data, Fund, FundEntry, Recurring, Transaction } from '../lib/types'
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from './defaults'
import { manilaNow, shiftMonth } from '../lib/dates'

/** Entirely made-up figures for trying the app out. */
export function sampleData(): Data {
  const categories: Category[] = []
  const id: Record<string, string> = {}
  const addCat = (name: string, kind: Category['kind'], parent: string | null, order: number) => {
    const c = { id: crypto.randomUUID(), name, kind, parent_id: parent, sort_order: order }
    categories.push(c)
    id[name] = c.id
    return c.id
  }
  Object.entries(EXPENSE_CATEGORIES).forEach(([p, kids], i) => {
    const pid = addCat(p, 'expense', null, i)
    kids.forEach((k, j) => addCat(k, 'expense', pid, j))
  })
  INCOME_CATEGORIES.forEach((n, i) => addCat(n, 'income', null, i))

  const acct = (name: string, institution: string, type: Account['type'], opening: number, color: string): Account =>
    ({ id: crypto.randomUUID(), name, institution, type, opening_balance: opening, owner_label: 'Me', color, archived: false })
  const payroll = acct('Payroll', 'BPI', 'savings', 2500000, '#9b3d3d')
  const wallet = acct('Wallet', 'GCash', 'ewallet', 300000, '#3565a8')
  const cash = acct('Cash on hand', '', 'cash', 200000, '#3e6b52')
  const fund = acct('Index fund', 'Sample broker', 'investment', 5000000, '#7a5ea8')

  const now = manilaNow().date
  const thisMonth = now.slice(0, 7)
  const transactions: Transaction[] = []
  const tx = (month: string, day: number, type: Transaction['type'], amount: number, from: Account,
    merchant: string, category: string | null, to: Account | null = null) => {
    const date = `${month}-${String(day).padStart(2, '0')}`
    if (date > now) return
    transactions.push({
      id: crypto.randomUUID(), type, amount, date, time: '12:00', account_id: from.id,
      to_account_id: to?.id ?? null, category_id: category ? id[category] : null,
      merchant, payment_method: '', description: '', notes: '', tags: [], fund_id: null, fund_withdraw: false,
    })
  }
  for (const m of [shiftMonth(thisMonth, -1), thisMonth]) {
    const extra = m === thisMonth ? 0 : 65000
    tx(m, 1, 'income', 6000000, payroll, 'Sample Employer', 'Salary')
    tx(m, 2, 'expense', 1500000, payroll, 'Landlord', 'Rent')
    tx(m, 3, 'transfer', 800000, payroll, '', null, wallet)
    tx(m, 4, 'expense', 420050 + extra, wallet, 'Supermarket', 'Groceries')
    tx(m, 6, 'expense', 289900, payroll, 'Power company', 'Electricity')
    tx(m, 9, 'expense', 38500, wallet, 'Ride', 'Grab')
    tx(m, 12, 'expense', 125000, cash, 'Dinner out', 'Eating out')
    tx(m, 15, 'transfer', 500000, payroll, '', null, fund)
    tx(m, 20, 'expense', 180000, wallet, 'Gym', 'Gym')
  }
  const emergency: Fund = { id: crypto.randomUUID(), kind: 'goal', name: 'Emergency fund', target_amount: 15000000,
    target_date: null, monthly_contribution: 500000, account_id: payroll.id, status: 'active' }
  const insurance: Fund = { id: crypto.randomUUID(), kind: 'sinking', name: 'Annual insurance', target_amount: 2400000,
    target_date: `${shiftMonth(thisMonth, 8)}-01`, monthly_contribution: 200000, account_id: payroll.id, status: 'active' }
  const entry = (f: Fund, amount: number): FundEntry =>
    ({ id: crypto.randomUUID(), fund_id: f.id, amount, date: `${shiftMonth(thisMonth, -1)}-15`, note: 'Starting amount' })
  const budget = (name: string, amount: number): Budget => ({ id: crypto.randomUUID(), category_id: id[name],
    period: 'monthly', start_date: `${shiftMonth(thisMonth, -1)}-01`, amount, recurring: true, rollover: false })
  const nextMonth = shiftMonth(thisMonth, 1)
  const repeat = (merchant: string, category: string, amount: number, day: string): Recurring => ({
    id: crypto.randomUUID(), type: 'expense', amount, account_id: payroll.id, to_account_id: null, category_id: id[category],
    fund_id: null, fund_withdraw: false, merchant, frequency: 'monthly', next_date: `${nextMonth}-${day}`,
    anchor_day: Number(day), active: true,
  })
  const card: Account = { ...acct('Sample card', 'BDO', 'credit', -850000, '#4b5157'), credit_limit: 10000000,
    statement_day: 20, due_day: 10, min_percent: 3, min_amount: 50000, tracked_since: `${shiftMonth(thisMonth, -1)}-01` }
  return {
    accounts: [payroll, wallet, cash, fund, card], categories, transactions,
    installments: [], funds: [emergency, insurance], fund_entries: [entry(emergency, 3000000), entry(insurance, 800000)],
    budgets: [budget('Household', 2500000), budget('Lifestyle', 600000), budget('Transportation', 300000)],
    recurring: [repeat('Landlord', 'Rent', 1500000, '02'), repeat('Internet provider', 'Internet', 169900, '10')],
  }
}

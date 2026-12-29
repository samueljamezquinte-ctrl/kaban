import type { Account, Category, Data, Transaction } from '../lib/types'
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
      merchant, payment_method: '', description: '', notes: '', tags: [],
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
  return { accounts: [payroll, wallet, cash, fund], categories, transactions }
}

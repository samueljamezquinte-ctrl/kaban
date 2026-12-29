export type AccountType = 'savings' | 'checking' | 'digital' | 'ewallet' | 'cash' | 'investment' | 'other' | 'credit' | 'loan'
export type TxType = 'expense' | 'income' | 'transfer' | 'adjustment'

export interface Account {
  id: string
  name: string
  institution: string
  type: AccountType
  opening_balance: number // centavos
  owner_label: string
  color: string
  archived: boolean
  // Credit cards only
  credit_limit?: number | null
  statement_day?: number | null
  due_day?: number | null
  min_percent?: number | null // whole percent
  min_amount?: number | null // centavos
  tracked_since?: string | null // when the card was added to Kaban
}

export interface Installment {
  id: string
  card_id: string
  transaction_id: string | null // the recorded purchase, if any
  name: string
  total: number
  months: number
  start_date: string
}

export interface Category {
  id: string
  parent_id: string | null
  kind: 'expense' | 'income'
  name: string
  sort_order: number
}

export interface Transaction {
  id: string
  type: TxType
  amount: number // centavos; positive, except adjustments which may be negative
  date: string // YYYY-MM-DD (Manila)
  time: string // HH:MM
  account_id: string
  to_account_id: string | null
  category_id: string | null
  merchant: string
  payment_method: string
  description: string
  notes: string
  tags: string[]
  fund_id: string | null
  fund_withdraw: boolean
  pending?: string // not yet in the database: 'waiting' or the reason it failed
}

export interface Fund {
  id: string
  kind: 'goal' | 'sinking'
  name: string
  target_amount: number
  target_date: string | null
  monthly_contribution: number
  account_id: string | null
  status: 'active' | 'paused' | 'archived'
}

export interface FundEntry { id: string; fund_id: string; amount: number; date: string; note: string }

export interface Budget {
  id: string
  category_id: string
  period: 'monthly' | 'weekly'
  start_date: string // first day of the month, or the Monday of the week
  amount: number
  recurring: boolean
  rollover: boolean
}

export type Frequency = 'weekly' | 'monthly' | 'yearly'
export interface Recurring {
  id: string
  type: 'expense' | 'income' | 'transfer'
  amount: number
  account_id: string
  to_account_id: string | null
  category_id: string | null
  fund_id: string | null
  fund_withdraw: boolean
  merchant: string
  frequency: Frequency
  next_date: string
  anchor_day: number
  active: boolean
}

export interface Person { id: string; name: string; role: 'owner' | 'member'; you: boolean }

export interface Data {
  people?: Person[] // household members; signed-in mode only
  accounts: Account[]
  categories: Category[]
  transactions: Transaction[]
  funds: Fund[]
  fund_entries: FundEntry[]
  budgets: Budget[]
  recurring: Recurring[]
  installments: Installment[]
}

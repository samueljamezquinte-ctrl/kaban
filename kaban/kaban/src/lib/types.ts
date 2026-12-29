export type AccountType = 'savings' | 'checking' | 'digital' | 'ewallet' | 'cash' | 'investment' | 'other'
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
}

export interface Data {
  accounts: Account[]
  categories: Category[]
  transactions: Transaction[]
}

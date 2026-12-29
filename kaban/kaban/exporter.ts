import type { Data } from './types'
import { balances, isDebt } from './finance'
import { budgetLine } from './planning'
import { fundBalance } from './planning'
import { cardSummary } from './cards'
import { monthReport, yearReport } from './reports'
import { toInput } from './money'
import { formatDate, monthLabel } from './dates'

export interface Money { money: number }
export type Value = string | number | Money
export interface Sheet { title: string; headers: string[]; rows: Value[][] }
const $ = (money: number): Money => ({ money })
const isMoney = (v: Value): v is Money => typeof v === 'object'

export type Dataset = 'transactions' | 'accounts' | 'month' | 'year' | 'budgets' | 'goals' | 'sinking' | 'cards'
export const DATASETS: Record<Dataset, string> = {
  transactions: 'Transactions', accounts: 'Accounts', month: 'Monthly report', year: 'Annual report',
  budgets: 'Budgets', goals: 'Savings goals', sinking: 'Sinking funds', cards: 'Credit cards',
}

export function buildSheet(data: Data, kind: Dataset, month: string, today: string): Sheet {
  const account = new Map(data.accounts.map((a) => [a.id, a.name]))
  const cat = new Map(data.categories.map((c) => [c.id, c]))
  if (kind === 'transactions') {
    return { title: 'Transactions', headers: ['Date', 'Time', 'Type', 'Amount', 'Account', 'To account', 'Category', 'Subcategory', 'Merchant', 'Payment method', 'Description', 'Notes', 'Tags'],
      rows: [...data.transactions].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)).map((t) => {
        const c = t.category_id ? cat.get(t.category_id) : undefined
        const parent = c?.parent_id ? cat.get(c.parent_id) : c
        return [t.date, t.time, t.type, $(t.amount), account.get(t.account_id) ?? '', account.get(t.to_account_id ?? '') ?? '',
          parent?.name ?? '', c?.parent_id ? c.name : '', t.merchant, t.payment_method, t.description, t.notes, t.tags.join(', ')]
      }) }
  }
  if (kind === 'accounts') {
    const bal = balances(data.accounts, data.transactions)
    return { title: 'Accounts', headers: ['Name', 'Institution', 'Type', 'Owner', 'Balance (debts negative)', 'Archived'],
      rows: data.accounts.map((a) => [a.name, a.institution, a.type, a.owner_label, $(bal.get(a.id) ?? 0), a.archived ? 'Yes' : 'No']) }
  }
  if (kind === 'month') {
    const r = monthReport(data, month)
    return { title: `Monthly report ${monthLabel(month)}`, headers: ['Item', 'Amount'], rows: [
      ['Income', $(r.income)], ['Expenses', $(r.expense)], ['Cash flow', $(r.cashFlow)], ['Put into savings', $(r.saved)],
      ['Invested', $(r.invested)], ['Card spending', $(r.cardSpend)], ['Savings rate', r.savingsRate === null ? '-' : `${r.savingsRate}%`],
      ...r.categories.map((c): Value[] => [`Spending: ${c.name}`, $(c.total)]),
    ] }
  }
  if (kind === 'year') {
    const y = yearReport(data, Number(month.slice(0, 4)), today)
    return { title: `Annual report ${y.year}`, headers: ['Item', 'Amount'], rows: [
      ['Total income', $(y.income)], ['Total expenses', $(y.expense)], ['Average monthly spending', $(y.averageSpend)],
      ['Put into savings', $(y.saved)], ['Invested', $(y.invested)], ['Savings rate', y.savingsRate === null ? '-' : `${y.savingsRate}%`],
      ['Debt reduction (negative means debt grew)', $(y.debtReduction)],
      ...y.months.flatMap((m): Value[][] => [[`${monthLabel(m.month)} income`, $(m.income)], [`${monthLabel(m.month)} expenses`, $(m.expense)]]),
      ...y.netWorth.map((n): Value[] => [`Net worth end of ${monthLabel(n.month)}`, $(n.value)]),
      ...y.categories.map((c): Value[] => [`Spending: ${c.name}`, $(c.total)]),
    ] }
  }
  if (kind === 'budgets') {
    const start = `${month}-01`
    return { title: `Budgets ${monthLabel(month)}`, headers: ['Category', 'Budget', 'Rolled over', 'Spent', 'Remaining'],
      rows: data.categories.filter((c) => c.kind === 'expense').map((c) => ({ c, l: budgetLine(data, c.id, 'monthly', start) }))
        .filter((x) => x.l.set).map(({ c, l }) => [c.parent_id ? `${cat.get(c.parent_id)?.name} / ${c.name}` : c.name, $(l.budget), $(l.carried), $(l.spent), $(l.remaining)]) }
  }
  if (kind === 'goals' || kind === 'sinking') {
    return { title: DATASETS[kind], headers: ['Name', 'Target', 'Saved', 'Remaining', 'Monthly', 'Target date', 'Account', 'Status'],
      rows: data.funds.filter((f) => f.kind === (kind === 'goals' ? 'goal' : 'sinking')).map((f) => {
        const b = fundBalance(data, f.id)
        return [f.name, $(f.target_amount), $(b), $(Math.max(0, f.target_amount - b)), $(f.monthly_contribution),
          f.target_date ? formatDate(f.target_date) : '', account.get(f.account_id ?? '') ?? '', f.status]
      }) }
  }
  return { title: 'Credit cards', headers: ['Card', 'Bank', 'Limit', 'Outstanding', 'Available', 'Still to pay', 'Due date', 'Status'],
    rows: data.accounts.filter((a) => isDebt(a) && a.type === 'credit').map((a) => {
      const s = cardSummary(data, a, today)
      return [a.name, a.institution, $(s.limit), $(s.owed), $(s.availableCredit), $(s.amountDue), formatDate(s.dueDate), s.state]
    }) }
}

// Text starting with = + - @ could run as a formula when opened in Excel.
const safe = (s: string) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s)

export function toCsv(sheet: Sheet): string {
  const cell = (v: Value) => {
    const s = isMoney(v) ? toInput(v.money) : typeof v === 'number' ? String(v) : safe(v)
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return '\uFEFF' + [sheet.headers, ...sheet.rows].map((r) => r.map(cell).join(',')).join('\r\n')
}

export function toJson(sheet: Sheet): string {
  return JSON.stringify(sheet.rows.map((r) => Object.fromEntries(sheet.headers.map((h, i) => {
    const v = r[i]
    return [h, isMoney(v) ? toInput(v.money) : v]
  }))), null, 1)
}

export async function toXlsx(sheet: Sheet): Promise<Blob> {
  const { default: write } = await import('write-excel-file/browser')
  const data = [
    sheet.headers.map((h) => ({ value: h, fontWeight: 'bold' as const })),
    // Text cells are typed as text, so Excel never runs them as formulas.
    ...sheet.rows.map((r) => r.map((v) => isMoney(v) ? { value: v.money / 100, type: Number, format: '#,##0.00' }
      : typeof v === 'number' ? { value: v, type: Number } : { value: v, type: String })),
  ]
  return write(data as never, { columns: sheet.headers.map(() => ({ width: 18 })) } as never).toBlob()
}

export async function toPdf(sheet: Sheet): Promise<Blob> {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const doc = new jsPDF({ orientation: sheet.headers.length > 5 ? 'landscape' : 'portrait' })
  doc.setFontSize(14)
  doc.text(`Kaban - ${sheet.title}`, 14, 14)
  doc.setFontSize(9)
  doc.text('Amounts in Philippine pesos (PHP)', 14, 20)
  autoTable(doc, {
    startY: 24, head: [sheet.headers], styles: { fontSize: 8 }, headStyles: { fillColor: [62, 107, 82] },
    body: sheet.rows.map((r) => r.map((v) => isMoney(v) ? { content: `${v.money < 0 ? '-' : ''}${Number(toInput(Math.abs(v.money)).split('.')[0]).toLocaleString('en-PH')}.${toInput(v.money).split('.')[1]}`, styles: { halign: 'right' as const } } : String(v))),
  })
  return doc.output('blob')
}

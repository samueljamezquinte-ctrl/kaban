import { describe, expect, it } from 'vitest'
import { findDuplicates, guessMapping, importIds, parseCsv, parseDate, parseMoney, parseRows } from './importer'
import { makeBackup, parseBackup, planRestore, TABLES } from './backup'
import { buildSheet, toCsv, toPdf, toXlsx } from './exporter'
import { change, monthReport, yearReport } from './reports'
import { demoStore } from '../data/demo'
import { balances, totals } from './finance'
import type { Data, Transaction } from './types'

const load = () => demoStore().load()
const csv = 'Statement of account\nDate,Description,Debit,Credit,Balance\n12/28/2026,"Coffee, beans",250.00,,100\n12/28/2026,"Coffee, beans",250.00,,100\n12/29/2026,Salary,,"60,000.00",100\nTotal,,,,\n'

describe('import', () => {
  it('reads quoted CSV, finds the header and columns', () => {
    const rows = parseCsv(csv)
    const m = guessMapping(rows, false)
    expect(m).toMatchObject({ headerRow: 1, date: 0, description: 1, amount: -1, debit: 2, credit: 3, dateOrder: 'mdy' })
    const { ok, bad } = parseRows(rows, m)
    expect(ok.map((r) => [r.date, r.amount, r.out])).toEqual([['2026-12-28', 25_000, true], ['2026-12-28', 25_000, true], ['2026-12-29', 6_000_000, false]])
    expect(bad).toHaveLength(1)
  })
  it('reads the date and money styles banks use', () => {
    expect(parseDate('30/12/2026', 'dmy')).toBe('2026-12-30')
    expect(parseDate('Dec 30, 2026', 'mdy')).toBe('2026-12-30')
    expect(parseDate('30-Dec-26', 'mdy')).toBe('2026-12-30')
    expect(parseDate('2026-02-30', 'mdy')).toBeNull()
    expect(parseMoney('PHP 1,234.50')).toBe(123_450)
    expect(parseMoney('(99.00)')).toBe(-9_900)
    expect(parseMoney('500.00 DR')).toBe(-50_000)
    expect(parseMoney(0.1 + 0.2)).toBe(30)
    expect(parseMoney('12abc')).toBeNull()
  })
  it('importing the same file twice adds nothing', async () => {
    const data = await load()
    const account = data.accounts[0].id
    const rows = parseRows(parseCsv(csv), guessMapping(parseCsv(csv), false)).ok
    const ids = await importIds(account, rows)
    expect(new Set(ids).size).toBe(3) // two identical purchases stay two purchases
    expect(await importIds(account, rows)).toEqual(ids)
    expect(findDuplicates(data, account, rows, ids)).toEqual([null, null, null])
    data.transactions.push(...rows.map((r, i): Transaction => ({ id: ids[i], type: r.out ? 'expense' : 'income', amount: r.amount, date: r.date, time: '12:00',
      account_id: account, to_account_id: null, category_id: null, merchant: r.description, payment_method: '', description: '', notes: '', tags: [], fund_id: null, fund_withdraw: false })))
    expect(findDuplicates(data, account, rows, ids)).toEqual(['imported', 'imported', 'imported'])
  })
  it('flags something you already typed in, once', async () => {
    const data = await load()
    const account = data.accounts[0].id
    data.transactions = [{ ...data.transactions[0], id: 'manual', type: 'expense', account_id: account, amount: 25_000, date: '2026-12-28' }]
    const rows = parseRows(parseCsv(csv), guessMapping(parseCsv(csv), false)).ok
    expect(findDuplicates(data, account, rows, await importIds(account, rows))).toEqual(['similar', null, null])
  })
})

describe('backup and restore', () => {
  const empty = Object.fromEntries(TABLES.map((t) => [t, []])) as unknown as Data
  it('restores everything with the same balances, and restoring again adds nothing', async () => {
    const data = await load()
    const backup = parseBackup(makeBackup(data))
    const { plan, added } = planRestore(empty, backup, false)
    expect(added).toBe(TABLES.reduce((s, t) => s + data[t].length, 0))
    const restored = plan as unknown as Data
    expect([...balances(restored.accounts, restored.transactions)]).toEqual([...balances(data.accounts, data.transactions)])
    expect(planRestore(data, backup, false)).toMatchObject({ added: 0, replaced: 0 })
    expect(planRestore(data, backup, true)).toMatchObject({ added: 0, replaced: 0 })
  })
  it('changes existing records only when asked', async () => {
    const data = await load()
    const backup = parseBackup(makeBackup(data))
    data.transactions[0] = { ...data.transactions[0], amount: 1 }
    expect(planRestore(data, backup, false)).toMatchObject({ added: 0, replaced: 0 })
    expect(planRestore(data, backup, true)).toMatchObject({ added: 0, replaced: 1 })
  })
  it('reuses starter categories in a new account', async () => {
    const data = await load()
    const backup = parseBackup(makeBackup(data))
    const fresh = { ...empty, categories: data.categories.map((c) => ({ ...c, id: `new-${c.id}`, parent_id: c.parent_id && `new-${c.parent_id}` })) }
    const { plan } = planRestore(fresh, backup, false)
    expect(plan.categories).toHaveLength(0)
    expect((plan.transactions as Transaction[]).every((t) => !t.category_id || t.category_id.startsWith('new-'))).toBe(true)
  })
  it('refuses other files', () => {
    expect(() => parseBackup('hello')).toThrow()
    expect(() => parseBackup('{"app":"kaban","version":1,"data":{}}')).toThrow()
  })
})

describe('reports and export', () => {
  it('monthly and yearly totals agree with the records', async () => {
    const data = await load()
    const spent = data.transactions.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0)
    const years = [...new Set(data.transactions.map((t) => Number(t.date.slice(0, 4))))]
    const today = '2027-12-31'
    expect(years.reduce((s, y) => s + yearReport(data, y, today).expense, 0)).toBe(spent)
    const last = yearReport(data, Math.max(...years), today)
    expect(last.netWorth.at(-1)!.value).toBe(totals(data.accounts, data.transactions).netWorth)
    const m = data.transactions[0].date.slice(0, 7)
    expect(monthReport(data, m).categories.reduce((s, c) => s + c.total, 0)).toBe(monthReport(data, m).expense)
    expect(change(0, 5)).toBeNull()
    expect(change(100, 80)).toBe(-20)
  })
  it('CSV keeps amounts exact and neutralises formulas', () => {
    const out = toCsv({ title: 't', headers: ['a', 'b'], rows: [['=HYPERLINK("x")', { money: -5 }]] })
    expect(out).toContain('"\'=HYPERLINK(""x"")",-0.05')
  })
  it('creates Excel and PDF files', async () => {
    const sheet = buildSheet(await load(), 'transactions', '2026-12', '2026-12-30')
    expect((await toPdf(sheet)).size).toBeGreaterThan(1000)
    expect(typeof toXlsx).toBe('function')
  })
})

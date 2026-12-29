import type { Data, Transaction } from './types'
import { evaluateAmount } from './money'

export type Cell = string | number | boolean | Date | null | undefined
export type DateOrder = 'mdy' | 'dmy' | 'ymd'

export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '')
  const first = clean.split('\n').slice(0, 5).join('\n')
  const delimiter = [',', ';', '\t'].map((d) => ({ d, n: first.split(d).length })).sort((a, b) => b.n - a.n)[0].d
  const rows: string[][] = []
  let row: string[] = [], cell = '', quoted = false
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i]
    if (quoted) {
      if (c === '"' && clean[i + 1] === '"') { cell += '"'; i++ }
      else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"' && cell === '') quoted = true
    else if (c === delimiter) { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && clean[i + 1] === '\n') i++
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += c
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }
  return rows.filter((r) => r.some((v) => v.trim()))
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

function iso(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000
  const date = new Date(Date.UTC(y, m - 1, d))
  if (y < 1990 || y > 2100 || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null
  return date.toISOString().slice(0, 10)
}

export function parseDate(value: Cell, order: DateOrder): string | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10)
  const s = String(value ?? '').trim()
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (m) return iso(+m[1], +m[2], +m[3])
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?!\d)/)
  if (m) return order === 'dmy' ? iso(+m[3], +m[2], +m[1]) : iso(+m[3], +m[1], +m[2])
  const word = (w: string) => MONTHS.indexOf(w.slice(0, 3).toLowerCase()) + 1
  m = s.match(/^(\d{1,2})[ -]([A-Za-z]{3,})\.?[ ,-]+(\d{2}|\d{4})/)
  if (m && word(m[2])) return iso(+m[3], word(m[2]), +m[1])
  m = s.match(/^([A-Za-z]{3,})\.? (\d{1,2}),? (\d{4})/)
  if (m && word(m[1])) return iso(+m[3], word(m[1]), +m[2])
  return null
}

/** Picks day-first only when the file proves it. */
export function guessDateOrder(values: Cell[]): DateOrder {
  for (const v of values) {
    const m = String(v ?? '').trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.]/)
    if (m && +m[1] > 12) return 'dmy'
    if (m && +m[2] > 12) return 'mdy'
  }
  return 'mdy'
}

/** Signed centavos. Understands ₱, PHP, commas, (1,000.00), trailing DR/CR. */
export function parseMoney(value: Cell): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? evaluateAmount(value.toFixed(2)) : null
  let s = String(value ?? '').trim().replace(/php|₱|,|\s/gi, '')
  let sign = 1
  if (/^\(.*\)$/.test(s)) { sign = -1; s = s.slice(1, -1) }
  if (/dr$/i.test(s)) { sign = -1; s = s.slice(0, -2) }
  else if (/cr$/i.test(s)) s = s.slice(0, -2)
  if (s.startsWith('-') || s.endsWith('-')) { sign = -sign; s = s.replace(/-/g, '') }
  else if (s.startsWith('+')) s = s.slice(1)
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(s)) return null
  const v = evaluateAmount(s)
  return v === null ? null : v * sign
}

export interface Mapping {
  headerRow: number
  date: number
  description: number
  amount: number // -1 when the file has separate money-out and money-in columns
  debit: number
  credit: number
  category: number
  dateOrder: DateOrder
  positiveIsExpense: boolean
}

export function guessMapping(rows: Cell[][], isCard: boolean): Mapping {
  const names = (r: Cell[]) => r.map((c) => String(c ?? '').toLowerCase())
  let headerRow = rows.slice(0, 20).findIndex((r) => names(r).some((n) => n.includes('date')) && r.length > 1)
  if (headerRow < 0) headerRow = 0
  const h = names(rows[headerRow] ?? [])
  const find = (re: RegExp) => h.findIndex((n) => re.test(n))
  const debit = find(/debit|withdraw|money out/), credit = find(/credit(?! card)|deposit|money in/)
  const amount = debit >= 0 && credit >= 0 ? -1 : find(/amount|amt/)
  const date = Math.max(0, find(/date/))
  return {
    headerRow, date, description: Math.max(0, find(/desc|detail|particular|merchant|narrat|transaction(?! date)|payee/)),
    amount, debit, credit, category: find(/categor/),
    dateOrder: guessDateOrder(rows.slice(headerRow + 1).map((r) => r[date])), positiveIsExpense: isCard,
  }
}

export interface ParsedRow {
  line: number
  date: string
  description: string
  amount: number // always positive
  out: boolean // money leaving the account (or a card purchase)
  category: string
}

export function parseRows(rows: Cell[][], m: Mapping): { ok: ParsedRow[]; bad: number[] } {
  const ok: ParsedRow[] = [], bad: number[] = []
  rows.slice(m.headerRow + 1).forEach((r, i) => {
    const line = m.headerRow + i + 2
    const date = parseDate(r[m.date], m.dateOrder)
    let amount: number | null = null, out = true
    if (m.amount >= 0) {
      const v = parseMoney(r[m.amount])
      if (v) { amount = Math.abs(v); out = m.positiveIsExpense ? v > 0 : v < 0 }
    } else {
      const d = parseMoney(r[m.debit]), c = parseMoney(r[m.credit])
      if (d) { amount = Math.abs(d); out = true } else if (c) { amount = Math.abs(c); out = false }
    }
    if (!date || !amount) return void bad.push(line)
    ok.push({ line, date, amount, out, description: String(r[m.description] ?? '').trim(), category: m.category >= 0 ? String(r[m.category] ?? '').trim() : '' })
  })
  return { ok, bad }
}

/** The same statement line always produces the same id, so it cannot be imported twice. */
export async function importIds(accountId: string, rows: ParsedRow[]): Promise<string[]> {
  const seen = new Map<string, number>()
  return Promise.all(rows.map((r) => {
    const base = [accountId, r.date, r.out ? -r.amount : r.amount, r.description.toLowerCase().replace(/\s+/g, ' ')].join('|')
    const n = seen.get(base) ?? 0
    seen.set(base, n + 1)
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${base}|${n}`)).then((buf) => {
      const h = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
    })
  }))
}

export type Duplicate = 'imported' | 'similar' | null

/** 'imported': this exact line is already in. 'similar': same date and amount on this account. */
export function findDuplicates(data: Data, accountId: string, rows: ParsedRow[], ids: string[]): Duplicate[] {
  const existing = new Set(data.transactions.map((t) => t.id))
  const used = new Set<string>(ids.filter((id) => existing.has(id)))
  const goesOut = (t: Transaction) => (t.type === 'expense' || (t.type === 'transfer' && t.account_id === accountId))
  return rows.map((r, i) => {
    if (existing.has(ids[i])) return 'imported'
    const match = data.transactions.find((t) => !used.has(t.id) && (t.account_id === accountId || t.to_account_id === accountId) &&
      t.type !== 'adjustment' && t.date === r.date && t.amount === r.amount && goesOut(t) === r.out)
    if (!match) return null
    used.add(match.id)
    return 'similar'
  })
}

/** Category by name in the file, otherwise what you used for this merchant before. */
export function suggestCategory(data: Data, row: ParsedRow): string | null {
  const kind = row.out ? 'expense' : 'income'
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
  const named = row.category && data.categories.find((c) => c.kind === kind && same(c.name, row.category))
  if (named) return named.id
  const past = row.description && [...data.transactions].reverse()
    .find((t) => t.type === kind && t.category_id && same(t.merchant, row.description))
  return past ? past.category_id : null
}

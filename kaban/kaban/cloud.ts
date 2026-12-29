import type { SupabaseClient } from '@supabase/supabase-js'
import type { Account, Budget, Category, Fund, FundEntry, Installment, Person, Recurring, Transaction } from '../lib/types'
import { pick } from './store'
import type { Remote } from './offline'

/** Reads every row. Supabase returns at most ~1,000 per request, so keep asking. */
export async function fetchAll<T>(db: SupabaseClient, table: string): Promise<T[]> {
  const rows: T[] = []
  for (;;) {
    const { data, error } = await db.from(table).select('*').order('id').range(rows.length, rows.length + 999)
    if (error) {
      if (/funds|fund_entries|budgets|recurring|installments/.test(error.message))
        throw new Error('The database needs an update. Run the newest script in supabase/migrations. (' + error.message + ')')
      throw new Error(error.message)
    }
    if (!data.length) return rows
    rows.push(...(data as T[]))
  }
}

const userId = async (db: SupabaseClient) => (await db.auth.getSession()).data.session?.user.id ?? ''

async function people(db: SupabaseClient): Promise<Person[]> {
  const me = await userId(db)
  const members = await db.from('household_members').select('user_id, role')
  if (members.error) throw new Error(members.error.message)
  const profiles = await db.from('profiles').select('id, display_name')
  if (profiles.error) throw new Error(profiles.error.message)
  return members.data.map((m) => ({
    id: m.user_id, role: m.role, you: m.user_id === me,
    name: profiles.data.find((p) => p.id === m.user_id)?.display_name ?? '',
  }))
}

export function householdApi(db: SupabaseClient) {
  const rpc = async (name: string, args?: object) => {
    const { data, error } = await db.rpc(name, args)
    if (error) throw new Error(/could not find the function/i.test(error.message) ? 'Run 0004_household.sql in Supabase first.' : error.message)
    return data
  }
  return {
    async setName(display_name: string) {
      const { error } = await db.from('profiles').upsert({ id: await userId(db), display_name })
      if (error) throw new Error(error.message)
    },
    invite: async () => (await rpc('create_invite')) as string,
    join: async (invite: string) => { await rpc('join_household', { invite }) },
    end: async (who: string) => { await rpc('end_membership', { who }) },
  }
}
export type HouseholdApi = ReturnType<typeof householdApi>

export function cloudStore(db: SupabaseClient): Remote {
  let householdId: string | null = null
  const household = async () => {
    if (householdId) return householdId
    const { data, error } = await db.from('household_members')
      .select('household_id').eq('user_id', await userId(db)).limit(1).single()
    if (error) throw new Error('Could not find your household. Was the database script run? ' + error.message)
    return (householdId = data.household_id as string)
  }
  const ok = ({ error }: { error: { message: string } | null }) => {
    if (error) throw new Error(error.message)
  }
  const put = async (table: string, rows: object[]) => {
    const household_id = await household()
    for (let i = 0; i < rows.length; i += 500) {
      ok(await db.from(table).upsert(rows.slice(i, i + 500).map((r) => ({ ...r, household_id }))))
    }
  }

  // After opening offline the sign-in may not be renewed yet. Treat that like no connection and retry.
  const signedIn = async () => {
    if (!(await userId(db))) throw new Error('Failed to fetch: waiting to renew your sign-in.')
  }

  return {
    async load() {
      await signedIn()
      const [funds, fund_entries, budgets, recurring, installments] = await Promise.all([
        fetchAll<Fund>(db, 'funds'), fetchAll<FundEntry>(db, 'fund_entries'),
        fetchAll<Budget>(db, 'budgets'), fetchAll<Recurring>(db, 'recurring'),
        fetchAll<Installment>(db, 'installments'),
      ])
      const [accounts, categories, transactions] = await Promise.all([
        fetchAll<Account>(db, 'accounts'),
        fetchAll<Category>(db, 'categories'),
        fetchAll<Transaction>(db, 'transactions'),
      ])
      // Database sends times as HH:MM:SS
      return { people: await people(db), funds, fund_entries, budgets, recurring, installments, accounts, categories, transactions: transactions.map((t) => ({ ...t, time: t.time.slice(0, 5) })) }
    },
    saveAccount: (a) => put('accounts', [pick('accounts', a)]),
    saveTransaction: (t) => put('transactions', [pick('transactions', t)]),
    saveCategories: (cs) => put('categories', cs.map((c) => pick('categories', c))),
    put: (table, rows) => put(table, rows.map((r) => pick(table, r))),
    async insertOnce(table, row) {
      await signedIn()
      ok(await db.from(table).upsert({ ...row, household_id: await household() }, { onConflict: 'id', ignoreDuplicates: true }))
    },
    async advanceRecurring(id, next_date) {
      await signedIn()
      ok(await db.from('recurring').update({ next_date }).eq('id', id).lt('next_date', next_date))
    },
    async remove(table, id) { ok(await db.from(table).delete().eq('id', id)) },
    async deleteTransaction(id) { ok(await db.from('transactions').delete().eq('id', id)) },
    async deleteCategory(id) { ok(await db.from('categories').delete().eq('id', id)) },
  }
}

import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { createClient, type Session } from '@supabase/supabase-js'
import { Home as HomeIcon, ListOrdered, Menu, Plus, Target, Wallet } from 'lucide-react'
import type { Account, Data, Transaction } from './lib/types'
import { balances } from './lib/finance'
import type { Store } from './data/store'
import { demoStore } from './data/demo'
import { cloudStore, householdApi } from './data/cloud'
import { idbLocal, isNetworkError, offlineStore, type OfflineStore, type Pending } from './data/offline'
import { SyncBar } from './ui/SyncBar'
import { HideContext } from './ui/kit'
import { TransactionForm } from './ui/TransactionForm'
import { AccountForm } from './ui/AccountForm'
import { Home } from './screens/Home'
import { Activity, NO_FILTERS } from './screens/Activity'
import { Accounts } from './screens/Accounts'
import { Categories } from './screens/Categories'
import { More, type Theme } from './screens/More'
import { Auth } from './screens/Auth'
import { Goals } from './screens/Goals'
import { Budgets } from './screens/Budgets'
import { RecurringList } from './screens/RecurringList'
import { Upcoming } from './ui/Upcoming'
import { advance } from './lib/planning'
import { Cards } from './screens/Cards'

// Charts and file tools are large, so they load only when opened.
const Reports = lazy(() => import('./screens/Reports'))
const ImportExport = lazy(() => import('./screens/ImportExport'))
const Household = lazy(() => import('./screens/Household'))

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
// Give up on a stalled connection so the entry can be queued instead of hanging.
const timedFetch: typeof fetch = (input, init) => fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(15000) })
const db = url && key ? createClient(url, key, { global: { fetch: timedFetch } }) : null
const local = idbLocal()

interface User { id: string; email: string }
const USER_KEY = 'kaban-user'
const savedUser = (): User | null => {
  try {
    // Supabase removes its token on sign-out. While it's there, this device is still signed in.
    const signedIn = Object.keys(localStorage).some((k) => /^sb-.*-auth-token$/.test(k))
    return signedIn ? JSON.parse(localStorage.getItem(USER_KEY) ?? 'null') : null
  } catch { return null }
}

function usePref<T>(name: string, initial: T): [T, (v: T) => void] {
  const [value, set] = useState<T>(() => {
    try { return JSON.parse(localStorage.getItem(name) ?? 'null') ?? initial } catch { return initial }
  })
  return [value, useCallback((v: T) => {
    set(v)
    try { localStorage.setItem(name, JSON.stringify(v)) } catch { /* ignore */ }
  }, [name])]
}

export default function App() {
  const [sample, setSample] = usePref('kaban-sample-mode', false)
  const [theme, setTheme] = usePref<Theme>('kaban-theme', 'system')
  const [session, setSession] = useState<Session | null>(null)
  const [authReady, setAuthReady] = useState(!db)
  const [recovery, setRecovery] = useState(false)

  useEffect(() => {
    const dark = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const on = theme === 'dark' || (theme === 'system' && dark.matches)
      document.documentElement.classList.toggle('dark', on)
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', on ? '#141617' : '#f7f6f2')
    }
    apply()
    dark.addEventListener('change', apply)
    return () => dark.removeEventListener('change', apply)
  }, [theme])

  useEffect(() => {
    if (!db) return
    const { data } = db.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      if (s) localStorage.setItem(USER_KEY, JSON.stringify({ id: s.user.id, email: s.user.email ?? '' }))
      if (event === 'SIGNED_OUT') localStorage.removeItem(USER_KEY)
      setSession(s)
      setAuthReady(true)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  // Opening the app without signal can't refresh the session; use this device's saved sign-in.
  const user: User | null = session ? { id: session.user.id, email: session.user.email ?? '' } : savedUser()
  const userId = user?.id
  const demo = useMemo(() => (sample ? demoStore() : null), [sample])
  const offline = useMemo(() => (!demo && db && userId ? offlineStore(cloudStore(db), local, userId) : null), [demo, userId])
  const store: Store | null = demo ?? offline

  if (!authReady && !user) return <p className="p-8 text-center text-muted">Loading…</p>
  if (!store || (recovery && !sample))
    return <Auth db={db} recovery={recovery} onRecovered={() => setRecovery(false)} onSample={() => setSample(true)} />

  return (
    <Main key={sample ? 'sample' : userId} store={store} theme={theme} setTheme={setTheme}
      email={sample ? null : user?.email ?? ''} offline={sample ? null : offline}
      onExit={async () => {
        if (sample) return setSample(false)
        await offline?.forget().catch(() => {}) // waiting entries stay until you sign in again
        localStorage.removeItem(USER_KEY)
        await db?.auth.signOut({ scope: 'local' })
        // With no signal Supabase keeps its token, so remove it here too.
        Object.keys(localStorage).filter((k) => /^sb-.*-auth-token$/.test(k)).forEach((k) => localStorage.removeItem(k))
        setSession(null)
      }}
      onReset={demo ? demo.reset : undefined} />
  )
}

type Tab = 'home' | 'activity' | 'accounts' | 'goals' | 'more' | 'categories' | 'budgets' | 'recurring' | 'cards' | 'reports' | 'files' | 'household'
interface MainProps {
  store: Store; theme: Theme; setTheme: (t: Theme) => void
  email: string | null; onExit: () => void; onReset?: () => void
  offline: OfflineStore | null
}

function Main({ store, theme, setTheme, email, onExit, onReset, offline }: MainProps) {
  const [queue, setQueue] = useState<Pending[]>([])
  const [data, setData] = useState<Data | null>(null)
  const [loadError, setLoadError] = useState('')
  const [tab, setTab] = useState<Tab>('home')
  const [filters, setFilters] = useState(NO_FILTERS)
  const [hidden, setHidden] = usePref('kaban-hide', false)
  const [txForm, setTxForm] = useState<{ tx: Transaction | null; preset?: Partial<Transaction> } | null>(null)
  const [acctForm, setAcctForm] = useState<{ account: Account | null; newType?: Account['type'] } | null>(null)
  const [thresholds, setThresholds] = usePref('kaban-alerts', [80, 90, 100])
  const [online, setOnline] = useState(navigator.onLine)

  const reload = useCallback(async () => {
    try { setData(await store.load()); setLoadError('') }
    catch (e) { setLoadError((e as Error).message) }
    if (offline) setQueue(await offline.pending().catch(() => []))
  }, [store, offline])

  // Try again now and then while something is waiting.
  useEffect(() => {
    if (!queue.length) return
    const timer = setInterval(() => { if (navigator.onLine) reload() }, 30000)
    return () => clearInterval(timer)
  }, [queue.length, reload])

  useEffect(() => {
    reload()
    const net = () => { setOnline(navigator.onLine); if (navigator.onLine) reload() }
    const focus = () => { if (document.visibilityState === 'visible') reload() }
    window.addEventListener('online', net)
    window.addEventListener('offline', net)
    document.addEventListener('visibilitychange', focus)
    return () => {
      window.removeEventListener('online', net)
      window.removeEventListener('offline', net)
      document.removeEventListener('visibilitychange', focus)
    }
  }, [reload])

  useEffect(() => { window.scrollTo(0, 0) }, [tab])

  /** Save, then re-read so every figure on screen comes from stored records. */
  const write = async (work: () => Promise<void>) => {
    try { await work() }
    catch (e) {
      if (isNetworkError(e)) throw new Error("You're offline. This change needs internet; adding transactions works offline.")
      throw e
    }
    finally { await reload() }
  }
  const saveTx = (t: Transaction) => write(() => store.saveTransaction(t))
  const openTx = (tx: Transaction) => setTxForm({ tx })
  const pay = (card: Account, amount: number) => {
    const from = data?.accounts.find((a) => !a.archived && ['savings', 'checking', 'digital', 'ewallet', 'cash'].includes(a.type))
    setTxForm({ tx: null, preset: { type: 'transfer', account_id: from?.id ?? '', to_account_id: card.id, amount } })
  }
  const history = (a: Account) => { setFilters({ ...NO_FILTERS, account: a.id }); setTab('activity') }

  if (!data) return (
    <div className="space-y-4 p-8 text-center">
      <p className={loadError ? 'text-neg' : 'text-muted'}>{loadError || 'Loading your records…'}</p>
      {loadError && <><button className="btn" onClick={reload}>Try again</button> <button className="btn" onClick={onExit}>Sign out</button></>}
    </div>
  )

  const noAccounts = !data.accounts.some((a) => !a.archived)
  const nav = [
    ['home', 'Home', HomeIcon], ['activity', 'Activity', ListOrdered],
    ['accounts', 'Accounts', Wallet], ['goals', 'Goals', Target], ['more', 'More', Menu],
  ] as const

  return (
    <HideContext.Provider value={hidden}>
      <div className="mx-auto max-w-md px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-[calc(10rem+env(safe-area-inset-bottom))]">
        {email === null && <p className="mb-3 rounded-xl bg-soft py-2 text-center text-xs font-semibold tracking-wide text-accent">SAMPLE DATA · NOT YOUR REAL MONEY</p>}
        <SyncBar online={online} cloud={email !== null} queue={queue} data={data} onSync={reload}
          onOpen={openTx} onDiscard={async (k) => { await offline?.discard(k); await reload() }} />
        {loadError && <p role="alert" className="mb-3 text-center text-sm text-neg">Couldn't refresh; figures may be out of date. {loadError}</p>}

        {tab === 'home' && <Home data={data} hidden={hidden} toggleHidden={() => setHidden(!hidden)} openTx={openTx}
          goAccounts={() => setTab('accounts')} goActivity={() => { setFilters(NO_FILTERS); setTab('activity') }}
          goBudgets={() => setTab('budgets')} goGoals={() => setTab('goals')} thresholds={thresholds}
          upcoming={<Upcoming data={data} store={store} write={write} onPay={pay} />} />}
        {tab === 'cards' && <Cards data={data} store={store} write={write} onPay={pay} onHistory={history} onBack={() => setTab('more')}
          onEdit={(account) => setAcctForm({ account, newType: 'credit' })} />}
        <Suspense fallback={<p className="p-8 text-center text-muted">Loading…</p>}>
          {tab === 'reports' && <Reports data={data} onBack={() => setTab('more')} />}
          {tab === 'household' && <Household data={data} api={email !== null && db ? householdApi(db) : null} pending={queue.length} write={write}
            saveAccount={(a) => store.saveAccount(a)} onBack={() => setTab('more')}
            onChanged={async () => { await offline?.forget().catch(() => {}); window.location.reload() }} />}
          {tab === 'files' && <ImportExport data={data} store={store} write={write} sample={email === null} onBack={() => setTab('more')} />}
        </Suspense>
        {tab === 'goals' && <Goals data={data} store={store} write={write} />}
        {tab === 'budgets' && <Budgets data={data} store={store} write={write} thresholds={thresholds} setThresholds={setThresholds} onBack={() => setTab('more')} />}
        {tab === 'recurring' && <RecurringList data={data} store={store} write={write} onBack={() => setTab('more')} />}
        {tab === 'activity' && <Activity data={data} filters={filters} setFilters={setFilters} openTx={openTx} />}
        {tab === 'accounts' && <Accounts data={data} onEdit={(account) => setAcctForm({ account })}
          onHistory={history} />}
        {tab === 'more' && <More theme={theme} setTheme={setTheme} hidden={hidden} toggleHidden={() => setHidden(!hidden)}
          openCategories={() => setTab('categories')} openBudgets={() => setTab('budgets')} openCards={() => setTab('cards')} openReports={() => setTab('reports')} openFiles={() => setTab('files')} openHousehold={() => setTab('household')} waiting={queue.length} openRecurring={() => setTab('recurring')} email={email} onExit={onExit}
          onReset={onReset && (() => { onReset(); reload(); setTab('home') })} />}
        {tab === 'categories' && <Categories data={data} onBack={() => setTab('more')}
          onSave={(c) => write(() => store.saveCategories(c))} onDelete={(id) => write(() => store.deleteCategory(id))} />}
      </div>

      <button aria-label="Add transaction" onClick={() => (noAccounts ? setAcctForm({ account: null }) : setTxForm({ tx: null }))}
        className="fixed right-[max(1rem,calc(50%-13rem))] bottom-[calc(5rem+env(safe-area-inset-bottom))] z-20 flex size-16 items-center justify-center rounded-full bg-accent text-onaccent shadow-lg">
        <Plus size={30} />
      </button>

      <nav className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-card pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto grid max-w-md grid-cols-5">
          {nav.map(([id, label, Icon]) => {
            const on = tab === id || (id === 'more' && ['categories', 'budgets', 'recurring', 'cards', 'reports', 'files', 'household'].includes(tab))
            return (
              <button key={id} onClick={() => { if (id === 'activity') setFilters(NO_FILTERS); setTab(id) }} aria-current={on ? 'page' : undefined}
                className={`flex min-h-16 flex-col items-center justify-center gap-1 text-xs ${on ? 'font-semibold text-accent' : 'text-muted'}`}>
                <Icon size={22} />{label}
              </button>
            )
          })}
        </div>
      </nav>

      {txForm && <TransactionForm data={data} initial={txForm.tx} preset={txForm.preset} onSave={saveTx}
        onPlan={(t, months) => {
          const old = data.installments.find((i) => i.transaction_id === t.id)
          if (months >= 2) return write(() => store.put('installments', [{
            id: old?.id ?? t.id, card_id: t.account_id, transaction_id: t.id, name: t.merchant || t.description,
            total: t.amount, months, start_date: t.date,
          }]))
          return old ? write(() => store.remove('installments', old.id)) : Promise.resolve()
        }}
        onDelete={(id) => write(() => store.deleteTransaction(id))}
        onRepeat={(t, frequency) => write(() => {
          const first = {
            id: crypto.randomUUID(), type: t.type as 'expense' | 'income' | 'transfer', amount: t.amount, account_id: t.account_id,
            to_account_id: t.to_account_id, category_id: t.category_id, fund_id: t.fund_id, fund_withdraw: t.fund_withdraw,
            merchant: t.merchant, frequency, next_date: t.date, anchor_day: Number(t.date.slice(8)), active: true,
          }
          return store.put('recurring', [advance(first)])
        })} onClose={() => setTxForm(null)} />}
      {acctForm && <AccountForm initial={acctForm.account} newType={acctForm.newType}
        balance={acctForm.account ? balances(data.accounts, data.transactions).get(acctForm.account.id) ?? 0 : 0}
        people={data.people} onSave={(a) => write(() => store.saveAccount(a))} onAdjust={saveTx} onClose={() => setAcctForm(null)} />}
    </HideContext.Provider>
  )
}

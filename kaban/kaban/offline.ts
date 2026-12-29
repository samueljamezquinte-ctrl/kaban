// Offline entry: new transactions wait in a queue on this device until they reach the database.
import type { Data, Recurring, Transaction } from '../lib/types'
import { pick, type PlanRows, type Store } from './store'

export interface Pending {
  key: string
  table: 'transactions' | 'installments' | 'recurring' | 'advance'
  row: { id: string; [k: string]: unknown }
  error?: string
}
export interface Local { get<T>(key: string): Promise<T | undefined>; set(key: string, value: unknown): Promise<void>; del(key: string): Promise<void> }
export interface Remote extends Store {
  /** Inserts unless that id already exists, so sending twice never duplicates or overwrites. */
  insertOnce(table: 'transactions' | 'installments' | 'recurring', row: object): Promise<void>
  /** Only ever moves the next date forward. */
  advanceRecurring(id: string, nextDate: string): Promise<void>
}

export const isNetworkError = (e: unknown) =>
  /failed to fetch|load failed|networkerror|network request failed|fetch failed|timed? ?out|aborted/i.test((e as Error)?.message ?? '')

export function idbLocal(): Local {
  const open = () => new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open('kaban', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('kv')
    r.onsuccess = () => ok(r.result)
    r.onerror = () => no(r.error)
  })
  const act = async <T,>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest) => {
    const db = await open()
    return new Promise<T>((ok, no) => {
      const t = db.transaction('kv', mode)
      const req = work(t.objectStore('kv'))
      t.oncomplete = () => { db.close(); ok(req.result as T) }
      t.onerror = t.onabort = () => { db.close(); no(t.error ?? new Error('Could not save on this device.')) }
    })
  }
  return {
    get: (k) => act('readonly', (s) => s.get(k)),
    set: async (k, v) => { await act('readwrite', (s) => s.put(v, k)) },
    del: async (k) => { await act('readwrite', (s) => s.delete(k)) },
  }
}

export function offlineStore(remote: Remote, local: Local, userId: string, online = () => navigator.onLine) {
  const queueKey = `queue:${userId}`, cacheKey = `data:${userId}`
  let queue: Pending[] = []
  let cache: Data | undefined
  let chain: Promise<unknown> = Promise.resolve()
  // One queue operation at a time, so two saves can't overwrite each other.
  const locked = <T,>(work: () => Promise<T>): Promise<T> => {
    const next = chain.then(work, work)
    chain = next.catch(() => {})
    return next
  }
  const read = async () => (queue = (await local.get<Pending[]>(queueKey)) ?? [])
  const write = async (next: Pending[]) => { await local.set(queueKey, next); queue = next }
  const enqueue = (table: Pending['table'], row: Pending['row']) => locked(async () => {
    await read()
    const key = `${table}:${row.id}`
    const item = { key, table, row }
    await write(queue.some((p) => p.key === key) ? queue.map((p) => (p.key === key ? item : p)) : [...queue, item])
  })
  const known = async (table: 'transactions' | 'recurring' | 'installments', id: string) => {
    cache ??= await local.get<Data>(cacheKey)
    return !!cache?.[table].some((r) => r.id === id)
  }

  const sync = () => locked(async () => {
    await read()
    for (const item of [...queue]) {
      if (!online()) return
      try {
        if (item.table === 'advance') await remote.advanceRecurring(item.row.id, item.row.next_date as string)
        else await remote.insertOnce(item.table, item.row)
        await write(queue.filter((p) => p.key !== item.key))
      } catch (e) {
        if (isNetworkError(e)) return
        // Kept until it succeeds or you discard it.
        await write(queue.map((p) => (p.key === item.key ? { ...p, error: (e as Error).message } : p)))
      }
    }
  })

  function withPending(data: Data): Data {
    const out = { ...data, transactions: [...data.transactions], recurring: [...data.recurring], installments: [...data.installments] }
    for (const p of queue) {
      if (p.table === 'advance') {
        out.recurring = out.recurring.map((r) => (r.id === p.row.id && r.next_date < (p.row.next_date as string) ? { ...r, next_date: p.row.next_date as string } : r))
        continue
      }
      const list = out[p.table] as { id: string }[]
      if (!list.some((r) => r.id === p.row.id))
        list.push(p.table === 'transactions' ? { ...p.row, pending: p.error ?? 'waiting' } : p.row)
    }
    return out
  }

  const store = {
    ...remote,
    /** True when the figures on screen come from the copy on this device. */
    stale: false,
    pending: async () => { await locked(read); return [...queue] },
    sync,
    forget: () => local.del(cacheKey),

    async load(): Promise<Data> {
      await sync()
      if (online()) {
        try {
          cache = await remote.load()
          store.stale = false
          await local.set(cacheKey, cache).catch(() => {})
          return withPending(cache)
        } catch (e) { if (!isNetworkError(e)) throw e }
      }
      cache ??= await local.get<Data>(cacheKey)
      if (!cache) throw new Error("You're offline and nothing is saved on this device yet.")
      store.stale = true
      return withPending(cache)
    },

    async saveTransaction(t: Transaction) {
      const row = pick('transactions', t)
      await locked(read)
      if (queue.some((p) => p.key === `transactions:${t.id}`)) { await enqueue('transactions', { ...row }); return }
      const isNew = !(await known('transactions', t.id))
      if (online()) {
        try { return await remote.saveTransaction(row) } catch (e) { if (!isNew || !isNetworkError(e)) throw e }
      }
      if (!isNew) throw new Error("You're offline. Editing a saved record needs internet.")
      await enqueue('transactions', { ...row })
    },

    async put<K extends keyof PlanRows>(table: K, rows: PlanRows[K][]) {
      await locked(read)
      const linked = table === 'installments' && rows.every((r) => queue.some((p) => p.key === `transactions:${(r as PlanRows['installments']).transaction_id}`))
      if (!linked) {
        if (online()) {
          try { return await remote.put(table, rows) } catch (e) { if (!isNetworkError(e)) throw e }
        }
        if (table !== 'recurring') throw new Error("You're offline. This change needs internet.")
      }
      for (const r of rows) {
        if (table === 'recurring' && (await known('recurring', r.id)))
          await enqueue('advance', { id: r.id, next_date: (r as Recurring).next_date })
        else await enqueue(table as 'installments' | 'recurring', { ...(pick(table, r) as object) } as Pending['row'])
      }
    },

    async deleteTransaction(id: string) {
      await locked(read)
      if (queue.some((p) => p.key === `transactions:${id}`)) return store.discard(`transactions:${id}`)
      await remote.deleteTransaction(id)
    },

    async remove(table: keyof PlanRows, id: string) {
      await locked(read)
      const key = `${table}:${id}`
      if (queue.some((p) => p.key === key)) return store.discard(key)
      await remote.remove(table, id)
    },

    discard: (key: string) => locked(async () => {
      await read()
      const gone = queue.find((p) => p.key === key)
      await write(queue.filter((p) => p.key !== key && !(gone?.table === 'transactions' && p.table === 'installments' && p.row.transaction_id === gone.row.id)))
    }),
  }
  return store
}
export type OfflineStore = ReturnType<typeof offlineStore>

import { useLiveQuery } from 'dexie-react-hooks'
import { createContext, useContext, type ReactNode } from 'react'
import { db } from '../data/db'
import { getSettings } from '../data/settings'
import { matchScore } from '../domain/text'
import { DEFAULT_SETTINGS, type Customer, type Settings } from '../domain/types'

interface AppState { settings: Settings; customers: Customer[] | undefined; lock: () => void }
const Ctx = createContext<AppState>({ settings: DEFAULT_SETTINGS, customers: undefined, lock: () => {} })
export const useApp = () => useContext(Ctx)

export function AppStateProvider({ lock, children }: { lock: () => void; children: ReactNode }) {
  const settings = useLiveQuery(getSettings) ?? DEFAULT_SETTINGS
  const customers = useLiveQuery(() => db.customers.toArray())
  return <Ctx.Provider value={{ settings, customers, lock }}>{children}</Ctx.Provider>
}

const collator = new Intl.Collator('ar')
export const byName = (a: Customer, b: Customer) => collator.compare(a.name, b.name)
export const byRecent = (a: Customer, b: Customer) => b.lastViewedAt - a.lastViewedAt

export function searchCustomers(list: Customer[], q: string): Customer[] {
  return list.map((c) => ({ c, s: matchScore(c, q) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s || byName(a.c, b.c)).map((x) => x.c)
}

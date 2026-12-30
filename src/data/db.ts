import Dexie, { type Table } from 'dexie'
import { defaultCategories, placeOldProducts } from '../domain/catalog'
import type { AuditAction, AuditEntity, AuditEntry, Category, Customer, Product, Settings, Transaction } from '../domain/types'

export interface AuthRecord {
  key: 'auth'
  algorithm: 'PBKDF2-SHA-256'
  iterations: number
  salt: string
  hash: string
  recoverySalt: string
  recoveryHash: string
  updatedAt: number
}
export interface DeviceRecord { key: 'device'; lastBackupAt: number | null }
/** Present once the starting catalogue has been considered on this device. */
export interface CatalogRecord { key: 'catalog'; checkedAt: number }
export type MetaRecord = AuthRecord | DeviceRecord | CatalogRecord

/**
 * The name is specific on purpose: every GitHub Pages site of one account shares
 * the same origin, and therefore the same list of databases.
 */
export const DB_NAME = 'smart-debt-book'

export class DebtBookDB extends Dexie {
  customers!: Table<Customer, string>
  products!: Table<Product, string>
  categories!: Table<Category, string>
  transactions!: Table<Transaction, string>
  audit!: Table<AuditEntry, string>
  settings!: Table<Settings, string>
  meta!: Table<MetaRecord, string>

  constructor(name = DB_NAME) {
    super(name)
    /*
     * Migrations: never edit a version that has been released. Add
     *   this.version(3).stores({ ... }).upgrade(async (tx) => { ... })
     * Dexie runs every missing step inside one upgrade transaction, so a failed
     * step leaves the previous version untouched.
     */
    this.version(1).stores({
      customers: 'id, nameKey, phoneKey, lastViewedAt',
      products: 'id, nameKey',
      transactions: 'id, customerId, occurredAt',
      audit: 'id, at, entityId, customerId',
      settings: 'key',
      meta: 'key',
    })
    // 2: product categories, manual order and hiding. Customers and transactions are not touched.
    this.version(2).stores({ products: 'id, nameKey, categoryId', categories: 'id' }).upgrade(async (tx) => {
      const old = await tx.table('products').toArray()
      if (!old.length) return
      await tx.table('categories').bulkAdd(defaultCategories(Date.now()))
      await tx.table('products').bulkPut(placeOldProducts(old))
    })
  }
}

export const db = new DebtBookDB()

export const newId = () => crypto.randomUUID()

/** Must be called inside a read-write transaction that includes `audit`. */
export function writeAudit(e: {
  entity: AuditEntity; entityId: string; customerId: string | null; action: AuditAction; label: string
  before: object | null; after: object | null
}): Promise<string> {
  return db.audit.add({ id: newId(), at: Date.now(), ...e, before: e.before as AuditEntry['before'], after: e.after as AuditEntry['after'] }) as unknown as Promise<string>
}

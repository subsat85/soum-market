import Dexie, { type Table } from 'dexie'
import type { AuditAction, AuditEntity, AuditEntry, Customer, Product, Settings, Transaction } from '../domain/types'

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
export type MetaRecord = AuthRecord | DeviceRecord

/**
 * The name is specific on purpose: every GitHub Pages site of one account shares
 * the same origin, and therefore the same list of databases.
 */
export const DB_NAME = 'smart-debt-book'

export class DebtBookDB extends Dexie {
  customers!: Table<Customer, string>
  products!: Table<Product, string>
  transactions!: Table<Transaction, string>
  audit!: Table<AuditEntry, string>
  settings!: Table<Settings, string>
  meta!: Table<MetaRecord, string>

  constructor(name = DB_NAME) {
    super(name)
    /*
     * Migrations: never edit a version that has been released. Add
     *   this.version(2).stores({ ... }).upgrade(async (tx) => { ... })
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

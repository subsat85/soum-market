export interface Customer {
  id: string
  name: string
  nameKey: string
  phone: string | null
  phoneKey: string
  createdAt: number
  updatedAt: number
  lastViewedAt: number
  /** Set when the customer was removed from daily use. The records stay. */
  archivedAt: number | null
  /** Always recalculated from the customer's transactions, never adjusted by hand. */
  totalDebtFils: number
  totalPaidFils: number
}

export interface Product {
  id: string
  name: string
  nameKey: string
  categoryId: string
  /** Position inside the category, chosen by the user. */
  order: number
  /** Hidden products stay in the catalogue but are not offered when recording a debt. */
  active: boolean
  createdAt: number
  updatedAt: number
}

export interface Category {
  id: string
  name: string
  nameKey: string
  order: number
  createdAt: number
  updatedAt: number
}

export type TxType = 'debt' | 'payment'
/** manual: the total was typed. products: the total is the sum of the item prices. */
export type EntryMode = 'manual' | 'products'

export interface TxItem {
  productId: string | null
  /** Copied at save time, so later catalogue changes never rewrite history. */
  name: string
  priceFils: number | null
}

export interface Transaction {
  id: string
  customerId: string
  type: TxType
  entryMode: EntryMode
  amountFils: number
  items: TxItem[]
  notes: string
  occurredAt: number
  updatedAt: number
  /** Deleted records stay in the database for the audit history. */
  deletedAt: number | null
}

export type AuditEntity = 'customer' | 'transaction' | 'product' | 'category' | 'settings' | 'backup'
export type AuditAction = 'update' | 'delete' | 'restore' | 'archive' | 'import'

export interface AuditEntry {
  id: string
  at: number
  entity: AuditEntity
  entityId: string
  customerId: string | null
  action: AuditAction
  /** Human-readable subject, for example the customer's name. */
  label: string
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
}

export interface Settings {
  key: 'app'
  storeName: string
  alertEnabled: boolean
  alertThresholdFils: number
  /** 0 = never lock automatically */
  autoLockMinutes: number
}

export const DEFAULT_SETTINGS: Settings = {
  key: 'app',
  storeName: '',
  alertEnabled: true,
  alertThresholdFils: 50_000,
  autoLockMinutes: 5,
}

export const balanceOf = (c: Pick<Customer, 'totalDebtFils' | 'totalPaidFils'>) => c.totalDebtFils - c.totalPaidFils
export const isOverLimit = (c: Customer, s: Settings) => s.alertEnabled && balanceOf(c) > s.alertThresholdFils

import { AppError } from '../domain/errors'
import { assertAmount } from '../domain/money'
import { cleanName } from '../domain/text'
import { DEFAULT_SETTINGS, type Settings } from '../domain/types'
import { db, writeAudit } from './db'

export async function getSettings(): Promise<Settings> {
  return { ...DEFAULT_SETTINGS, ...(await db.settings.get('app')) }
}

export async function saveSettings(patch: Partial<Omit<Settings, 'key'>>): Promise<void> {
  if (patch.alertThresholdFils !== undefined) assertAmount(patch.alertThresholdFils)
  if (patch.storeName !== undefined) {
    patch = { ...patch, storeName: cleanName(patch.storeName) }
    if (patch.storeName!.length > 60) throw new AppError('اسم المحل طويل جدًا (60 حرفًا كحد أقصى).')
  }
  await db.transaction('rw', db.settings, db.audit, async () => {
    const old = await getSettings()
    const keys = (Object.keys(patch) as (keyof typeof patch)[]).filter((k) => patch[k] !== old[k])
    if (!keys.length) return
    await db.settings.put({ ...old, ...patch, key: 'app' })
    const pick = (s: Partial<Settings>) => Object.fromEntries(keys.map((k) => [k, s[k]]))
    await writeAudit({ entity: 'settings', entityId: 'app', customerId: null, action: 'update', label: 'الإعدادات', before: pick(old), after: pick(patch) })
  })
}

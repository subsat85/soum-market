import 'fake-indexeddb/auto'
import { db } from '../../src/data/db'

export async function freshDb() {
  db.close()
  await db.delete()
  await db.open()
}
export const id = () => crypto.randomUUID()

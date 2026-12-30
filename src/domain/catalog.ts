import { searchKey } from './text'
import type { Category, Product } from './types'

/** The starting catalogue. Ids are fixed, so adding it twice can never create copies. */
export const DEFAULT_CATALOG: { id: string; name: string; products: string[] }[] = [
  { id: 'cat-basics', name: 'حبوب ومواد أساسية', products: ['أرز', 'سكر', 'طحين', 'برغل', 'عدس', 'حمص', 'فاصولياء', 'معكرونة', 'شعيرية', 'زيت نباتي', 'زيت زيتون', 'ملح', 'شاي', 'قهوة'] },
  { id: 'cat-dairy', name: 'ألبان ومبردات', products: ['حليب', 'لبن', 'لبنة', 'جبنة', 'زبدة', 'بيض'] },
  { id: 'cat-drinks', name: 'مشروبات', products: ['ماء', 'عصير', 'مشروبات غازية', 'مشروبات طاقة', 'قهوة جاهزة'] },
  { id: 'cat-snacks', name: 'تسالي وحلويات', products: ['شيبس', 'بسكويت', 'شوكولاتة', 'ويفر', 'كيك', 'حلوى', 'علكة'] },
  { id: 'cat-canned', name: 'معلبات ومغلفات', products: ['تونة', 'فول معلب', 'ذرة', 'مرتديلا', 'مخللات', 'صلصة بندورة'] },
  { id: 'cat-cleaning', name: 'مواد تنظيف', products: ['مسحوق غسيل', 'سائل جلي', 'كلور', 'معطر أرضيات', 'مناديل', 'محارم ورقية', 'أكياس نفايات'] },
  { id: 'cat-care', name: 'عناية شخصية', products: ['شامبو', 'صابون', 'معجون أسنان', 'فرشاة أسنان', 'مزيل عرق', 'شفرات حلاقة'] },
  { id: 'cat-other', name: 'مستلزمات أخرى', products: ['خبز', 'دخان', 'بطاريات', 'ولاعات'] },
]
export const OTHER_CATEGORY = 'cat-other'

export const defaultCategories = (now: number): Category[] =>
  DEFAULT_CATALOG.map((c, order) => ({ id: c.id, name: c.name, nameKey: searchKey(c.name), order, createdAt: now, updatedAt: now }))

export const defaultProducts = (now: number): Product[] =>
  DEFAULT_CATALOG.flatMap((c) => c.products.map((name, order) => ({ id: `${c.id}-${order}`, name, nameKey: searchKey(name), categoryId: c.id, order, active: true, createdAt: now, updatedAt: now })))

const HOME = new Map(DEFAULT_CATALOG.flatMap((c) => c.products.map((p) => [searchKey(p), c.id] as const)))
export const suggestCategory = (name: string) => HOME.get(searchKey(name)) ?? OTHER_CATEGORY

type OldProduct = Pick<Product, 'id' | 'name' | 'nameKey' | 'createdAt' | 'updatedAt'>

/**
 * Gives products from version 1 a category and a position. Every product keeps its id,
 * name and dates, and the alphabetical order the user was used to seeing.
 */
export function placeOldProducts(products: OldProduct[]): Product[] {
  const next = new Map<string, number>()
  const collator = new Intl.Collator('ar')
  return [...products].sort((a, b) => collator.compare(a.name, b.name)).map((p) => {
    const categoryId = suggestCategory(p.name)
    const order = next.get(categoryId) ?? 0
    next.set(categoryId, order + 1)
    return { id: p.id, name: p.name, nameKey: p.nameKey, categoryId, order, active: true, createdAt: p.createdAt, updatedAt: p.updatedAt }
  })
}

export const byOrder = (a: { order: number; name: string }, b: { order: number; name: string }) => a.order - b.order || (a.name < b.name ? -1 : 1)

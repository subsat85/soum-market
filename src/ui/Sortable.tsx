import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { arrayMove, rectSortingStrategy, SortableContext, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { cx } from './kit'

interface Row { id: string; name: string }

/** Drag by the handle: finger, pencil, mouse, or keyboard (space, arrows, space). */
export function SortableList<T extends Row>({ items, onReorder, children, className, label, disabled }: {
  items: T[]; onReorder: (ids: string[]) => void; children: (item: T) => ReactNode; className?: string; label: string; disabled?: boolean
}) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
  // Shows the new order at once; the saved order replaces it as soon as it arrives.
  const [ids, setIds] = useState<string[] | null>(null)
  useEffect(() => setIds(null), [items])
  const byId = new Map(items.map((i) => [i.id, i]))
  const shown = ids?.every((i) => byId.has(i)) && ids.length === items.length ? ids.map((i) => byId.get(i)!) : items
  const name = (id: string | number) => byId.get(String(id))?.name ?? ''
  const place = (id: string | number) => shown.findIndex((s) => s.id === id) + 1

  const end = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const next = arrayMove(shown.map((s) => s.id), place(active.id) - 1, place(over.id) - 1)
    setIds(next)
    onReorder(next)
  }
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={end} accessibility={{
      screenReaderInstructions: { draggable: 'اضغط مفتاح المسافة للرفع، والأسهم للتحريك، ثم المسافة للإفلات.' },
      announcements: {
        onDragStart: ({ active }) => `رُفع ${name(active.id)}.`,
        onDragOver: ({ active, over }) => (over ? `${name(active.id)} في الموضع ${place(over.id)}.` : undefined),
        onDragEnd: ({ active, over }) => (over ? `وُضع ${name(active.id)} في الموضع ${place(over.id)}.` : undefined),
        onDragCancel: ({ active }) => `أُلغي نقل ${name(active.id)}.`,
      },
    }}>
      <SortableContext items={shown} strategy={rectSortingStrategy} disabled={disabled}>
        <ul aria-label={label} className={className}>{shown.map((i) => <SortableRow key={i.id} item={i} disabled={disabled}>{children(i)}</SortableRow>)}</ul>
      </SortableContext>
    </DndContext>
  )
}

function SortableRow({ item, children, disabled }: { item: Row; children: ReactNode; disabled?: boolean }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: item.id, disabled })
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cx('plate relative flex min-h-16 items-center pe-2', disabled && 'ps-4', isDragging && 'z-10 !shadow-raised outline-2 outline-pen/60')}>
      {!disabled && <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-roledescription="عنصر قابل للترتيب" aria-label={`نقل ${item.name}`} className="grid h-16 w-12 shrink-0 cursor-grab touch-none place-items-center text-soft active:cursor-grabbing"><GripVertical size={24} aria-hidden /></button>}
      {children}
    </li>
  )
}

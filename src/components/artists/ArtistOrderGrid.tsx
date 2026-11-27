import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import ArtistThumb from './ArtistThumb'
import type { ArtistCard } from '../../lib/artists'

/** The label's "Ordenar" mode on /artistas: the same photos, smaller, in a
 *  grid you drag to rearrange (mouse, touch long-press, or keyboard). It only
 *  reports the new order; the page saves it. */
export default function ArtistOrderGrid({
  items,
  onReorder,
}: {
  items: ArtistCard[]
  onReorder: (orderedIds: string[]) => void
}) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // long-press so a normal swipe still scrolls the page on phones
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const ids = items.map((a) => a.id)
  const nameOf = (id: UniqueIdentifier) => items.find((a) => a.id === id)?.name ?? ''
  const placeOf = (id: UniqueIdentifier) => `${ids.indexOf(String(id)) + 1} de ${ids.length}`

  const announcements: Announcements = {
    onDragStart: ({ active }) => `Tomaste a ${nameOf(active.id)}, en la posición ${placeOf(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over ? `${nameOf(active.id)} pasa a la posición ${placeOf(over.id)}.` : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? `${nameOf(active.id)} quedó en la posición ${placeOf(over.id)}.`
        : `${nameOf(active.id)} vuelve a su lugar.`,
    onDragCancel: ({ active }) => `Cancelado. ${nameOf(active.id)} vuelve a su lugar.`,
  }

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const from = ids.indexOf(String(active.id))
    const to = ids.indexOf(String(over.id))
    if (from < 0 || to < 0) return
    onReorder(arrayMove(ids, from, to))
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={onDragEnd}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            'Para mover este perfil presiona espacio, muévelo con las flechas y presiona espacio otra vez para soltarlo. Escape cancela.',
        },
      }}
    >
      <SortableContext items={ids} strategy={rectSortingStrategy}>
        <ol className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
          {items.map((a, i) => (
            <Tile key={a.id} artist={a} place={i + 1} />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  )
}

function Tile({ artist, place }: { artist: ArtistCard; place: number }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: artist.id,
  })
  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 10 : undefined,
      }}
      className="relative"
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label={`${place}. ${artist.name}`}
        className={`noid-card flex w-full cursor-grab touch-manipulation select-none flex-col text-left [-webkit-touch-callout:none] active:cursor-grabbing [&_img]:pointer-events-none ${
          isDragging ? 'border-white/40 opacity-70 shadow-2xl shadow-black' : ''
        }`}
      >
        <ArtistThumb name={artist.name} imageUrl={artist.image_url} />
        <span className="flex min-w-0 items-baseline gap-2 px-3 py-3">
          <span className="shrink-0 font-display text-[10px] text-white/30">{place}</span>
          <span className="truncate text-[10px] uppercase tracking-[0.15em] text-white">{artist.name}</span>
        </span>
      </button>
    </li>
  )
}

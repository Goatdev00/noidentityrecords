import { useCallback, useEffect, useRef, useState, type TouchEvent } from 'react'
import CourseCard from './CourseCard'
import type { CourseSummary } from '../lib/academia'

const ROTATE_MS = 8000
const SWIPE_PX = 50

/** Solid aquamarine triangle (redesign, NOIDENTITYWEB.pdf). */
function Triangle({ dir }: { dir: 'left' | 'right' }) {
  return (
    <svg width="26" height="30" viewBox="0 0 26 30" fill="currentColor" aria-hidden="true">
      <path d={dir === 'left' ? 'M0 15L26 0v30z' : 'M26 15L0 30V0z'} />
    </svg>
  )
}

/**
 * Home's course carousel: cross-fades to the next course every few seconds
 * (paused on hover/focus and for reduced-motion users) and has two
 * aquamarine arrows to move by hand — beside the card on wide screens, over
 * its top corners on phones. Starts on `start` (the home page shows it twice
 * and offsets the second copy) or on a random course. With a single course
 * it's just the card.
 */
export default function CourseCarousel({
  courses,
  start,
  label = 'Cursos',
}: {
  courses: CourseSummary[]
  start?: number
  label?: string
}) {
  const n = courses.length
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const [announce, setAnnounce] = useState('')
  const slides = useRef<(HTMLDivElement | null)[]>([])
  const touchX = useRef<number | null>(null)

  // a different course each visit (or the one the page asks for)
  useEffect(() => {
    if (n > 1) setIndex(start === undefined ? Math.floor(Math.random() * n) : ((start % n) + n) % n)
  }, [n, start])

  // only the visible card is focusable / clickable
  useEffect(() => {
    slides.current.forEach((el, i) => el?.toggleAttribute('inert', i !== index))
  }, [index, n])

  const byHand = useRef(false)
  const go = useCallback(
    (delta: number, manual: boolean) => {
      byHand.current = manual
      setIndex((i) => (i + delta + n) % n)
    },
    [n],
  )

  // screen readers hear manual changes only (auto-rotation would be noise)
  useEffect(() => {
    if (!byHand.current) return
    byHand.current = false
    setAnnounce(`Curso ${index + 1} de ${n}: ${courses[index]?.title ?? ''}`)
  }, [index, n, courses])

  // auto-advance; restarts after every change so a manual click gets a full turn
  useEffect(() => {
    if (n < 2 || paused) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const id = window.setTimeout(() => {
      if (document.visibilityState === 'visible') go(1, false)
    }, ROTATE_MS)
    return () => window.clearTimeout(id)
  }, [index, n, paused, go])

  if (n === 0) return null
  if (n === 1) return <CourseCard course={courses[0]} />

  // phones: over the cover's top corners (the title block fills the card's
  // middle); md: on the card's edges, vertically centred; xl: beside the
  // card, in a gutter that reaches into the page margin
  const arrow =
    'absolute top-5 z-20 flex h-11 w-11 items-center justify-center text-aqua drop-shadow-[0_2px_8px_rgba(0,0,0,0.6)] transition-[opacity,scale] duration-300 hover:scale-110 hover:opacity-100 md:top-1/2 md:-translate-y-1/2 md:opacity-90'

  return (
    <div
      role="region"
      aria-roledescription="carrusel"
      aria-label={label}
      className="relative xl:-mx-24 xl:px-24"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPaused(false)
      }}
      onTouchStart={(e: TouchEvent) => {
        touchX.current = e.touches[0].clientX
        setPaused(true)
      }}
      onTouchEnd={(e: TouchEvent) => {
        const start = touchX.current
        touchX.current = null
        setPaused(false)
        if (start === null) return
        const dx = e.changedTouches[0].clientX - start
        if (Math.abs(dx) >= SWIPE_PX) go(dx < 0 ? 1 : -1, true)
      }}
    >
      <div className="grid grid-cols-1">
        {courses.map((c, i) => (
          <div
            key={c.id}
            ref={(el) => {
              slides.current[i] = el
            }}
            role="group"
            aria-roledescription="curso"
            aria-label={`${i + 1} de ${n}`}
            aria-hidden={i !== index}
            className={`min-w-0 [grid-area:1/1] transition-opacity duration-700 ease-noid ${
              i === index ? 'opacity-100' : 'pointer-events-none opacity-0'
            }`}
          >
            <CourseCard course={c} />
          </div>
        ))}
      </div>

      <button type="button" onClick={() => go(-1, true)} aria-label="Curso anterior" className={`${arrow} left-2 md:left-3 xl:left-4`}>
        <Triangle dir="left" />
      </button>
      <button type="button" onClick={() => go(1, true)} aria-label="Curso siguiente" className={`${arrow} right-2 md:right-3 xl:right-4`}>
        <Triangle dir="right" />
      </button>

      <p aria-live="polite" className="sr-only">
        {announce}
      </p>
    </div>
  )
}

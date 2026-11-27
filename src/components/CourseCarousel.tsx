import { useCallback, useEffect, useRef, useState, type TouchEvent } from 'react'
import CourseCard from './CourseCard'
import type { CourseSummary } from '../lib/academia'

const ROTATE_MS = 8000
const SWIPE_PX = 50

function Chevron({ dir }: { dir: 'left' | 'right' }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.25" aria-hidden="true">
      <path d={dir === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
    </svg>
  )
}

/**
 * Home's featured course: starts on a random published course on every
 * visit, cross-fades to the next one every few seconds (paused on hover/focus
 * and for reduced-motion users) and has two quiet arrows to move by hand.
 * With a single course it's just the card.
 */
export default function CourseCarousel({ courses }: { courses: CourseSummary[] }) {
  const n = courses.length
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const [announce, setAnnounce] = useState('')
  const slides = useRef<(HTMLDivElement | null)[]>([])
  const touchX = useRef<number | null>(null)

  // a different course each visit
  useEffect(() => {
    if (n > 1) setIndex(Math.floor(Math.random() * n))
  }, [n])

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

  // phones: up in the cover area (the title block fills the card's middle);
  // desktop: vertically centred on the edges
  const arrow =
    'absolute top-6 z-20 flex h-11 w-11 items-center justify-center rounded-full text-white/35 transition-colors duration-300 hover:bg-black/30 hover:text-white focus-visible:text-white md:top-1/2 md:-translate-y-1/2'

  return (
    <div
      role="region"
      aria-roledescription="carrusel"
      aria-label="Cursos"
      className="relative"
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
      <div className="grid">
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
            className={`[grid-area:1/1] transition-opacity duration-700 ease-noid ${
              i === index ? 'opacity-100' : 'pointer-events-none opacity-0'
            }`}
          >
            <CourseCard course={c} />
          </div>
        ))}
      </div>

      <button type="button" onClick={() => go(-1, true)} aria-label="Curso anterior" className={`${arrow} left-2 md:left-3`}>
        <Chevron dir="left" />
      </button>
      <button type="button" onClick={() => go(1, true)} aria-label="Curso siguiente" className={`${arrow} right-2 md:right-3`}>
        <Chevron dir="right" />
      </button>

      <p aria-live="polite" className="sr-only">
        {announce}
      </p>
    </div>
  )
}

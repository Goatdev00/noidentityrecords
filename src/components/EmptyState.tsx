import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

type Props = {
  label: string
  /** where the section name leads (leave out on the section's own page) */
  to?: string
  title: string
  copy: string
  children?: ReactNode
}

/** Sober empty state: section name (aquamarine), one line, lots of air. */
export default function EmptyState({ label, to, title, copy, children }: Props) {
  return (
    <section className="mx-auto flex max-w-2xl flex-col items-center gap-10 px-5 py-32 text-center md:py-40">
      {to ? (
        <Link to={to} className="noid-label text-aqua transition-opacity duration-300 hover:opacity-70">
          {label}
        </Link>
      ) : (
        <p className="noid-label text-aqua">{label}</p>
      )}
      <h1 className="noid-title text-lg leading-relaxed text-white md:text-2xl">
        {title}
      </h1>
      <p className="max-w-md text-xs leading-loose tracking-[0.15em] text-white/60">
        {copy}
      </p>
      {children ?? (
        <Link to="/" className="noid-button mt-4">
          Volver al inicio
        </Link>
      )}
    </section>
  )
}

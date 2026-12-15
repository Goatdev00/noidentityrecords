import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { fetchPublishedCourses, type CourseSummary } from '../lib/academia'
import { fetchProducts, type ProductCard } from '../lib/merch'
import { supabase } from '../lib/supabase'
import {
  MEDIA_EMBEDS,
  classifySection,
  byPosition,
  type MediaEmbed,
} from '../data/mediaEmbeds'
import CourseCarousel from '../components/CourseCarousel'
import AudioEmbed from '../components/AudioEmbed'
import EventBanner from '../components/EventBanner'
import { formatCOP } from '../lib/format'
import { fetchCatalog, type ArtistCard } from '../lib/artists'
import ArtistThumb from '../components/artists/ArtistThumb'

/** Page column; the home page itself is full width so the hairlines between
 *  sections can run edge to edge, as in the redesign. */
const COLUMN = 'mx-auto w-full max-w-5xl px-5 md:px-8'

/** Section: heading on the left + a quiet "ver todo" link. The heading itself
 *  also opens the section. Headings are the aquamarine `noid-heading`, except
 *  merch, which keeps the grey label. */
function Section({
  label,
  to,
  grey = false,
  className = '',
  children,
}: {
  label: string
  to: string
  grey?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <section aria-label={label} className={`flex flex-col gap-8 ${className}`}>
      <div className="flex items-baseline justify-between gap-4">
        <h2 className={`${grey ? 'noid-label' : 'noid-heading'} pl-1`}>
          <Link
            to={to}
            className={`transition-[color,opacity] duration-300 ${grey ? 'hover:text-white' : 'hover:opacity-70'}`}
          >
            {label}
          </Link>
        </h2>
        <Link
          to={to}
          className="shrink-0 text-[10px] uppercase tracking-[0.3em] text-white/40 transition-colors duration-300 hover:text-white"
        >
          Ver todo →
        </Link>
      </div>
      {children}
    </section>
  )
}

function ComingSoon({ text }: { text: string }) {
  return (
    <div className="noid-card flex items-center justify-center p-12 text-center">
      <p className="text-xs leading-loose tracking-[0.15em] text-white/40">{text}</p>
    </div>
  )
}

function Loading({ className }: { className: string }) {
  return (
    <div className={`noid-card flex items-center justify-center ${className}`} role="status">
      <p className="noid-label animate-pulse">CARGANDO</p>
    </div>
  )
}

export default function Home() {
  const [courses, setCourses] = useState<CourseSummary[] | null>(null)
  const [products, setProducts] = useState<ProductCard[] | null>(null)
  const [embeds, setEmbeds] = useState<MediaEmbed[]>(MEDIA_EMBEDS)
  const [artists, setArtists] = useState<ArtistCard[]>([])

  useEffect(() => {
    let cancelled = false
    fetchPublishedCourses()
      .then((c) => !cancelled && setCourses(c))
      .catch(() => !cancelled && setCourses([]))
    fetchProducts()
      .then((p) => !cancelled && setProducts(p))
      .catch(() => !cancelled && setProducts([]))
    fetchCatalog()
      .then((a) => !cancelled && setArtists(a))
      .catch(() => {})
    supabase
      .from('media_embeds')
      .select('id, platform, title, meta, embed_url, height, position, active, section, created_at')
      .eq('active', true)
      .order('position')
      .then(({ data, error }) => {
        if (!cancelled && !error && data && data.length > 0) {
          setEmbeds(
            data.map((r) => ({
              ...r,
              meta: r.meta ?? '',
              height: r.height ?? (r.platform === 'bandcamp' ? 654 : 280),
              section: classifySection(r),
            })) as MediaEmbed[],
          )
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  // the course shows twice (top of the page and Academia): a random one on
  // top, the next one below, so with several courses both are different
  const first = useMemo(
    () => (courses && courses.length > 1 ? Math.floor(Math.random() * courses.length) : 0),
    [courses],
  )

  const merchPreview = (products ?? []).slice(0, 6)
  const bandcamp = embeds
    .filter((e) => e.active && e.section === 'bandcamp')
    .sort((a, b) => a.position - b.position)
    .slice(0, 3)
  // podcasts: manual order (new uploads land on top); 3 on the landing
  const podcast = embeds
    .filter((e) => e.active && e.section === 'podcast')
    .sort(byPosition)
    .slice(0, 3)
  // the label's own producers, in the order it set in Gestión — those with a
  // photo first, so the home row isn't four empty squares
  const producers = artists
    .filter((a) => a.kind === 'producer')
    .sort((a, b) => Number(!a.image_url) - Number(!b.image_url))
    .slice(0, 4)

  return (
    <div className="flex flex-col pb-28">
      {/* featured course, first thing on the page */}
      {courses === null ? (
        <div className={`${COLUMN} pt-8 md:pt-12`}>
          <Loading className="min-h-[450px]" />
        </div>
      ) : (
        courses.length > 0 && (
          <div className={`${COLUMN} pt-8 md:pt-12`}>
            <CourseCarousel courses={courses} start={first} label="Curso destacado" />
          </div>
        )
      )}

      {/* próximo evento (renders nothing when there's none) */}
      <div className={`${COLUMN} mt-20 empty:hidden`}>
        <EventBanner />
      </div>

      {/* logo · merch · name */}
      <div className={`${COLUMN} mt-28 flex flex-col items-center md:mt-36`}>
        <img
          src="/logo-noid-wordmark.png"
          alt="No.Identity Records"
          className="w-52 animate-float md:w-72"
        />
        <div aria-hidden="true" className="mt-10 h-[3px] w-2/3 max-w-[460px] bg-white/25 md:mt-12" />

        <Section label="MERCH" to="/merch" grey className="mt-12 w-full">
          {products === null ? (
            <Loading className="min-h-[200px]" />
          ) : merchPreview.length > 0 ? (
            <div className="-mx-5 flex snap-x gap-5 overflow-x-auto px-5 pb-2 md:mx-0 md:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {merchPreview.map((p) => (
                <Link
                  key={p.id}
                  to={`/merch/${p.slug}`}
                  className="noid-card group flex w-48 shrink-0 snap-start flex-col md:w-[250px]"
                >
                  <div className="aspect-square w-full overflow-hidden bg-white/[0.02]">
                    {p.images[0] ? (
                      <img
                        src={p.images[0]}
                        alt={p.name}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-700 ease-noid group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <img src="/logo-noid-wordmark.png" alt="" className="w-20 opacity-10" />
                      </div>
                    )}
                  </div>
                  <div className="flex flex-col gap-1 px-4 py-3">
                    <p className="truncate text-[11px] uppercase tracking-[0.15em] text-white/80 transition-colors duration-500 group-hover:text-white">
                      {p.name}
                    </p>
                    <p className="text-[10px] tracking-[0.2em] text-white/40">
                      {p.soldOut ? 'AGOTADO' : formatCOP(p.price_cop)}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <ComingSoon text="ROPA DEL COLECTIVO EN EDICIONES LIMITADAS. LA TIENDA ABRE PRONTO." />
          )}
        </Section>

        <h1 className="noid-title mt-20 text-center text-2xl leading-relaxed text-white md:mt-24 md:text-[2.6rem]">
          <Link to="/nosotros" className="transition-opacity duration-300 hover:opacity-70">
            NO.IDENTITY RECORDS
          </Link>
        </h1>
      </div>

      <hr className="mt-16 border-white/20 md:mt-20" />

      {/* RECORD LABEL */}
      {bandcamp.length > 0 && (
        <>
          <div className={`${COLUMN} pb-20 pt-12`}>
            <Section label="RECORD LABEL" to="/label">
              <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-3">
                {bandcamp.map((e) => (
                  <AudioEmbed key={e.id} embed={e} />
                ))}
              </div>
            </Section>
          </div>
          <hr className="border-white/20" />
        </>
      )}

      <div className={`${COLUMN} flex flex-col gap-28 pt-12`}>
        {/* ACADEMIA — the course again */}
        <Section label="ACADEMIA" to="/academia">
          {courses === null ? (
            <Loading className="min-h-[280px]" />
          ) : courses.length > 0 ? (
            <CourseCarousel courses={courses} start={first + 1} />
          ) : (
            <ComingSoon text="CURSOS DE PRODUCCIÓN DE TECHNO, DIRECTO DEL COLECTIVO. MUY PRONTO." />
          )}
        </Section>

        {producers.length > 0 && (
          <Section label="ARTISTAS" to="/artistas">
            <ul className="grid grid-cols-2 gap-5 md:grid-cols-4">
              {producers.map((a) => (
                <li key={a.id}>
                  <Link to={`/artistas/${a.slug}`} className="noid-card group flex h-full flex-col">
                    <ArtistThumb name={a.name} imageUrl={a.image_url} hover />
                    <div className="flex flex-col gap-1 px-4 py-4">
                      <p className="truncate text-[11px] uppercase tracking-[0.15em] text-white">{a.name}</p>
                      <p className="truncate text-[9px] uppercase tracking-[0.2em] text-white/40">
                        Productor del sello
                      </p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        )}

        {podcast.length > 0 && (
          <Section label="PODCAST" to="/label#podcast">
            <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-3">
              {podcast.map((e) => (
                <AudioEmbed key={e.id} embed={e} />
              ))}
            </div>
          </Section>
        )}
      </div>
    </div>
  )
}

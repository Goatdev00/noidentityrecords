import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import ArtistThumb from '../components/artists/ArtistThumb'
import { KIND_LABEL, foldText, fetchCatalog, type ArtistCard, type ArtistKind } from '../lib/artists'

/** Productores first (people who made music for the label), then the artists
 *  of the podcasts/specials/residencies. The tab lives in ?ver= so it's linkable. */
const TABS: { kind: ArtistKind; param: string; copy: string; empty: string }[] = [
  {
    kind: 'producer',
    param: 'productores',
    copy: 'QUIENES HAN HECHO MÚSICA PARA NO.IDENTITY RECORDS.',
    empty: 'LOS PRODUCTORES DEL SELLO',
  },
  {
    kind: 'artist',
    param: 'artistas',
    copy: 'QUIENES HAN SIDO PARTE DE LOS PODCASTS, SPECIALS Y RESIDENCIAS DE NO.ID.',
    empty: 'LOS ARTISTAS DE NO.ID',
  },
]

export default function Artistas() {
  const [params, setParams] = useSearchParams()
  const [artists, setArtists] = useState<ArtistCard[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [q, setQ] = useState('')

  const tab = TABS.find((t) => t.param === params.get('ver')) ?? TABS[0]
  const other = TABS.find((t) => t !== tab)!

  useEffect(() => {
    let cancelled = false
    fetchCatalog()
      .then((a) => {
        if (!cancelled) setArtists(a)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    document.title = `${KIND_LABEL[tab.kind].plural} — NO.IDENTITY RECORDS`
  }, [tab.kind])

  const matches = useMemo(() => {
    const needle = foldText(q.trim())
    const hit = (a: ArtistCard) => !needle || foldText(a.name).includes(needle)
    const all = (artists ?? []).filter(hit)
    return {
      here: all.filter((a) => a.kind === tab.kind),
      there: all.filter((a) => a.kind === other.kind),
    }
  }, [artists, q, tab.kind, other.kind])

  const goTo = (t: (typeof TABS)[number]) =>
    setParams(t === TABS[0] ? {} : { ver: t.param }, { replace: true })

  const count = (kind: ArtistKind) => (artists ?? []).filter((a) => a.kind === kind).length
  const noun = (n: number, kind: ArtistKind) =>
    `${n} ${(n === 1 ? KIND_LABEL[kind].singular : KIND_LABEL[kind].plural).toLowerCase()}`

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-16 px-6 pb-28 pt-12 md:pt-20">
      <header className="flex flex-col items-center gap-6 text-center">
        <p className="noid-label">CATÁLOGO</p>
        <div
          role="tablist"
          aria-label="Catálogo"
          className="flex flex-wrap items-baseline justify-center gap-x-8 gap-y-3"
        >
          {TABS.map((t) => {
            const active = t === tab
            return (
              <button
                key={t.param}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => goTo(t)}
                className={`noid-title text-xl leading-relaxed transition-colors duration-300 md:text-3xl ${
                  active ? 'text-white' : 'text-white/25 hover:text-white/60'
                }`}
              >
                {KIND_LABEL[t.kind].plural.toUpperCase()}
              </button>
            )
          })}
        </div>
        <p className="max-w-xl text-xs leading-loose tracking-[0.15em] text-white/60">{tab.copy}</p>
        <Link
          to="/perfil/artista"
          className="text-[10px] uppercase tracking-[0.3em] text-accent transition-opacity hover:opacity-70"
        >
          ¿Hiciste parte de No.ID? Crea o vincula tu perfil →
        </Link>
      </header>

      {failed ? (
        <div className="noid-card flex items-center justify-center p-12 text-center">
          <p role="alert" className="text-xs leading-loose tracking-[0.15em] text-white/60">
            NO PUDIMOS CARGAR EL CATÁLOGO. REVISA TU CONEXIÓN E INTENTA DE NUEVO.
          </p>
        </div>
      ) : artists === null ? (
        <p className="noid-label animate-pulse py-16 text-center" role="status">
          CARGANDO
        </p>
      ) : count(tab.kind) === 0 ? (
        <div className="noid-card flex items-center justify-center p-12 text-center">
          <p className="text-xs leading-loose tracking-[0.15em] text-white/60">
            MUY PRONTO PRESENTAREMOS A {tab.empty}.
          </p>
        </div>
      ) : (
        <section role="tabpanel" aria-label={KIND_LABEL[tab.kind].plural} className="flex flex-col gap-10">
          <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
            <label className="w-full sm:max-w-xs">
              <span className="sr-only">Buscar por nombre</span>
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="BUSCAR POR NOMBRE"
                className="w-full border border-white/10 bg-transparent px-4 py-3 text-xs uppercase tracking-[0.2em] text-white placeholder:text-white/25 transition-colors duration-300 focus:border-white/40 focus:outline-none"
              />
            </label>
            <p role="status" className="text-[10px] uppercase tracking-[0.3em] text-white/40">
              {noun(matches.here.length, tab.kind)}
            </p>
          </div>

          {matches.here.length === 0 ? (
            <div className="flex flex-col items-center gap-4 py-12 text-center">
              <p className="text-xs tracking-[0.15em] text-white/50">
                NADIE EN {KIND_LABEL[tab.kind].plural.toUpperCase()} COINCIDE CON “{q.trim().toUpperCase()}”.
              </p>
              {matches.there.length > 0 && (
                <button
                  type="button"
                  onClick={() => goTo(other)}
                  className="text-[10px] uppercase tracking-[0.3em] text-accent transition-opacity hover:opacity-70"
                >
                  Ver {noun(matches.there.length, other.kind)} →
                </button>
              )}
            </div>
          ) : (
            <ul className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4">
              {matches.here.map((a) => (
                <li key={a.id}>
                  <Link to={`/artistas/${a.slug}`} className="noid-card group flex h-full flex-col">
                    <ArtistThumb name={a.name} imageUrl={a.image_url} hover />
                    <div className="flex flex-col gap-1 px-4 py-4">
                      <p className="truncate text-[11px] uppercase tracking-[0.15em] text-white">
                        {a.name}
                      </p>
                      {a.subtitle && (
                        <p className="truncate text-[9px] uppercase tracking-[0.2em] text-white/40">
                          {a.subtitle}
                        </p>
                      )}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}

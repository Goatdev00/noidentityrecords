import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import ConfirmDialog from '../ConfirmDialog'
import ArtistForm from '../artists/ArtistForm'
import ArtistThumb from '../artists/ArtistThumb'
import { useAuth } from '../../lib/auth'
import {
  EMPTY_ARTIST,
  KIND_LABEL,
  artistErrorMessage,
  createArtistAdmin,
  deleteArtist,
  endPosition,
  fetchAllArtistsAdmin,
  fetchPendingClaims,
  foldText,
  reviewClaim,
  sendArtistWelcome,
  setArtistKind,
  setArtistStatus,
  toArtistInput,
  unlinkArtistOwner,
  updateArtist,
  type AdminArtist,
  type ArtistKind,
  type PendingClaim,
} from '../../lib/artists'

const actionBtn =
  'text-[10px] uppercase tracking-[0.25em] text-white/50 transition-colors hover:text-white disabled:opacity-40'
const pillBtn = (active: boolean) =>
  `border px-4 py-2 text-[10px] uppercase tracking-[0.2em] transition-colors ${
    active ? 'border-white bg-white text-black' : 'border-white/20 text-white/60 hover:border-white/50'
  }`
const KINDS: ArtistKind[] = ['producer', 'artist']
const otherKind = (k: ArtistKind): ArtistKind => (k === 'producer' ? 'artist' : 'producer')

const STATUS_LABEL: Record<AdminArtist['status'], string> = {
  approved: 'Visible',
  pending: 'Por aprobar',
  hidden: 'Oculto',
}

/** Gestión → Artistas: claim requests, profiles awaiting approval, and the
 *  full catalog (create, edit, hide/show, unlink owner, delete). */
export default function ArtistsAdmin() {
  const { session } = useAuth()
  const [artists, setArtists] = useState<AdminArtist[] | null>(null)
  const [claims, setClaims] = useState<PendingClaim[]>([])
  const [loadError, setLoadError] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [mailNotice, setMailNotice] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [editing, setEditing] = useState<AdminArtist | 'new' | null>(null)
  const [toDelete, setToDelete] = useState<AdminArtist | null>(null)
  const [q, setQ] = useState('')
  const [kindFilter, setKindFilter] = useState<ArtistKind | 'all'>('all')
  const [newKind, setNewKind] = useState<ArtistKind>('artist')

  const reload = useCallback(async () => {
    try {
      const [a, c] = await Promise.all([fetchAllArtistsAdmin(), fetchPendingClaims()])
      setArtists(a)
      setClaims(c)
      setLoadError(false)
    } catch {
      setLoadError(true)
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const run = async (id: string, fn: () => Promise<void>, after?: () => Promise<void>) => {
    setBusyId(id)
    setError(null)
    setMailNotice(null)
    try {
      await fn()
      await reload()
      await after?.()
    } catch (e) {
      setError(artistErrorMessage(e))
    } finally {
      setBusyId(null)
    }
  }

  /** Accepting an artist stands even if the email fails: say so and leave the
   *  "Enviar bienvenida" button as the way to retry. */
  const welcome = async (artistId: string) => {
    try {
      const to = await sendArtistWelcome(artistId)
      if (to) setMailNotice(`Correo de bienvenida enviado a ${to}`)
    } catch (e) {
      setMailNotice(
        `El perfil quedó aprobado, pero el correo de bienvenida no salió. ${(e as Error).message} Reintenta con “Enviar bienvenida” en el catálogo.`,
      )
    }
  }
  const welcomeAgain = async (artistId: string) => {
    setBusyId(artistId)
    setMailNotice(null)
    try {
      setMailNotice(`Correo de bienvenida enviado a ${await sendArtistWelcome(artistId, true)}`)
    } catch (e) {
      setMailNotice(`El correo de bienvenida no salió. ${(e as Error).message}`)
    } finally {
      setBusyId(null)
    }
  }

  const pendingProfiles = useMemo(
    () => (artists ?? []).filter((a) => a.status === 'pending'),
    [artists],
  )
  const catalog = useMemo(() => {
    const needle = foldText(q.trim())
    const rest = (artists ?? []).filter(
      (a) => a.status !== 'pending' && (kindFilter === 'all' || a.kind === kindFilter),
    )
    return needle ? rest.filter((a) => foldText(a.name).includes(needle)) : rest
  }, [artists, q, kindFilter])

  const editInitial = useMemo(
    () => (editing && editing !== 'new' ? toArtistInput(editing) : EMPTY_ARTIST),
    [editing],
  )

  if (!session) return null
  if (loadError) {
    return (
      <p role="alert" className="text-xs tracking-[0.15em] text-white/60">
        NO PUDIMOS CARGAR LOS ARTISTAS. RECARGA LA PÁGINA.
      </p>
    )
  }
  if (artists === null) {
    return (
      <p className="noid-label animate-pulse py-8 text-center" role="status">
        CARGANDO
      </p>
    )
  }

  if (editing) {
    return (
      <div className="flex flex-col gap-8">
        <div className="flex items-center justify-between gap-4">
          <p className="noid-label">{editing === 'new' ? 'NUEVO PERFIL' : `EDITAR · ${editing.name}`}</p>
          {editing !== 'new' && (
            <Link to={`/artistas/${editing.slug}`} className={actionBtn} target="_blank">
              Ver perfil ↗
            </Link>
          )}
        </div>
        {editing === 'new' && (
          <div className="flex flex-wrap items-center gap-3" role="group" aria-label="Categoría">
            <span className="mr-2 text-[10px] uppercase tracking-[0.3em] text-white/50">Categoría</span>
            {KINDS.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={newKind === k}
                onClick={() => setNewKind(k)}
                className={pillBtn(newKind === k)}
              >
                {KIND_LABEL[k].plural}
              </button>
            ))}
          </div>
        )}
        <ArtistForm
          key={editing === 'new' ? 'new' : editing.id}
          initial={editInitial}
          uploaderId={session.user.id}
          submitLabel={editing === 'new' ? 'Crear perfil' : 'Guardar cambios'}
          onCancel={() => setEditing(null)}
          onSubmit={async (input) => {
            if (editing === 'new') await createArtistAdmin(input, newKind, endPosition(artists, newKind))
            else await updateArtist(editing.id, input)
            await reload()
            setEditing(null)
          }}
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-14">
      {error && (
        <p role="alert" className="text-xs tracking-[0.1em] text-accent">
          {error}
        </p>
      )}

      {/* claim requests */}
      <section className="flex flex-col gap-5" aria-label="Solicitudes de vinculación">
        <h2 className="noid-label">
          SOLICITUDES DE VINCULACIÓN {claims.length > 0 && <span className="text-accent">· {claims.length}</span>}
        </h2>
        {claims.length === 0 ? (
          <p className="text-[11px] tracking-[0.1em] text-white/40">Sin solicitudes pendientes.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {claims.map((c) => (
              <li key={c.id} className="noid-card flex flex-col gap-4 p-5 sm:flex-row sm:items-start">
                <ArtistThumb name={c.artist_name} imageUrl={c.artist_image} className="w-16 shrink-0" />
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <p className="text-xs uppercase tracking-[0.15em] text-white">
                    <Link to={`/artistas/${c.artist_slug}`} target="_blank" className="hover:underline">
                      {c.artist_name}
                    </Link>
                  </p>
                  <p className="break-all text-[11px] tracking-[0.05em] text-white/60">
                    Solicita: {c.display_name || 'Sin nombre'} · {c.email ?? '—'}
                  </p>
                  {c.message && (
                    <p className="whitespace-pre-line text-[11px] leading-relaxed tracking-[0.05em] text-white/50">
                      “{c.message}”
                    </p>
                  )}
                  <p className="text-[9px] uppercase tracking-[0.25em] text-white/30">
                    {new Date(c.created_at).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' })}
                  </p>
                </div>
                <div className="flex shrink-0 gap-5">
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => void run(c.id, () => reviewClaim(c.id, true), () => welcome(c.artist_id))}
                    className={`${actionBtn} text-accent hover:text-white`}
                  >
                    Aprobar
                  </button>
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => void run(c.id, () => reviewClaim(c.id, false))}
                    className={actionBtn}
                  >
                    Rechazar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* self-created profiles awaiting approval */}
      {pendingProfiles.length > 0 && (
        <section className="flex flex-col gap-5" aria-label="Perfiles por aprobar">
          <h2 className="noid-label">
            PERFILES NUEVOS POR APROBAR <span className="text-accent">· {pendingProfiles.length}</span>
          </h2>
          <ul className="flex flex-col gap-3">
            {pendingProfiles.map((a) => (
              <ArtistRow
                key={a.id}
                artist={a}
                busy={busyId !== null}
                onEdit={() => setEditing(a)}
                actions={
                  <>
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() =>
                        void run(
                          a.id,
                          () => setArtistStatus(a.id, 'approved', endPosition(artists, a.kind)),
                          a.user_id ? () => welcome(a.id) : undefined,
                        )
                      }
                      className={`${actionBtn} text-accent hover:text-white`}
                    >
                      Aprobar
                    </button>
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => void run(a.id, () => setArtistStatus(a.id, 'hidden'))}
                      className={actionBtn}
                    >
                      Rechazar
                    </button>
                  </>
                }
              />
            ))}
          </ul>
        </section>
      )}

      {/* catalog */}
      <section className="flex flex-col gap-5" aria-label="Catálogo de artistas">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="noid-label">CATÁLOGO · {catalog.length}</h2>
          <div className="flex items-center gap-6 self-start">
            <Link
              to={kindFilter === 'artist' ? '/artistas?ver=artistas&ordenar=1' : '/artistas?ordenar=1'}
              target="_blank"
              className={actionBtn}
            >
              Cambiar orden ↗
            </Link>
            <button type="button" onClick={() => setEditing('new')} className="noid-button">
              + Nuevo perfil
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-3" role="group" aria-label="Filtrar por categoría">
          {(['all', ...KINDS] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kindFilter === k}
              onClick={() => setKindFilter(k)}
              className={pillBtn(kindFilter === k)}
            >
              {k === 'all' ? 'Todos' : KIND_LABEL[k].plural}
            </button>
          ))}
        </div>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="BUSCAR"
          aria-label="Buscar artista"
          className="w-full border border-white/10 bg-transparent px-4 py-3 text-xs uppercase tracking-[0.2em] text-white placeholder:text-white/25 focus:border-white/40 focus:outline-none"
        />
        <ul className="flex flex-col gap-3">
          {catalog.map((a) => (
            <ArtistRow
              key={a.id}
              artist={a}
              busy={busyId !== null}
              onEdit={() => setEditing(a)}
              actions={
                <>
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() =>
                      void run(
                        a.id,
                        () => setArtistStatus(a.id, a.status === 'approved' ? 'hidden' : 'approved'),
                        // a rejected profile shown later is accepted here (sent once only)
                        a.status === 'hidden' && a.user_id ? () => welcome(a.id) : undefined,
                      )
                    }
                    className={actionBtn}
                  >
                    {a.status === 'approved' ? 'Ocultar' : 'Mostrar'}
                  </button>
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() =>
                      void run(a.id, () =>
                        setArtistKind(a.id, otherKind(a.kind), endPosition(artists, otherKind(a.kind))),
                      )
                    }
                    className={actionBtn}
                  >
                    → {KIND_LABEL[otherKind(a.kind)].plural}
                  </button>
                  {a.user_id && a.status === 'approved' && (
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => void welcomeAgain(a.id)}
                      className={actionBtn}
                    >
                      Enviar bienvenida
                    </button>
                  )}
                  {a.user_id && (
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => void run(a.id, () => unlinkArtistOwner(a.id))}
                      className={actionBtn}
                    >
                      Desvincular
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => setToDelete(a)}
                    className={actionBtn}
                  >
                    Eliminar
                  </button>
                </>
              }
            />
          ))}
        </ul>
      </section>

      {/* fixed: the row that triggered it can be far down the catalog */}
      <div role="status" className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-4">
        {mailNotice && (
          <div className="pointer-events-auto flex max-w-xl items-start gap-5 border border-white/20 bg-black px-5 py-4">
            <p className="min-w-0 text-xs leading-relaxed tracking-[0.05em] text-white [overflow-wrap:anywhere]">
              {mailNotice}
            </p>
            <button type="button" onClick={() => setMailNotice(null)} className={`${actionBtn} shrink-0 leading-relaxed`}>
              Cerrar
            </button>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={toDelete !== null}
        title="ELIMINAR PERFIL"
        copy={`Se borrará el perfil de ${toDelete?.name ?? ''} del catálogo. Si solo quieres sacarlo de la vista pública, usa Ocultar.`}
        confirmLabel="Eliminar"
        onCancel={() => setToDelete(null)}
        onConfirm={() => {
          const a = toDelete
          setToDelete(null)
          if (a) void run(a.id, () => deleteArtist(a.id))
        }}
      />
    </div>
  )
}

function ArtistRow({
  artist,
  busy,
  onEdit,
  actions,
}: {
  artist: AdminArtist
  busy: boolean
  onEdit: () => void
  actions: ReactNode
}) {
  return (
    <li className="noid-card flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
      <ArtistThumb name={artist.name} imageUrl={artist.image_url} className="w-14 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Link
          to={`/artistas/${artist.slug}`}
          target="_blank"
          className="truncate text-xs uppercase tracking-[0.15em] text-white hover:underline"
        >
          {artist.name}
        </Link>
        <p className="truncate text-[9px] uppercase tracking-[0.2em] text-white/40">
          <span className="text-white/70">{KIND_LABEL[artist.kind].singular}</span>
          {' · '}
          <span className={artist.status === 'approved' ? '' : 'text-accent'}>
            {STATUS_LABEL[artist.status]}
          </span>
          {' · '}
          {artist.user_id ? `Vinculado: ${artist.owner?.display_name || 'cuenta sin nombre'}` : 'Sin vincular'}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap gap-5">
        <button type="button" disabled={busy} onClick={onEdit} className={actionBtn}>
          Editar
        </button>
        {actions}
      </div>
    </li>
  )
}

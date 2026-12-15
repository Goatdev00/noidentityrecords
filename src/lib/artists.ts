import { supabase } from './supabase'

/** Artist catalog data layer (/artistas). RLS + the artists_guard trigger are
 *  the real gate: owners can't change status/ownership/slug, links must be
 *  http(s), tracks must be SoundCloud. The checks here only give early,
 *  friendly errors. */

export type ArtistLink = { label: string; url: string }
export type ArtistTrack = { url: string; title?: string }
export type ArtistStatus = 'pending' | 'approved' | 'hidden'
/** producer = made music for the label · artist = podcasts, specials and
 *  resident sessions. Only the label sets it (guard trigger). */
export type ArtistKind = 'producer' | 'artist'

export const KIND_LABEL: Record<ArtistKind, { plural: string; singular: string }> = {
  producer: { plural: 'Productores', singular: 'Productor' },
  artist: { plural: 'Artistas', singular: 'Artista' },
}

export type Artist = {
  id: string
  slug: string
  name: string
  subtitle: string | null
  city: string | null
  bio: string | null
  image_url: string | null
  links: ArtistLink[]
  tracks: ArtistTrack[]
  documents: ArtistLink[]
  status: ArtistStatus
  kind: ArtistKind
  /** manual order inside its category (set by the label); ties → by name */
  position: number
  user_id: string | null
}

export type ArtistCard = Pick<
  Artist,
  'id' | 'slug' | 'name' | 'subtitle' | 'image_url' | 'kind' | 'position'
>

/** What an owner (or admin) can edit. */
export type ArtistInput = {
  name: string
  subtitle: string | null
  city: string | null
  bio: string | null
  image_url: string | null
  links: ArtistLink[]
  tracks: ArtistTrack[]
  documents: ArtistLink[]
}

export const EMPTY_ARTIST: ArtistInput = {
  name: '',
  subtitle: null,
  city: null,
  bio: null,
  image_url: null,
  links: [],
  tracks: [],
  documents: [],
}

/** Artist row → editable input (drops server-only fields). */
export function toArtistInput(a: ArtistInput): ArtistInput {
  return {
    name: a.name,
    subtitle: a.subtitle,
    city: a.city,
    bio: a.bio,
    image_url: a.image_url,
    links: a.links ?? [],
    tracks: a.tracks ?? [],
    documents: a.documents ?? [],
  }
}

export const LIMITS = {
  name: 80,
  subtitle: 80,
  city: 60,
  bio: 4000,
  links: 12,
  tracks: 8,
  documents: 6,
  label: 40,
  docBytes: 10 * 1024 * 1024,
} as const

const ARTIST_COLS =
  'id, slug, name, subtitle, city, bio, image_url, links, tracks, documents, status, kind, position, user_id'
const CARD_COLS = 'id, slug, name, subtitle, image_url, kind, position'

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, 'es', { sensitivity: 'base', numeric: true })

/** Catalog order: the label's manual order, alphabetical where it hasn't set
 *  one (every profile starts at position 0, so an untouched list is A–Z). */
export const byCatalogOrder = (
  a: { position: number; name: string },
  b: { position: number; name: string },
) => a.position - b.position || byName(a, b)

// ── public ───────────────────────────────────────────────────────────────────

/** Approved artists in catalog order (see byCatalogOrder). */
export async function fetchCatalog(): Promise<ArtistCard[]> {
  const { data, error } = await supabase
    .from('artists')
    .select(CARD_COLS)
    .eq('status', 'approved')
  if (error) throw error
  return ((data ?? []) as ArtistCard[]).sort(byCatalogOrder)
}

/** One profile — approved for everyone; pending/hidden only for its owner/admin. */
export async function fetchArtistBySlug(slug: string): Promise<Artist | null> {
  const { data, error } = await supabase
    .from('artists')
    .select(ARTIST_COLS)
    .eq('slug', slug)
    .maybeSingle()
  if (error) throw error
  return (data as Artist | null) ?? null
}

// ── owner ────────────────────────────────────────────────────────────────────

export async function fetchMyArtist(userId: string): Promise<Artist | null> {
  const { data, error } = await supabase
    .from('artists')
    .select(ARTIST_COLS)
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw error
  return (data as Artist | null) ?? null
}

/** Self-service create: the guard forces status='pending' and ownership. */
export async function createMyArtist(input: ArtistInput): Promise<Artist> {
  const { data, error } = await supabase.from('artists').insert(input).select(ARTIST_COLS).single()
  if (error) throw error
  return data as Artist
}

export async function updateArtist(id: string, input: Partial<ArtistInput>): Promise<Artist> {
  const { data, error } = await supabase
    .from('artists')
    .update(input)
    .eq('id', id)
    .select(ARTIST_COLS)
  if (error) throw error
  if (!data || data.length === 0) throw new Error('not updated')
  return data[0] as Artist
}

/** Uploads a photo or PDF to artists/{uid}/… and returns its public URL. */
export async function uploadArtistFile(
  userId: string,
  file: File,
  kind: 'photo' | 'doc',
): Promise<string> {
  const ext = (file.name.split('.').pop() || (kind === 'doc' ? 'pdf' : 'jpg'))
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
  const rand = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  const path = `${userId}/${kind}-${rand}.${ext}`
  const { error } = await supabase.storage
    .from('artists')
    .upload(path, file, { contentType: file.type, cacheControl: '2592000' })
  if (error) throw error
  return supabase.storage.from('artists').getPublicUrl(path).data.publicUrl
}

// ── claims ("este perfil soy yo") ────────────────────────────────────────────

export type ClaimStatus = 'pending' | 'approved' | 'rejected'

export type MyClaim = {
  id: string
  status: ClaimStatus
  created_at: string
  artist: { name: string; slug: string } | null
}

/** Approved profiles nobody has linked yet — the ones a new user can claim. */
export async function fetchClaimable(): Promise<ArtistCard[]> {
  const { data, error } = await supabase
    .from('artists')
    .select(CARD_COLS)
    .eq('status', 'approved')
    .is('user_id', null)
  if (error) throw error
  return ((data ?? []) as ArtistCard[]).sort(byName)
}

export async function fetchMyClaims(): Promise<MyClaim[]> {
  const { data, error } = await supabase
    .from('artist_claims')
    .select('id, status, created_at, artist:artists(name, slug)')
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as unknown as MyClaim[]
}

/** Plain insert (user_id defaults to auth.uid()); RLS checks the profile is
 *  approved + unclaimed and that the user owns none. */
export async function submitClaim(artistId: string, message: string | null): Promise<void> {
  const { error } = await supabase
    .from('artist_claims')
    .insert({ artist_id: artistId, message: message?.trim() || null })
  if (error) throw error
}

export async function cancelClaim(claimId: string): Promise<void> {
  const { error } = await supabase.from('artist_claims').delete().eq('id', claimId)
  if (error) throw error
}

// ── admin / super ────────────────────────────────────────────────────────────

export type AdminArtist = Artist & { owner: { display_name: string | null } | null }

export async function fetchAllArtistsAdmin(): Promise<AdminArtist[]> {
  const { data, error } = await supabase
    .from('artists')
    .select(`${ARTIST_COLS}, owner:profiles(display_name)`)
  if (error) throw error
  // same order as /artistas: Productores first, then Artistas
  return ((data ?? []) as unknown as AdminArtist[]).sort((a, b) =>
    a.kind === b.kind ? byCatalogOrder(a, b) : a.kind === 'producer' ? -1 : 1,
  )
}

/** Where a profile entering `kind` goes: last, if the label has ordered that
 *  category; otherwise 0 so it just takes its alphabetical place. */
export function endPosition(
  list: { kind: ArtistKind; position: number; status: ArtistStatus }[],
  kind: ArtistKind,
): number {
  const max = Math.max(0, ...list.filter((a) => a.kind === kind && a.status !== 'pending').map((a) => a.position))
  return max === 0 ? 0 : max + 1
}

/** Saves a manual order: `orderedIds[i]` gets position i + 1. Only rows whose
 *  position actually changes are written (admin-only: RLS + guard). */
export async function saveArtistOrder(
  orderedIds: string[],
  current: ReadonlyMap<string, number>,
): Promise<void> {
  const changed = orderedIds
    .map((id, i) => ({ id, position: i + 1 }))
    .filter((r) => current.get(r.id) !== r.position)
  const results = await Promise.all(
    changed.map((r) =>
      supabase.from('artists').update({ position: r.position }).eq('id', r.id).select('id'),
    ),
  )
  for (const { data, error } of results) {
    if (error) throw error
    if (!data || data.length === 0) throw new Error('not updated')
  }
}

/** Admin-created profiles are published right away and stay unclaimed. */
export async function createArtistAdmin(
  input: ArtistInput,
  kind: ArtistKind,
  position: number,
): Promise<Artist> {
  const { data, error } = await supabase
    .from('artists')
    .insert({ ...input, kind, position, status: 'approved' })
    .select(ARTIST_COLS)
    .single()
  if (error) throw error
  return data as Artist
}

/** `position` when publishing a new profile, so it lands at the end of an
 *  ordered category (see endPosition). */
export async function setArtistStatus(id: string, status: ArtistStatus, position?: number): Promise<void> {
  const { data, error } = await supabase
    .from('artists')
    .update(position === undefined ? { status } : { status, position })
    .eq('id', id)
    .select('id')
  if (error) throw error
  if (!data || data.length === 0) throw new Error('not updated')
}

export async function setArtistKind(id: string, kind: ArtistKind, position: number): Promise<void> {
  const { data, error } = await supabase
    .from('artists')
    .update({ kind, position })
    .eq('id', id)
    .select('id')
  if (error) throw error
  if (!data || data.length === 0) throw new Error('not updated')
}

export async function unlinkArtistOwner(id: string): Promise<void> {
  const { data, error } = await supabase
    .from('artists')
    .update({ user_id: null })
    .eq('id', id)
    .select('id')
  if (error) throw error
  if (!data || data.length === 0) throw new Error('not updated')
}

export async function deleteArtist(id: string): Promise<void> {
  const { error } = await supabase.from('artists').delete().eq('id', id)
  if (error) throw error
}

export type PendingClaim = {
  id: string
  artist_id: string
  artist_name: string
  artist_slug: string
  artist_image: string | null
  user_id: string
  display_name: string | null
  email: string | null
  message: string | null
  created_at: string
}

export async function fetchPendingClaims(): Promise<PendingClaim[]> {
  const { data, error } = await supabase.rpc('artist_claims_admin')
  if (error) throw error
  return (data ?? []) as PendingClaim[]
}

export async function reviewClaim(claimId: string, approve: boolean): Promise<void> {
  const { error } = await supabase.rpc('review_artist_claim', {
    p_claim_id: claimId,
    p_approve: approve,
  })
  if (error) throw error
}

/** Welcome + how-to email to the profile's owner (welcome-artist Edge
 *  Function). Goes out once per profile unless the label asks for it `again`.
 *  Returns the address it went to, or null if it had already been sent. */
export async function sendArtistWelcome(artistId: string, again = false): Promise<string | null> {
  const { data, error } = await supabase.functions.invoke('welcome-artist', {
    body: { artist_id: artistId, again },
  })
  if (error) {
    const res = (error as { context?: unknown }).context
    const body = res instanceof Response ? await res.json().catch(() => null) : null
    throw new Error(body?.error ?? 'No hubo respuesta del servicio de correo.')
  }
  const { status, to } = data as { status: 'sent' | 'already'; to: string }
  return status === 'sent' ? to : null
}

// ── helpers ──────────────────────────────────────────────────────────────────

/** Accent/case-insensitive form for search ("tepe" finds "Tepé", "zepol" ZĒPØL). */
export function foldText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[øØ]/g, 'o')
    .replace(/[æÆ]/g, 'ae')
    .toLowerCase()
}

/** Name search for the catalog. Punctuation and spacing don't count, so
 *  "i am" and "iam" find "I-AM", "tam" finds "T.A.M", "98rpm" "9 8 r p m". */
export function matchesName(name: string, query: string): boolean {
  const words = (s: string) => foldText(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const n = words(name)
  const q = words(query)
  if (n.includes(q)) return true
  // joined-up match, only from the start of a word: "i am" isn't "santIAMén"
  const parts = n.split(' ')
  const joined = q.replace(/ /g, '')
  return parts.some((_, i) => parts.slice(i).join('').startsWith(joined))
}

/** "instagram.com/x" → "https://instagram.com/x"; null if not a web URL. */
export function normalizeUrl(raw: string): string | null {
  const s = raw.trim()
  if (!s || /\s/.test(s)) return null
  const withScheme = /^https?:\/\//i.test(s) ? s : `https://${s}`
  try {
    const u = new URL(withScheme)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
    if (!u.hostname.includes('.')) return null
    return u.toString()
  } catch {
    return null
  }
}

/** The web address inside whatever was pasted: share texts from apps often
 *  come as "Escucha X en #SoundCloud https://on.soundcloud.com/…". */
function extractUrl(raw: string): string | null {
  const s = raw.trim()
  if (!s) return null
  const found = s.match(/https?:\/\/[^\s<>"']+/i)?.[0] ?? (/\s/.test(s) ? null : s)
  return found ? normalizeUrl(found.replace(/[).,;!?]+$/, '')) : null
}

const EMAIL_RE = /^[^\s@/?#]+@[^\s@/?#]+\.[^\s@/?#]{2,}$/

/** A pasted link, email or phone → what the profile button opens: emails
 *  become mailto:, phone numbers become WhatsApp (wa.me). */
export function parseLink(raw: string): { url: string } | { error: string } {
  const s = raw.trim().replace(/^mailto:/i, '')
  if (!s) return { error: 'Pega un link, un correo o un número de WhatsApp.' }
  if (EMAIL_RE.test(s)) return { url: `mailto:${s}` }
  if (/^\+?[\d\s().-]+$/.test(s)) {
    const digits = s.replace(/\D/g, '')
    if (s.startsWith('+') && digits.length >= 8 && digits.length <= 15) return { url: `https://wa.me/${digits}` }
    // a Colombian cell number written without +57
    if (/^3\d{9}$/.test(digits)) return { url: `https://wa.me/57${digits}` }
    return { error: 'Escribe el número con el indicativo del país, por ejemplo +57 300 123 4567.' }
  }
  const url = extractUrl(s)
  return url ? { url } : { error: 'No encontramos un link ahí. Pega la dirección completa, un correo o un número.' }
}

/** How a saved link reads in the editor (the email or number, not mailto:). */
export function linkDisplay(url: string): string {
  if (url.startsWith('mailto:')) return url.slice(7)
  const wa = url.match(/^https:\/\/wa\.me\/(\d+)$/)
  return wa ? `+${wa[1]}` : url
}

const PLAYABLE_SC = /^https:\/\/api\.soundcloud\.com\/(tracks|playlists|users)\/\d+(\?secret_token=s-[A-Za-z0-9]+)?$/

/** Any SoundCloud link (full, mobile, short, or inside a share text) → a URL
 *  the SoundCloud player can play, plus the track's title. SoundCloud's oEmbed
 *  tells which track a short link points to and whether it exists at all.
 *  Throws an Error with a message for the person. */
export async function resolveSoundcloud(raw: string): Promise<ArtistTrack> {
  const url = extractUrl(raw)
  const u = url ? new URL(url) : null
  if (!u || !/(^|\.)soundcloud\.(com|app\.goo\.gl)$/i.test(u.hostname)) {
    throw new Error('Pega un link de SoundCloud.')
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, '')
  // full links play as they are once tracking (?utm_…, ?si=…) is dropped
  const plain = host === 'soundcloud.com' || host === 'm.soundcloud.com' ? `https://soundcloud.com${u.pathname.replace(/\/+$/, '')}` : null
  if (plain === 'https://soundcloud.com') throw new Error('Pega el link de una pista, un set o un perfil.')

  let res: Response
  try {
    res = await fetch(`https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(url!)}`, {
      signal: AbortSignal.timeout(10000),
    })
  } catch {
    // SoundCloud unreachable: a full link still plays, a short one can't be checked
    if (plain) return { url: plain }
    throw new Error('No pudimos abrir ese link corto. Pega el link completo de la pista.')
  }
  if (res.status === 404 || res.status === 403) {
    throw new Error('No encontramos eso en SoundCloud. Revisa el link y que la pista sea pública.')
  }
  if (!res.ok) {
    if (plain) return { url: plain }
    throw new Error('No pudimos abrir ese link corto. Pega el link completo de la pista.')
  }
  const data = (await res.json().catch(() => null)) as { title?: string; html?: string } | null
  const title = data?.title?.trim().slice(0, 160) || undefined
  if (plain) return { url: plain, title }
  const src = data?.html?.match(/[?&]url=([^&"]+)/)?.[1]
  const playable = src ? decodeURIComponent(src) : ''
  if (!PLAYABLE_SC.test(playable)) throw new Error('No pudimos abrir ese link corto. Pega el link completo de la pista.')
  return { url: playable, title }
}

/** Best-guess label for a pasted link, so most people never type one. */
export function guessLinkLabel(url: string): string {
  if (url.startsWith('mailto:')) return 'Correo'
  let host = ''
  try {
    host = new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return 'Web'
  }
  const known: [RegExp, string][] = [
    [/instagram\.com$/, 'Instagram'],
    [/soundcloud\.com$/, 'SoundCloud'],
    [/spotify\.com$|spotify\.link$|spoti\.fi$/, 'Spotify'],
    [/wa\.me$|whatsapp\.com$/, 'WhatsApp'],
    [/music\.apple\.com$/, 'Apple Music'],
    [/deezer\.com$|deezer\.page\.link$/, 'Deezer'],
    [/tidal\.com$/, 'Tidal'],
    [/twitch\.tv$/, 'Twitch'],
    [/vimeo\.com$/, 'Vimeo'],
    [/discogs\.com$/, 'Discogs'],
    [/threads\.(net|com)$/, 'Threads'],
    [/beacons\.ai$/, 'Beacons'],
    [/drive\.google\.com$/, 'Google Drive'],
    [/dropbox\.com$/, 'Dropbox'],
    [/t\.me$/, 'Telegram'],
    [/bandcamp\.com$/, 'Bandcamp'],
    [/(^|\.)ra\.co$|residentadvisor\.net$/, 'Resident Advisor'],
    [/youtube\.com$|youtu\.be$/, 'YouTube'],
    [/beatport\.com$/, 'Beatport'],
    [/mixcloud\.com$/, 'Mixcloud'],
    [/tiktok\.com$/, 'TikTok'],
    [/facebook\.com$/, 'Facebook'],
    [/(twitter|x)\.com$/, 'X'],
    [/linktr\.ee$/, 'Linktree'],
    [/behance\.net$/, 'Behance'],
    [/linkedin\.com$/, 'LinkedIn'],
  ]
  return known.find(([re]) => re.test(host))?.[1] ?? 'Web'
}

/** SoundCloud widget URL in the site's palette (compact, no artwork). */
export function soundcloudEmbedUrl(url: string): string {
  return `https://w.soundcloud.com/player/?url=${encodeURIComponent(
    url,
  )}&color=%23171616&auto_play=false&hide_related=true&show_comments=false&show_user=true&show_reposts=false&show_teaser=false&visual=false`
}

/** Supabase/Postgres error → message a person can act on. */
export function artistErrorMessage(e: unknown): string {
  const err = e as { code?: string; message?: string } | null
  const msg = err?.message ?? ''
  if (err?.code === '23505') {
    if (/artists_user_id_key/.test(msg) || /owns an artist/.test(msg))
      return 'Esta cuenta ya tiene un perfil de artista.'
    if (/artist_claims_one_pending/.test(msg))
      return 'Ya tienes una solicitud en revisión. Espera la respuesta o cancélala.'
    if (/already claimed/.test(msg)) return 'Ese perfil ya fue vinculado a otra cuenta.'
    return 'Ya existe un registro igual.'
  }
  if (err?.code === '42501' || /row-level security/.test(msg))
    return 'No tienes permiso para hacer esto (¿el perfil ya fue vinculado?).'
  if (/invalid link/.test(msg)) return 'Revisa los links: deben ser direcciones web completas.'
  if (/invalid track/.test(msg)) return 'Las pistas deben ser links de SoundCloud.'
  if (/invalid document/.test(msg)) return 'Revisa los documentos: cada uno necesita un nombre.'
  if (/too long|1-80/.test(msg)) return 'Algún texto es demasiado largo.'
  if (/mime|file type|not allowed/i.test(msg)) return 'Formato de archivo no permitido.'
  if (/size|too large|exceeded/i.test(msg)) return 'El archivo es demasiado pesado.'
  return 'Algo salió mal. Intenta de nuevo.'
}

// welcome-artist — welcome + how-to email for an artist the label just accepted.
//
// Called from Gestión → Artistas after approving a new profile or a claim.
// Admin/super only. The recipient always comes from the profile's owner in the
// database, never from the request, so this can't be used to mail anyone else.
//
// Sent once per account and profile: auth app_metadata (service-role only)
// remembers it, so hiding and showing a profile doesn't mail the artist again.
// `again: true` is the label's explicit "Enviar bienvenida" button.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.7'

const SITE = 'https://noidentityrecords.com'
const FROM = 'No.Identity Records <info@noidentityrecords.com>'
const REPLY_TO = 'noid.colombia@gmail.com'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } })

const esc = (s: string) =>
  (s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// Labels match the form in src/components/artists/ArtistForm.tsx — keep in sync.
const STEPS: [string, string][] = [
  ['Foto', 'Sube la que quieras. Después la mueves y la encuadras.'],
  ['Rol, ciudad y biografía', 'Qué haces, de dónde eres y tu historia.'],
  ['Links', 'Instagram, Spotify, Bandcamp, portafolio, booking. Hasta 12.'],
  ['Música', 'Pega links de SoundCloud y se podrán escuchar en tu perfil. Hasta 8.'],
  ['Documentos', 'Tu hoja de vida o portafolio en PDF. Hasta 6, de máximo 10 MB cada uno. Quedan públicos.'],
]

type Mail = { name: string; email: string; profileUrl: string; editUrl: string }

function welcomeHtml({ name, email, profileUrl, editUrl }: Mail): string {
  const font = "font-family:'Space Grotesk',Arial,Helvetica,sans-serif;"
  const p = `margin:0 0 20px;font-size:15px;line-height:1.7;color:#c4c4c4;${font}`
  const h2 = `margin:0 0 20px;font-size:12px;letter-spacing:.2em;text-transform:uppercase;color:#ffffff;font-weight:700;${font}`
  const button = (href: string, label: string, solid: boolean) =>
    `<a href="${esc(href)}" style="display:inline-block;border:1px solid #ffffff;background:${solid ? '#ffffff' : '#000000'};color:${solid ? '#000000' : '#ffffff'};text-decoration:none;font-size:12px;letter-spacing:.2em;text-transform:uppercase;font-weight:700;padding:15px 28px;${font}">${label}</a>`
  const steps = STEPS.map(
    ([title, copy], i) => `
<tr>
<td width="32" valign="top" style="padding:0 0 18px;font-size:14px;line-height:1.6;color:#8a8a8a;${font}">${i + 1}</td>
<td valign="top" style="padding:0 0 18px;font-size:14px;line-height:1.6;color:#c4c4c4;${font}"><strong style="color:#ffffff;">${title}.</strong> ${copy}</td>
</tr>`,
  ).join('')

  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"></head>
<body style="margin:0;padding:0;background:#000000;">
<div style="display:none;max-height:0;overflow:hidden;">Tu perfil de artista ya está publicado. Así lo completas.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#000000;"><tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;background:#000000;border:1px solid #222222;border-radius:4px;">
<tr><td style="padding:40px 28px 36px;">
<img src="${SITE}/logo-noid-wordmark.png" alt="NO.ID" width="120" style="display:block;margin:0 0 36px;border:0;" />
<h1 style="margin:0 0 24px;font-size:20px;line-height:1.4;letter-spacing:.06em;text-transform:uppercase;color:#ffffff;font-weight:700;${font}">Te damos la bienvenida, ${esc(name)}</h1>
<p style="${p}">Aceptamos tu perfil de artista. Ya está publicado en el catálogo de No.Identity Records y lo manejas tú desde tu cuenta.</p>
<div style="margin:0 0 40px;">${button(profileUrl, 'Ver mi perfil', true)}</div>
<h2 style="${h2}">Cómo completarlo</h2>
<p style="${p}">Entra a <a href="${esc(editUrl)}" style="color:#ffffff;">noidentityrecords.com/perfil/artista</a> con esta misma cuenta: <span style="color:#ffffff;word-break:break-all;">${esc(email)}</span>. Ahí puedes cambiar:</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${steps}
</table>
<p style="${p}">Al final, dale <strong style="color:#ffffff;">Guardar perfil</strong>. Los cambios se ven de inmediato y puedes volver a editarlo cuando quieras.</p>
<div style="margin:0 0 40px;">${button(editUrl, 'Editar mi perfil', false)}</div>
<h2 style="${h2}">Compártelo</h2>
<p style="${p}">Este es tu link: <a href="${esc(profileUrl)}" style="color:#ffffff;word-break:break-all;">${esc(profileUrl.replace('https://', ''))}</a></p>
<p style="margin:32px 0 0;padding:24px 0 0;border-top:1px solid #222222;font-size:13px;line-height:1.7;color:#8a8a8a;${font}">¿Tienes dudas? Responde a este correo.<br>No.Identity Records · Bogotá</p>
</td></tr></table>
</td></tr></table>
</body></html>`
}

function welcomeText({ name, email, profileUrl, editUrl }: Mail): string {
  return [
    `Te damos la bienvenida, ${name}`,
    'Aceptamos tu perfil de artista. Ya está publicado en el catálogo de No.Identity Records y lo manejas tú desde tu cuenta.',
    `Ver mi perfil: ${profileUrl}`,
    `CÓMO COMPLETARLO\nEntra a ${editUrl} con esta misma cuenta: ${email}. Ahí puedes cambiar:`,
    STEPS.map(([title, copy], i) => `${i + 1}. ${title}. ${copy}`).join('\n'),
    'Al final, dale "Guardar perfil". Los cambios se ven de inmediato y puedes volver a editarlo cuando quieras.',
    '¿Tienes dudas? Responde a este correo.\nNo.Identity Records · Bogotá',
  ].join('\n\n')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405)

  const url = Deno.env.get('SUPABASE_URL')!
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const resendKey = Deno.env.get('RESEND_API_KEY') ?? ''

  try {
    const { artist_id, again } = await req.json().catch(() => ({}))

    const userClient = createClient(url, anon, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    })
    const { data: { user: caller } } = await userClient.auth.getUser()
    if (!caller) return json({ error: 'No autenticado' }, 401)

    const admin = createClient(url, service)
    // same rule as public.is_admin()
    const { data: prof } = await admin
      .from('profiles').select('role, is_super').eq('id', caller.id).maybeSingle()
    if (prof?.role !== 'admin' && !prof?.is_super) return json({ error: 'No autorizado' }, 403)

    if (typeof artist_id !== 'string' || !artist_id) return json({ error: 'Falta el artista.' }, 400)
    const { data: artist } = await admin
      .from('artists').select('id, slug, name, status, user_id').eq('id', artist_id).maybeSingle()
    if (!artist) return json({ error: 'Ese perfil ya no existe.' }, 404)
    if (artist.status !== 'approved') return json({ error: 'El perfil todavía no está publicado.' }, 409)
    if (!artist.user_id) return json({ error: 'El perfil no está vinculado a ninguna cuenta.' }, 409)

    const { data: { user: owner } } = await admin.auth.admin.getUserById(artist.user_id)
    if (!owner?.email) return json({ error: 'La cuenta del artista no tiene correo.' }, 422)
    if (!again && owner.app_metadata?.artist_welcomed === artist.id) {
      return json({ status: 'already', to: owner.email })
    }
    if (!resendKey) return json({ error: 'Falta configurar el envío de correos.' }, 500)

    const name = String(artist.name).replace(/\s+/g, ' ').trim()
    const mail: Mail = {
      name,
      email: owner.email,
      profileUrl: `${SITE}/artistas/${artist.slug}`,
      editUrl: `${SITE}/perfil/artista`,
    }
    const sent = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
        // two approvals racing each other still send one email
        ...(again ? {} : { 'Idempotency-Key': `artist-welcome/${artist.id}/${owner.id}` }),
      },
      body: JSON.stringify({
        from: FROM,
        to: [owner.email],
        reply_to: REPLY_TO,
        subject: `${name}, te damos la bienvenida a No.Identity Records`,
        html: welcomeHtml(mail),
        text: welcomeText(mail),
      }),
    })
    if (!sent.ok) {
      console.error('resend', sent.status, (await sent.text()).slice(0, 300))
      return json({ error: `El servicio de correo respondió ${sent.status}.` }, 502)
    }

    const { error: markError } = await admin.auth.admin.updateUserById(owner.id, {
      app_metadata: { artist_welcomed: artist.id },
    })
    if (markError) console.error('mark welcomed', markError.message) // the email did go out

    return json({ status: 'sent', to: owner.email })
  } catch (e) {
    return json({ error: `Error: ${e instanceof Error ? e.message : String(e)}` }, 500)
  }
})

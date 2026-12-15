# NO.ID RECORDS — plataforma web

Sello y colectivo de techno de Bogotá. Tres secciones: **Academia** (cursos online), **Merch** (tienda) y **Música** (embeds de Bandcamp/SoundCloud).

**Stack:** Vite + React 18 + TypeScript + Tailwind CSS 4 + React Router · Supabase (Postgres/Auth/Storage/Edge Functions) · Resend (emails) · Bold (pagos COP) · GitHub Pages (deploy estático).

## Arquitectura

- SPA 100% estática publicada en GitHub Pages con dominio propio `noidentityrecords.com`.
- Toda la lógica sensible (pagos, inscripciones, correos, certificados, stock) vive en **Supabase Edge Functions** — nunca en el cliente.
- El frontend solo usa la **anon key** de Supabase; la seguridad real es **Row Level Security**.
- Cero secretos en el repo: `.env` local ignorado, secrets de GitHub Actions para el build, secrets de Supabase para las Edge Functions.

## Correr en local

```bash
npm install
cp .env.example .env   # y completa las variables
npm run dev            # http://localhost:5173
npm run build          # build de producción en dist/ (+ 404.html de fallback SPA)
npm run preview        # sirve el build
```

Requiere Node 20+.

## Estructura

```
src/
  components/       # UI compartida (layout, tarjetas, embeds, cursor light)
  pages/            # una por ruta
  data/             # datos estáticos (mediaEmbeds → migra a la tabla media_embeds en fase 2)
  lib/              # constantes y utilidades
public/
  CNAME             # dominio propio para GitHub Pages
  logo-noid.png     # logo de la marca
reference/          # HTML original del sitio (referencia de diseño)
```

## Sistema de diseño

Tokens en `src/index.css` (`@theme` de Tailwind 4 → CSS variables):

- Fondo negro puro `#000` con gradiente radial sutil fijo (`#1a1a1a` → `#000`).
- **Space Grotesk** (300/400/700) para cuerpo; **Syncopate** (400/700) para títulos y etiquetas, siempre uppercase con tracking amplio (0.15em títulos, 0.6–0.8em etiquetas). Fallback local a `Horizon`.
- Jerarquía por **opacidad**, no por color (100% texto, ~40% etiquetas, 30–60% metadatos).
- Tarjetas con borde `rgba(255,255,255,0.05)` → `0.2` en hover + `translateY(-5px)`.
- Transiciones `cubic-bezier(0.16, 1, 0.3, 1)`. Acento `#9a64ff` solo en detalles.
- **Aguamarina `#16c0b6`** (`--color-aqua`, rediseño de `NOIDENTITYWEB.pdf`, dic 2026): en los títulos: títulos de sección (`.noid-heading`, Syncopate 700) del inicio y de las páginas públicas, títulos de página (`text-aqua`: Record Label, Eventos, Nosotros, Hablemos, pestaña activa de Artistas, nombre de sección en los estados vacíos) y las flechas triangulares del carrusel de cursos. Los nombres de contenido (curso, producto, artista, evento) siguen en blanco; las áreas de cuenta y administración no cambian.
- **Inicio** (en este orden): curso destacado → próximo evento → logo + barra → Merch (franja que avanza sola hacia la izquierda en bucle, repitiendo los productos; se detiene con el mouse encima o con el foco del teclado; con «reducir movimiento» queda quieta y se desliza a mano) → «NO.IDENTITY RECORDS» → línea → Record Label → línea → Academia (el curso otra vez; con varios cursos muestra uno distinto al de arriba) → Artistas (4 productores al azar en cada visita, primero los que tienen foto; cualquier tarjeta abre el catálogo completo, no el perfil) → «¿Quieres ser parte del sello?» → Podcast → «Mándanos tu podcast». Las dos invitaciones abren `/contacto?motivo=sello|podcast`, que llega con el asunto y una pista del mensaje ya puestos.
- **Títulos que llevan a su sección**: en el inicio cada título de sección abre su página (igual que «Ver todo») y «NO.IDENTITY RECORDS» abre Nosotros; en curso, artista y producto la etiqueta de arriba (ACADEMIA / PRODUCTOR o ARTISTA / MERCH) vuelve a su sección; Nosotros → Artistas abre el catálogo; los estados vacíos aceptan `to`. Hover: baja la opacidad. Un título nunca enlaza a la página en la que ya estás.
- **Buscadores** (`src/lib/search.ts`, `searchRank`): ignoran mayúsculas, tildes, espacios y signos, leen números como letras (`l0l4` = `lola`) y aguantan errores de tipeo (1 letra en palabras de 4–6, 2 en 7–9); ordenan exacto → empieza igual → contiene → parecido. Se usan en el catálogo (busca en Productores y Artistas a la vez), Gestión → Artistas, vincular perfil, Inscritos y Mailing.
- Luz que sigue el cursor (200px, `mix-blend-mode: screen`) — solo desktop, respeta `prefers-reduced-motion`.

## Base de datos (Supabase)

Migraciones en `supabase/migrations/` (aplicadas en orden):

| Archivo | Contenido |
|---|---|
| `…120000_initial_schema.sql` | 14 tablas, funciones helper (`is_admin`, `is_teacher_or_admin`), trigger `on_auth_user_created` (crea `profiles` con role `student`), índices |
| `…120100_rls_policies.sql` | RLS activado en TODAS las tablas + políticas comentadas + grants por columna en `profiles` + RPC `verify_certificate(code)` |
| `…120200_storage_buckets.sql` | Buckets `course-covers`/`merch-images`/`avatars` (públicos) y `certificates` (privado, solo URLs firmadas) + políticas de subida por carpeta `{uid}/` |
| `…120300_seed_media_embeds.sql` | Seed idempotente de `media_embeds` (solo si la tabla está vacía) |

**Modelo de seguridad:** el frontend solo tiene la anon key; las tablas de dinero/acceso (`payments`, `enrollments`, `orders`, `order_items`, `certificates`) **no tienen políticas de escritura** — solo las Edge Functions (service role) escriben en ellas, y además los privilegios INSERT/UPDATE/DELETE están revocados para `anon`/`authenticated`. `lesson_content` vive separada de `lessons` y solo es legible con enrollment (o siendo el maestro dueño/admin) — con una excepción: la **primera lección** de cada curso publicado (primer módulo, primera posición; se llame como se llame) es abierta para todos y se reproduce en la landing del curso como **Introducción** (RPC `preview_lesson_id`, migración `20261104120000_free_preview_lesson.sql`).

**Reproductor blindado** (`LessonPlayer`): YouTube/Vimeo se cargan sin su interfaz (`controls=0` / `controls:false`) y el iframe nunca recibe clics (`pointer-events: none`) — no hay forma de saltar a YouTube desde el sitio (título, canal, "Mirar en YouTube", compartir, logo, clic derecho "copiar URL", sugeridos al pausar/terminar). Los controles son propios (play/pausa, barra, silencio, pantalla completa sobre el contenedor, teclado). Si el navegador bloquea el primer play iniciado desde fuera del iframe (Safari/iOS), solo ese primer toque llega al botón central del reproductor; los bordes (título/logo) siguen bloqueados. Límite honesto: el ID del video viaja al navegador (lo exige cualquier embed), así que alguien con herramientas de desarrollador podría encontrarlo; la protección real contra eso es Vimeo con privacidad por dominio ("solo incrustar en noidentityrecords.com"). El rol de un perfil no es editable por el cliente (grant por columnas). La verificación pública de certificados pasa por la RPC `verify_certificate`, nunca abriendo la tabla.

**Catálogo de artistas** (`/artistas`, migración `20261104130000_artist_catalog.sql`): la tabla `artists` pasó de grilla manual a catálogo autogestionado. Sembrada con 110 artistas sacados del SoundCloud del sello (`soundcloud.com/noidcol`: podcast/resident sessions, specials, lanzamientos NOID y remixes — sin premieres de otros sellos); foto = avatar de SoundCloud del artista cuando su perfil se verificó, si no la portada de su sesión No.ID o de su EP. Cualquier usuario logueado puede **crear** su perfil (queda `pending` hasta que el sello lo apruebe) o **solicitar vincular** uno existente sin dueño (`artist_claims`, una solicitud abierta por cuenta; el sello aprueba/rechaza en Gestión → Artistas vía RPC `review_artist_claim`, y `artist_claims_admin` le muestra el correo del solicitante). El trigger `artists_guard` valida links (solo http/https), pistas (solo SoundCloud) y documentos, y bloquea para no-admins `status`, `user_id` y `slug`. Una cuenta = un perfil. Fotos y PDFs (hoja de vida, portafolio) en el bucket público `artists/{uid}/` (10 MB, imágenes + PDF). El editor del dueño vive en `/perfil/artista`.

**Productores vs Artistas** (migración `20261127120000_artist_kind.sql`): columna `artists.kind` — `producer` = hizo música para el sello (sencillos/EPs NOID, compilados VA, remixes y edits; 34 al sembrar) y sale **primero** en `/artistas`; `artist` = podcasts, specials y residencias (`/artistas?ver=artistas`; 76). Solo el sello cambia la categoría (Gestión → Artistas: filtro, "→ Productores/Artistas" por fila, categoría al crear); los perfiles autocreados entran como `artist` y el guard impide que un dueño se cambie de categoría.

**Orden del catálogo** (sin migración: usa `artists.position`, que el guard ya reserva al sello): con la cuenta del sello (admin/super), `/artistas` muestra **Ordenar** → la misma grilla de fotos se vuelve arrastrable (mouse, mantener presionado en el celular, o teclado: espacio + flechas + espacio) y cada cambio se guarda solo (solo se escriben las filas que cambian; si falla, vuelve al último orden guardado). Gestión → Artistas tiene "Cambiar orden ↗" y lista en el mismo orden. Mientras el sello no ordene una categoría, todos quedan en `position = 0` y se ven A–Z; una vez ordenada, lo que entra (perfil aprobado, creado por el sello o movido de categoría) va al final.

**Registro de artistas y fotos**: al crear cuenta (`/login`) y en `/perfil/artista` se pide usar el mismo correo de Spotify for Artists o SoundCloud (`ArtistEmailNote`), para poder verificar identidad si hace falta; es un mensaje, no bloquea. Las fotos de perfil (cuenta y artista) aceptan cualquier imagen que el navegador pueda abrir: `PhotoCropper` la encuadra y la exporta a JPG cuadrado de máx. 1000 px antes de subirla, así que forma y peso originales no importan (HEIC solo abre en Safari/iOS).

**Correo de bienvenida a artistas** (Edge Function `welcome-artist`): cuando el sello aprueba un perfil nuevo o una vinculación en Gestión → Artistas, al dueño le llega la bienvenida con su link y el instructivo para completar el perfil. Solo lo dispara admin/super y el destinatario sale siempre de la base de datos. Se envía una vez por perfil (marca `artist_welcomed` en `app_metadata` de la cuenta); "Enviar bienvenida" lo reenvía a mano. Si el correo falla, la aprobación se mantiene y Gestión lo avisa. Usa el secret `RESEND_API_KEY`. Desplegar: Dashboard → Edge Functions → Deploy a new function → Via Editor, con el nombre `welcome-artist`, o `npx supabase functions deploy welcome-artist`.

**SoundCloud semanal** (migración `20261213120000_soundcloud_weekly_sync.sql`): `sync_soundcloud()` lee el RSS público del sello y agrega lo nuevo a `media_embeds` (podcast sessions → `podcast`; specials, premieres y lanzamientos → `specials`), lo más reciente arriba. Corre los viernes 18:00 de Bogotá con `pg_cron`. Solo agrega: cada pista se importa una vez (`soundcloud_synced`), así que lo que se edite, oculte, reordene o elimine en Gestión no vuelve. Correr ya: `select public.sync_soundcloud();` · historial: `select * from cron.job_run_details order by start_time desc;`

**Links y pistas del perfil de artista** (migración `20261214120000_artist_links_any.sql`): los links aceptan cualquier dirección web (también acortadas o dentro de un texto de "compartir"), un correo (se guarda como `mailto:`) o un número (botón de WhatsApp, `wa.me`); cada uno lleva el nombre que el artista quiera. Las pistas aceptan cualquier link de SoundCloud: los cortos (`on.soundcloud.com`) y los de celular no suenan en el reproductor, así que el formulario le pregunta a SoundCloud (oEmbed) a qué pista apuntan y guarda `api.soundcloud.com/tracks/{id}` con el título. La migración amplía `artists_guard` y repara lo que ya estaba guardado así.

**Merch: fecha de salida y agotado** (`20261215120000_merch_estrella.sql`): `products.release_on` (opcional, Gestión → Merch → «Fecha de salida»). Antes de ese día (hora de Bogotá) la tarjeta dice **SALE EL 21 DE DICIEMBRE** y el detalle no deja elegir talla ni comprar, aunque haya stock; ese día se abre sola. Sin fecha (o ya pasada), un producto con todas las tallas en 0 dice **AGOTADO**. En las tarjetas esos textos reemplazan el precio. Las camisetas Estrella Negra y Bola Disco (la blanca) salen el 21-dic-2026; sus fotos están en `public/merch/camiseta-estrella-negra/` y `public/merch/camiseta-estrella-blanca/` (se sirven desde el propio sitio) y tienen un precio provisional de 120.000. **Fase 6:** `create-payment` debe rechazar productos con `release_on` futuro (hoy solo lo bloquea el navegador; no hay pagos todavía).

**Bandcamp** (Gestión → Record Label → Bandcamp): se publica pegando el código de «Share / Embed»; de ahí salen el disco, el título y el artista, y el reproductor se rearma con el estilo del sitio. Avisa si el disco ya está en la lista (visible u oculto). No hay sincronización automática a propósito: Bandcamp bloquea y prohíbe la lectura automatizada en sus normas de uso, y su API para sellos solo cubre ventas y pedidos.

**Cómo aplicar** (elige una):
- Dashboard → SQL Editor → pegar cada archivo en orden.
- Management API (lo que se usó): `POST https://api.supabase.com/v1/projects/{ref}/database/query` con un access token.
- CLI: `supabase link --project-ref ztzgnorjnffpgytnwnvy && supabase db push`.

**Probar RLS desde afuera** (usa solo la anon key pública):

```bash
node scripts/test-rls.mjs
```

Verifica que un cliente anónimo no puede leer `lesson_content` (salvo la introducción), ni insertar `enrollments`, ni ver `payments`/`orders`/`certificates`, ni crear o reordenar artistas, y que sí puede leer los `media_embeds` activos.

## Fases

1. ✅ Scaffold + sistema de diseño + layout global + home + /musica
2. ✅ Supabase: migraciones + RLS + trigger de profiles + buckets
3. ✅ Autenticación (Google + email, verificación, reset, guards) — Google OAuth y SMTP de Resend activos
4. ✅ Academia pública (catálogo + landing de curso)
5. ✅ Panel del maestro (CRUD + drag & drop + crear módulo con lecciones de una vez)
6. ⬜ Pagos Bold + inscripciones — **pendiente de las llaves de Bold del usuario**
7. ✅ Experiencia de aprendizaje (player, progreso, certificado al 100%)
8. ✅ Certificados + emails Resend (Edge Function + PDF + /verificar/:code)
9. ✅ Merch (catálogo, detalle, carrito, checkout) — el pago se conecta en la fase 6
10. ✅ CI/CD GitHub Pages + pulido (responsive, accesibilidad, error boundary)

> **Nota sobre video:** YouTube no permite forzar la calidad de reproducción desde el embed (la elige el reproductor según la conexión del usuario). Vimeo y Bunny sí lo permiten. Los videos de las lecciones siempre van por link externo; esta plataforma no aloja video.

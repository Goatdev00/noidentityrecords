import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'

const OUTPUT_PX = 1000
const MAX_ZOOM = 4
const NUDGE = 0.03

type Photo = { img: HTMLImageElement; url: string; min: number; w: number; h: number }
type View = { x: number; y: number; zoom: number }

/** Keeps the square frame inside the photo. Units: 1 = the photo's short side. */
function clamp(v: View, p: Photo): View {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, v.zoom))
  const half = 0.5 / zoom
  return {
    zoom,
    x: Math.min(p.w - half, Math.max(half, v.x)),
    y: Math.min(p.h - half, Math.max(half, v.y)),
  }
}

/**
 * Any photo in, a square JPEG out: drag to frame, slide to zoom. Because it
 * is re-encoded at 1000 px here, the original's shape, size and weight don't
 * matter. Mount it when a file is picked; unmount on done/cancel.
 */
export default function PhotoCropper({
  file,
  round = false,
  onDone,
  onCancel,
}: {
  file: File
  /** circular preview, for avatars (the output is square either way) */
  round?: boolean
  onDone: (photo: File) => void
  onCancel: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const drag = useRef<{ id: number; x: number; y: number; from: View; size: number } | null>(null)
  const [photo, setPhoto] = useState<Photo | null>(null)
  const [view, setView] = useState<View>({ x: 0.5, y: 0.5, zoom: 1 })
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const d = dialog.current
    d?.showModal() // native modal: focus trap, Escape, focus restore
    return () => d?.close()
  }, [])

  useEffect(() => {
    let cancelled = false
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      if (cancelled) return
      const min = Math.min(img.naturalWidth, img.naturalHeight)
      if (!min) return setFailed(true)
      const p = { img, url, min, w: img.naturalWidth / min, h: img.naturalHeight / min }
      setPhoto(p)
      setView({ x: p.w / 2, y: p.h / 2, zoom: 1 })
    }
    img.onerror = () => {
      if (!cancelled) setFailed(true)
    }
    img.src = url
    return () => {
      cancelled = true
      URL.revokeObjectURL(url)
    }
  }, [file])

  const move = (next: View) => {
    if (photo) setView(clamp(next, photo))
  }

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!photo || drag.current) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      from: view,
      size: e.currentTarget.clientWidth,
    }
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const unit = d.size * d.from.zoom
    move({ ...d.from, x: d.from.x - (e.clientX - d.x) / unit, y: d.from.y - (e.clientY - d.y) / unit })
  }
  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id === e.pointerId) drag.current = null
  }
  const onKeyDown = (e: KeyboardEvent) => {
    const step: Record<string, [number, number]> = {
      ArrowLeft: [-NUDGE, 0],
      ArrowRight: [NUDGE, 0],
      ArrowUp: [0, -NUDGE],
      ArrowDown: [0, NUDGE],
    }
    const s = step[e.key]
    if (!s) return
    e.preventDefault()
    move({ ...view, x: view.x + s[0], y: view.y + s[1] })
  }

  const done = () => {
    if (!photo) return
    const side = photo.min / view.zoom
    const out = Math.min(OUTPUT_PX, Math.round(side)) // never upscale
    const canvas = document.createElement('canvas')
    canvas.width = out
    canvas.height = out
    const ctx = canvas.getContext('2d')
    if (!ctx) return setFailed(true)
    ctx.fillStyle = '#000' // transparent PNGs land on the site's black
    ctx.fillRect(0, 0, out, out)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(
      photo.img,
      view.x * photo.min - side / 2,
      view.y * photo.min - side / 2,
      side,
      side,
      0,
      0,
      out,
      out,
    )
    canvas.toBlob(
      (blob) => {
        if (blob) onDone(new File([blob], 'foto.jpg', { type: 'image/jpeg' }))
        else setFailed(true)
      },
      'image/jpeg',
      0.9,
    )
  }

  return (
    <dialog
      ref={dialog}
      aria-label="Encuadra tu foto"
      onCancel={(e) => {
        e.preventDefault() // the parent unmounts us
        onCancel()
      }}
      className="m-auto w-[min(92vw,24rem)] border border-white/10 bg-black p-6 text-center text-white backdrop:bg-black/80 backdrop:backdrop-blur-sm sm:p-8"
    >
      <div className="flex flex-col gap-6">
        <h2 className="noid-title text-sm text-white">ENCUADRA TU FOTO</h2>

        {failed ? (
          <p role="alert" className="text-xs leading-loose tracking-[0.1em] text-white/60">
            Este navegador no pudo abrir esa foto. Si es HEIC de iPhone, súbela desde el iPhone o
            guárdala como JPG.
          </p>
        ) : (
          <>
            <div
              role="group"
              tabIndex={0}
              aria-label="Foto: arrástrala o usa las flechas del teclado para moverla"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onKeyDown={onKeyDown}
              className={`relative aspect-square w-full cursor-grab touch-none select-none overflow-hidden border border-white/20 bg-white/[0.02] active:cursor-grabbing ${
                round ? 'rounded-full' : ''
              }`}
            >
              {photo && (
                <img
                  src={photo.url}
                  alt=""
                  draggable={false}
                  className="pointer-events-none absolute max-w-none"
                  style={{
                    width: `${photo.w * view.zoom * 100}%`,
                    height: `${photo.h * view.zoom * 100}%`,
                    left: `${50 - view.x * view.zoom * 100}%`,
                    top: `${50 - view.y * view.zoom * 100}%`,
                  }}
                />
              )}
            </div>
            <label className="flex items-center gap-4">
              <span className="text-[10px] uppercase tracking-[0.3em] text-white/50">Zoom</span>
              <input
                type="range"
                min={1}
                max={MAX_ZOOM}
                step={0.01}
                value={view.zoom}
                disabled={!photo}
                onChange={(e) => move({ ...view, zoom: Number(e.target.value) })}
                // inside ArtistForm: Enter here must not submit the profile
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.preventDefault()
                }}
                className="h-6 min-w-0 flex-1 accent-white"
              />
            </label>
          </>
        )}

        <div className="flex flex-col gap-2">
          {!failed && (
            <button type="button" onClick={done} disabled={!photo} className="noid-button disabled:opacity-40">
              Usar foto
            </button>
          )}
          <button
            type="button"
            onClick={onCancel}
            className="px-6 py-3 font-display text-[11px] uppercase tracking-[0.3em] text-white/40 transition-colors hover:text-white"
          >
            {failed ? 'Cerrar' : 'Cancelar'}
          </button>
        </div>
      </div>
    </dialog>
  )
}

import type { ReactNode } from 'react'

/** Shown wherever an artist signs up: the account email is what lets the
 *  label check later that a profile belongs to the real artist. */
export default function ArtistEmailNote({ children }: { children?: ReactNode }) {
  return (
    <div className="noid-card flex w-full flex-col gap-3 p-5 text-[11px] leading-relaxed tracking-[0.08em] text-white/60">
      <p>
        <span className="text-white">¿Eres artista?</span> Regístrate con el mismo correo de tu{' '}
        <span className="text-white">Spotify for Artists</span> o{' '}
        <span className="text-white">SoundCloud</span>. Así, si hace falta, podremos verificar que
        eres tú.
      </p>
      {children}
    </div>
  )
}

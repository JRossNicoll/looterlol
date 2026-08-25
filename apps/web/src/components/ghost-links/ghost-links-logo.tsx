import { cn } from '@/lib/utils'

type GhostLinksLogoProps = {
  className?: string
  size?: number
}

/** Shared geometry for both links: an open horseshoe, arch at one end. */
const LINK = 'M -6 -11 L -6 4 A 6 6 0 0 0 6 4 L 6 -11'
/** One leg of the accent link, redrawn on top so the two links weave together. */
const LINK_LEG = 'M 6 -11 L 6 4'
const ACCENT_AT = 'translate(24.45 16.38) rotate(215)'
const NEUTRAL_AT = 'translate(23.55 31.62) rotate(35)'

/**
 * The Looter chain mark: two interlocking links.
 *
 * Drawn inline as vector geometry so it stays transparent and sharp at every
 * size and needs no raster filters. The reference art pairs green with
 * near-black; the app is dark-only (`--background: #0b0d0c`), so the second
 * link is a light neutral instead — that keeps the two-tone contrast rather
 * than disappearing into the header.
 */
export function GhostLinksLogo({ className, size = 24 }: GhostLinksLogoProps) {
  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      role="presentation"
      aria-hidden="true"
      focusable="false"
      className={cn('shrink-0', className)}
    >
      <defs>
        <linearGradient id="looter-mark-accent" x1="0" y1="0" x2="0.75" y2="1">
          <stop offset="0%" stopColor="#b4ffbf" />
          <stop offset="100%" stopColor="#4ed065" />
        </linearGradient>
        <linearGradient id="looter-mark-neutral" x1="0" y1="0" x2="0.75" y2="1">
          <stop offset="0%" stopColor="#f4f7f4" />
          <stop offset="100%" stopColor="#8f9c93" />
        </linearGradient>
      </defs>
      <g
        transform="translate(24 24) rotate(-14) scale(1.1) translate(-24 -24)"
        fill="none"
        strokeWidth="7.5"
        strokeLinecap="round"
      >
        <path d={LINK} transform={ACCENT_AT} stroke="url(#looter-mark-accent)" />
        <path d={LINK} transform={NEUTRAL_AT} stroke="url(#looter-mark-neutral)" />
        <path d={LINK_LEG} transform={ACCENT_AT} stroke="url(#looter-mark-accent)" />
      </g>
    </svg>
  )
}

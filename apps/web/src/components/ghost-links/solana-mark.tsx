import { cn } from '@/lib/utils'

/**
 * The official Solana logomark — three angled bars with the brand gradient.
 *
 * Inlined rather than fetched: the CSP is `img-src 'self' data: blob:`, so a
 * remote token logo would be blocked, and vector geometry stays sharp at the
 * small sizes the token rows use.
 */
export function SolanaMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 397.7 311.7"
      role="presentation"
      aria-hidden="true"
      focusable="false"
      className={cn('shrink-0', className)}
    >
      <defs>
        {/* Each bar samples the same teal-to-violet ramp at a different offset,
            which is what gives the mark its diagonal sweep. */}
        <linearGradient
          id="solana-mark-a"
          x1="360.879"
          y1="-37.455"
          x2="141.213"
          y2="383.294"
          gradientTransform="matrix(1 0 0 -1 0 314)"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#00FFA3" />
          <stop offset="1" stopColor="#DC1FFF" />
        </linearGradient>
        <linearGradient
          id="solana-mark-b"
          x1="264.829"
          y1="-88.401"
          x2="45.163"
          y2="332.348"
          gradientTransform="matrix(1 0 0 -1 0 314)"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#00FFA3" />
          <stop offset="1" stopColor="#DC1FFF" />
        </linearGradient>
        <linearGradient
          id="solana-mark-c"
          x1="312.548"
          y1="-63.088"
          x2="92.882"
          y2="357.66"
          gradientTransform="matrix(1 0 0 -1 0 314)"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#00FFA3" />
          <stop offset="1" stopColor="#DC1FFF" />
        </linearGradient>
      </defs>
      <path
        fill="url(#solana-mark-a)"
        d="M64.6 237.9c2.4-2.4 5.7-3.8 9.2-3.8h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1l62.7-62.7z"
      />
      <path
        fill="url(#solana-mark-b)"
        d="M64.6 3.8C67.1 1.4 70.4 0 73.8 0h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1L64.6 3.8z"
      />
      <path
        fill="url(#solana-mark-c)"
        d="M333.1 120.1c-2.4-2.4-5.7-3.8-9.2-3.8H6.5c-5.8 0-8.7 7-4.6 11.1l62.7 62.7c2.4 2.4 5.7 3.8 9.2 3.8h317.4c5.8 0 8.7-7 4.6-11.1l-62.7-62.6z"
      />
    </svg>
  )
}

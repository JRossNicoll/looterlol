import { cn } from '@/lib/utils'

type GhostLinksLogoProps = {
  className?: string
  size?: number
}

/**
 * Minimal geometric Ghost Links mark: a broken-link glyph inside a
 * rounded square — two chain segments that never quite touch.
 */
export function GhostLinksLogo({ className, size = 24 }: GhostLinksLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={cn('shrink-0', className)}
    >
      <rect x="1" y="1" width="22" height="22" rx="5" className="fill-accent" />
      <path
        d="M9.5 14.5 8 16a2.75 2.75 0 0 1-3.9-3.9l2.4-2.4a2.75 2.75 0 0 1 3.9 0"
        stroke="var(--accent-foreground)"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="m14.5 9.5 1.5-1.5a2.75 2.75 0 0 1 3.9 3.9l-2.4 2.4a2.75 2.75 0 0 1-3.9 0"
        stroke="var(--accent-foreground)"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  )
}

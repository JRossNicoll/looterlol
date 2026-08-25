import Image from 'next/image'
import { cn } from '@/lib/utils'

type GhostLinksLogoProps = {
  className?: string
  size?: number
}

/**
 * The Looter chain mark.
 *
 * Sourced from brand/looter-logo.png, which ships as light composited over
 * pure black. It is pre-keyed to real transparency (see brand/README) so it
 * sits correctly on both the page background and raised surfaces; the bloom
 * is baked into the asset, so do not add a drop-shadow on top of it.
 */
export function GhostLinksLogo({ className, size = 24 }: GhostLinksLogoProps) {
  return (
    <Image
      src="/brand/looter-mark-256.png"
      alt=""
      width={256}
      height={256}
      aria-hidden="true"
      priority
      style={{ width: size, height: size }}
      className={cn('shrink-0 object-contain', className)}
    />
  )
}

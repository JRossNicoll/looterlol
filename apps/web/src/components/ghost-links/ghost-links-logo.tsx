import Image from 'next/image'
import { cn } from '@/lib/utils'

type GhostLinksLogoProps = {
  className?: string
  size?: number
}

/** The transparent Looter character mark. */
export function GhostLinksLogo({ className, size = 24 }: GhostLinksLogoProps) {
  return (
    <Image
      src="/brand/looter-mark.png"
      alt=""
      width={512}
      height={512}
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={cn(
        'shrink-0 object-contain brightness-[1.55] saturate-[1.2] drop-shadow-[0_0_6px_rgba(125,255,155,0.6)]',
        className,
      )}
    />
  )
}

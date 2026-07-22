'use client'

import { cn } from '@/lib/utils'
import type { ClaimLinkDisplayProps } from '@/lib/ghost-links/types'
import { Check, Copy, Eye, EyeOff } from 'lucide-react'

/**
 * Displays the generated claim link with hidden / revealed / copied states.
 * The private bearer portion is never generated here — the parent owns
 * masked and revealed values, and the copy action, entirely.
 */
export function ClaimLinkDisplay({
  maskedLink,
  revealedLink,
  isRevealed,
  isCopied,
  onReveal,
  onHide,
  onCopy,
  className,
}: ClaimLinkDisplayProps & { className?: string }) {
  const shown = isRevealed && revealedLink ? revealedLink : maskedLink

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-text-secondary">Claim link</span>
        <span className="flex items-center gap-2 text-[10px] text-text-muted">
          <span className="flex items-center gap-1">
            <span className="size-1.5 rounded-full bg-info" aria-hidden="true" />
            Public claim address
          </span>
          <span className="flex items-center gap-1">
            <span className="size-1.5 rounded-full bg-warning" aria-hidden="true" />
            Private bearer portion
          </span>
        </span>
      </div>

      <div className="flex items-stretch gap-1.5">
        <output
          aria-label="Claim link"
          className="flex min-w-0 flex-1 items-center overflow-x-auto rounded-md border border-border bg-surface-raised px-3 py-2.5 font-mono text-xs text-foreground"
        >
          <span className="whitespace-nowrap">{shown}</span>
        </output>

        <button
          type="button"
          onClick={isRevealed ? onHide : onReveal}
          className="flex shrink-0 items-center justify-center rounded-md border border-border bg-surface-raised px-3 text-text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
        >
          {isRevealed ? (
            <EyeOff className="size-4" aria-hidden="true" />
          ) : (
            <Eye className="size-4" aria-hidden="true" />
          )}
          <span className="sr-only">{isRevealed ? 'Hide claim link' : 'Reveal claim link'}</span>
        </button>

        <button
          type="button"
          onClick={onCopy}
          aria-live="polite"
          className={cn(
            'flex shrink-0 items-center justify-center gap-1.5 rounded-md border px-3 text-xs transition-colors',
            isCopied
              ? 'border-success/40 bg-success/10 text-success'
              : 'border-border bg-surface-raised text-text-secondary hover:bg-surface-hover hover:text-foreground',
          )}
        >
          {isCopied ? (
            <Check className="size-4" aria-hidden="true" />
          ) : (
            <Copy className="size-4" aria-hidden="true" />
          )}
          {isCopied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  )
}

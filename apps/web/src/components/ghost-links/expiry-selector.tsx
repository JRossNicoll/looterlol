'use client'

import { cn } from '@/lib/utils'
import { expiryOptionDate, expiryOptionLabel } from '@/lib/ghost-links/formatting'
import type { ExpiryOption } from '@/lib/ghost-links/types'

const options: ExpiryOption[] = ['1h', '24h', '7d', '30d']

type ExpirySelectorProps = {
  value: ExpiryOption
  onChangeExpiry: (expiry: ExpiryOption) => void
  className?: string
}

export function ExpirySelector({ value, onChangeExpiry, className }: ExpirySelectorProps) {
  const expiresAt = expiryOptionDate(value)
  const label = expiresAt.toLocaleString(undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })

  return (
    <fieldset className={cn('flex flex-col gap-1.5', className)}>
      <legend className="mb-1.5 text-xs font-medium text-text-secondary">Expiry</legend>
      <div role="radiogroup" aria-label="Link expiry" className="grid grid-cols-4 gap-1.5">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={value === option}
            onClick={() => onChangeExpiry(option)}
            className={cn(
              'h-9 rounded-md border text-xs transition-colors',
              value === option
                ? 'border-accent/60 bg-accent-muted font-medium text-accent'
                : 'border-border bg-surface-raised text-text-secondary hover:border-border-strong hover:text-foreground',
            )}
          >
            {expiryOptionLabel(option)}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-text-muted">Expires {label}</p>
    </fieldset>
  )
}

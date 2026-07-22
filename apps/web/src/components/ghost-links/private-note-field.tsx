'use client'

import { cn } from '@/lib/utils'
import { useId } from 'react'

type PrivateNoteFieldProps = {
  value: string
  onChange: (value: string) => void
  maxLength?: number
  className?: string
}

/**
 * Optional private note for the recipient. This component never submits or
 * persists the note by itself — it only reports edits to the parent.
 */
export function PrivateNoteField({ value, onChange, maxLength = 200, className }: PrivateNoteFieldProps) {
  const inputId = useId()
  const helpId = useId()

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={inputId} className="text-xs font-medium text-text-secondary">
        Private note for the recipient{' '}
        <span className="font-normal text-text-muted">(optional)</span>
      </label>
      <textarea
        id={inputId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={maxLength}
        rows={2}
        aria-describedby={helpId}
        placeholder="A short message only the recipient will see"
        className="w-full resize-none rounded-md border border-border bg-surface-raised px-3 py-2.5 text-sm text-foreground outline-none transition-colors placeholder:text-text-muted focus:border-accent/60"
      />
      <p id={helpId} className="text-[11px] text-text-muted">
        Stored only inside your local claim-link data.
      </p>
    </div>
  )
}

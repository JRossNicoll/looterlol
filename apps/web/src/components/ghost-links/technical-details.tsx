'use client'

import { cn } from '@/lib/utils'
import { ChevronDown } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'

type TechnicalDetailsProps = {
  summary?: string
  children: ReactNode
  className?: string
  defaultOpen?: boolean
}

/**
 * Expandable technical details section — keyboard accessible with
 * subtle reveal motion.
 */
export function TechnicalDetails({
  summary = 'Technical details',
  children,
  className,
  defaultOpen = false,
}: TechnicalDetailsProps) {
  const [open, setOpen] = useState(defaultOpen)
  const panelId = useId()

  return (
    <div className={cn('rounded-md border border-border', className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-xs font-medium text-text-secondary transition-colors hover:text-foreground"
      >
        {summary}
        <ChevronDown
          className={cn('size-4 shrink-0 transition-transform', open && 'rotate-180')}
          aria-hidden="true"
        />
      </button>
      {open ? (
        <div id={panelId} className="border-t border-border px-3 py-3">
          {children}
        </div>
      ) : null}
    </div>
  )
}

type TechnicalRowProps = {
  label: string
  value: ReactNode
  mono?: boolean
}

export function TechnicalRow({ label, value, mono = true }: TechnicalRowProps) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1">
      <span className="shrink-0 text-xs text-text-muted">{label}</span>
      <span
        className={cn('min-w-0 truncate text-right text-xs text-text-secondary', mono && 'font-mono')}
      >
        {value}
      </span>
    </div>
  )
}

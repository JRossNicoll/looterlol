'use client'

import { cn } from '@/lib/utils'
import { useId } from 'react'

type AmountInputProps = {
  /** Raw user input as a string — no floating-point arithmetic is done here. */
  value: string
  onChange: (value: string) => void
  symbol: string
  balanceFormatted?: string
  /** Called when the Max button is pressed — the real app computes the max. */
  onMax?: () => void
  error?: string
  className?: string
}

export function AmountInput({
  value,
  onChange,
  symbol,
  balanceFormatted,
  onMax,
  error,
  className,
}: AmountInputProps) {
  const inputId = useId()
  const errorId = useId()

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <div className="flex items-baseline justify-between">
        <label htmlFor={inputId} className="text-xs font-medium text-text-secondary">
          Amount
        </label>
        {balanceFormatted ? (
          <span className="text-[11px] text-text-muted">
            Balance <span className="font-mono text-text-secondary">{balanceFormatted}</span>
          </span>
        ) : null}
      </div>

      <div
        className={cn(
          'flex h-11 items-center gap-2 rounded-md border bg-surface-raised px-3 transition-colors focus-within:border-accent/60',
          error ? 'border-danger/60' : 'border-border',
        )}
      >
        <input
          id={inputId}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={value}
          onChange={(e) => {
            // Allow only a plausible decimal string; validation happens upstream.
            const next = e.target.value
            if (/^\d*\.?\d*$/.test(next)) onChange(next)
          }}
          placeholder="0.0"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          className="h-full w-full min-w-0 bg-transparent font-mono text-xl font-semibold text-foreground outline-none placeholder:text-text-muted"
        />
        <span className="shrink-0 font-mono text-sm text-text-secondary">{symbol}</span>
        {onMax ? (
          <button
            type="button"
            onClick={onMax}
            className="inline-flex h-7 shrink-0 items-center rounded border border-border px-2 text-[11px] font-medium text-text-secondary transition-colors hover:border-border-strong hover:bg-surface-hover hover:text-foreground"
          >
            Max
          </button>
        ) : null}
      </div>

      {error ? (
        <p id={errorId} role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}

import { cn } from '@/lib/utils'
import type { TransactionStage } from '@/lib/ghost-links/types'
import { Check, CircleAlert, Loader2 } from 'lucide-react'

const stageLabels: Record<TransactionStage, string> = {
  idle: 'Ready',
  preparing: 'Preparing transaction',
  'awaiting-signature': 'Awaiting wallet signature',
  submitted: 'Transaction submitted',
  confirming: 'Confirming on-chain',
  confirmed: 'Confirmed',
  failed: 'Transaction failed',
}

const stageOrder: TransactionStage[] = [
  'preparing',
  'awaiting-signature',
  'submitted',
  'confirming',
  'confirmed',
]

type TransactionProgressProps = {
  stage: TransactionStage
  /** Optional error detail shown when stage is "failed". */
  errorMessage?: string
  className?: string
}

/**
 * Compact transaction progression indicator. Announces stage changes to
 * screen readers via aria-live.
 */
export function TransactionProgress({ stage, errorMessage, className }: TransactionProgressProps) {
  if (stage === 'idle') return null

  const currentIndex = stageOrder.indexOf(stage)
  const isFailed = stage === 'failed'

  return (
    <div
      className={cn('rounded-md border border-border bg-surface-raised p-3', className)}
      aria-live="polite"
      role="status"
    >
      <div className="flex items-center gap-2.5">
        {isFailed ? (
          <CircleAlert className="size-4 shrink-0 text-danger" aria-hidden="true" />
        ) : stage === 'confirmed' ? (
          <Check className="size-4 shrink-0 text-success" aria-hidden="true" />
        ) : (
          <Loader2 className="size-4 shrink-0 animate-spin text-accent" aria-hidden="true" />
        )}
        <p
          className={cn(
            'text-sm font-medium',
            isFailed ? 'text-danger' : stage === 'confirmed' ? 'text-success' : 'text-foreground',
          )}
        >
          {stageLabels[stage]}
        </p>
      </div>

      {!isFailed ? (
        <div className="mt-3 flex items-center gap-1" aria-hidden="true">
          {stageOrder.map((s, i) => (
            <span
              key={s}
              className={cn(
                'h-1 flex-1 rounded-full transition-colors',
                i <= currentIndex ? 'bg-accent' : 'bg-border',
              )}
            />
          ))}
        </div>
      ) : null}

      {isFailed && errorMessage ? (
        <p className="mt-2 text-xs leading-relaxed text-text-secondary">{errorMessage}</p>
      ) : null}
    </div>
  )
}

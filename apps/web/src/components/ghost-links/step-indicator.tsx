import { cn } from '@/lib/utils'
import { Check } from 'lucide-react'

type StepIndicatorProps = {
  steps: string[]
  /** Zero-based index of the current step. */
  current: number
  className?: string
}

/** Compact horizontal step indicator: 1. Configure · 2. Review · 3. Share */
export function StepIndicator({ steps, current, className }: StepIndicatorProps) {
  return (
    <ol className={cn('flex items-center gap-1', className)} aria-label="Progress">
      {steps.map((step, i) => {
        const isDone = i < current
        const isCurrent = i === current
        return (
          <li key={step} className="flex items-center gap-1">
            {i > 0 ? <span className="mx-1 h-px w-4 bg-border" aria-hidden="true" /> : null}
            <span
              aria-current={isCurrent ? 'step' : undefined}
              className={cn(
                'flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px]',
                isCurrent
                  ? 'bg-accent-muted font-medium text-accent'
                  : isDone
                    ? 'text-text-secondary'
                    : 'text-text-muted',
              )}
            >
              {isDone ? (
                <Check className="size-3" aria-hidden="true" />
              ) : (
                <span className="font-mono">{i + 1}.</span>
              )}
              {step}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

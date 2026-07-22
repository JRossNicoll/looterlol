import { cn } from '@/lib/utils'
import { AlertTriangle, CircleAlert, Info, ShieldAlert } from 'lucide-react'
import type { ReactNode } from 'react'

type AlertTone = 'info' | 'warning' | 'danger' | 'security'

const toneConfig: Record<AlertTone, { className: string; icon: typeof Info }> = {
  info: { className: 'border-info/30 bg-info/5 text-info', icon: Info },
  warning: { className: 'border-warning/30 bg-warning/5 text-warning', icon: AlertTriangle },
  danger: { className: 'border-danger/30 bg-danger/5 text-danger', icon: CircleAlert },
  security: { className: 'border-warning/30 bg-warning/5 text-warning', icon: ShieldAlert },
}

type InlineAlertProps = {
  tone?: AlertTone
  title?: string
  children: ReactNode
  className?: string
}

export function InlineAlert({ tone = 'info', title, children, className }: InlineAlertProps) {
  const config = toneConfig[tone]
  const Icon = config.icon
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn('flex gap-3 rounded-md border p-3 text-sm', config.className, className)}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="flex flex-col gap-1">
        {title ? <p className="font-medium leading-snug">{title}</p> : null}
        <div className="leading-relaxed text-text-secondary">{children}</div>
      </div>
    </div>
  )
}

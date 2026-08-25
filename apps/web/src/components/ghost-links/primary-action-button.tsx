'use client'

import { cn } from '@/lib/utils'
import { AlertTriangle, Check, Loader2, Wallet, WifiOff } from 'lucide-react'
import type { ReactNode } from 'react'

/**
 * All visual states of the flagship transaction action. The integrating
 * application maps real wallet + transaction state onto these variants.
 */
export type PrimaryActionState =
  | 'connect-wallet'
  | 'enter-amount'
  | 'insufficient-balance'
  | 'review-transfer'
  | 'preparing'
  | 'awaiting-signature'
  | 'submitted'
  | 'confirming'
  | 'confirmed'
  | 'failed'
  | 'signature-rejected'
  | 'rpc-unavailable'
  | 'blockhash-expired'

type StateConfig = {
  label: string
  icon?: ReactNode
  disabled: boolean
  tone: 'primary' | 'muted' | 'warning' | 'danger' | 'success'
}

const spinner = <Loader2 className="size-4 animate-spin" aria-hidden="true" />

const config: Record<PrimaryActionState, StateConfig> = {
  'connect-wallet': {
    label: 'Connect wallet',
    icon: <Wallet className="size-4" aria-hidden="true" />,
    disabled: false,
    tone: 'primary',
  },
  'enter-amount': { label: 'Enter an amount', disabled: true, tone: 'muted' },
  'insufficient-balance': { label: 'Insufficient balance', disabled: true, tone: 'muted' },
  'review-transfer': { label: 'Review transfer', disabled: false, tone: 'primary' },
  preparing: { label: 'Preparing…', icon: spinner, disabled: true, tone: 'primary' },
  'awaiting-signature': {
    label: 'Awaiting signature…',
    icon: spinner,
    disabled: true,
    tone: 'primary',
  },
  submitted: { label: 'Submitted', icon: spinner, disabled: true, tone: 'primary' },
  confirming: { label: 'Confirming…', icon: spinner, disabled: true, tone: 'primary' },
  confirmed: {
    label: 'Confirmed',
    icon: <Check className="size-4" aria-hidden="true" />,
    disabled: true,
    tone: 'success',
  },
  failed: {
    label: 'Transaction failed — try again',
    icon: <AlertTriangle className="size-4" aria-hidden="true" />,
    disabled: false,
    tone: 'danger',
  },
  'signature-rejected': {
    label: 'Signature rejected — try again',
    icon: <AlertTriangle className="size-4" aria-hidden="true" />,
    disabled: false,
    tone: 'warning',
  },
  'rpc-unavailable': {
    label: 'Network unavailable — retry',
    icon: <WifiOff className="size-4" aria-hidden="true" />,
    disabled: false,
    tone: 'warning',
  },
  'blockhash-expired': {
    label: 'Transaction expired — retry',
    icon: <AlertTriangle className="size-4" aria-hidden="true" />,
    disabled: false,
    tone: 'warning',
  },
}

const toneClasses: Record<StateConfig['tone'], string> = {
  primary: 'bg-accent text-accent-foreground hover:bg-accent-strong disabled:hover:bg-accent',
  muted: 'bg-surface-raised text-text-muted border border-border',
  warning: 'border border-warning/40 bg-warning/10 text-warning hover:bg-warning/15',
  danger: 'border border-danger/40 bg-danger/10 text-danger hover:bg-danger/15',
  success: 'border border-success/40 bg-success/10 text-success',
}

type PrimaryActionButtonProps = {
  state: PrimaryActionState
  onClick?: () => void
  className?: string
}

export function PrimaryActionButton({ state, onClick, className }: PrimaryActionButtonProps) {
  const c = config[state]
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={c.disabled}
      aria-live="polite"
      className={cn(
        'inline-flex h-11 w-full items-center justify-center gap-2 rounded-md text-sm font-medium transition-colors',
        'active:translate-y-px disabled:active:translate-y-0',
        'disabled:cursor-not-allowed disabled:opacity-70',
        toneClasses[c.tone],
        className,
      )}
    >
      {c.icon}
      {c.label}
    </button>
  )
}

import { cn } from '@/lib/utils'
import type { ButtonHTMLAttributes } from 'react'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline'
type Size = 'sm' | 'md' | 'lg'

export type GLButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  size?: Size
}

const variantClasses: Record<Variant, string> = {
  primary:
    'bg-accent text-accent-foreground hover:bg-accent-strong disabled:hover:bg-accent font-medium',
  secondary:
    'bg-surface-raised text-foreground border border-border hover:bg-surface-hover hover:border-border-strong',
  outline:
    'bg-transparent text-foreground border border-border hover:bg-surface-hover hover:border-border-strong',
  ghost: 'bg-transparent text-text-secondary hover:bg-surface-hover hover:text-foreground',
  danger:
    'bg-transparent text-danger border border-danger/40 hover:bg-danger/10 hover:border-danger/70',
}

const sizeClasses: Record<Size, string> = {
  sm: 'h-8 px-3 text-xs',
  md: 'h-10 px-4 text-sm',
  lg: 'h-12 px-5 text-sm',
}

export function GLButton({
  variant = 'secondary',
  size = 'md',
  className,
  type = 'button',
  ...props
}: GLButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-md transition-colors',
        'disabled:cursor-not-allowed disabled:opacity-50',
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
      {...props}
    />
  )
}

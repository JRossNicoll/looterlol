'use client'

import { cn } from '@/lib/utils'
import { Check, Copy } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'

type CopyButtonProps = {
  /** Value copied to the clipboard. For claim links, pass through onCopy instead. */
  value?: string
  /** Optional external handler — used when the parent owns the copy action. */
  onCopy?: () => void
  label?: string
  className?: string
}

export function CopyButton({ value, onCopy, label = 'Copy', className }: CopyButtonProps) {
  const [copied, setCopied] = useState(false)
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current)
    }
  }, [])

  const handleClick = useCallback(() => {
    if (onCopy) {
      onCopy()
    } else if (value) {
      void navigator.clipboard.writeText(value)
    }
    setCopied(true)
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
    timeoutRef.current = setTimeout(() => setCopied(false), 1800)
  }, [onCopy, value])

  return (
    <button
      type="button"
      onClick={handleClick}
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-surface-raised px-2.5 text-xs text-text-secondary transition-colors hover:bg-surface-hover hover:text-foreground',
        copied && 'border-success/40 text-success',
        className,
      )}
      aria-live="polite"
    >
      {copied ? (
        <Check className="size-3.5" aria-hidden="true" />
      ) : (
        <Copy className="size-3.5" aria-hidden="true" />
      )}
      {copied ? 'Copied' : label}
    </button>
  )
}

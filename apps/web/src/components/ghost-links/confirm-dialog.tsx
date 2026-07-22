'use client'

import { cn } from '@/lib/utils'
import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'

type ConfirmDialogProps = {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children?: ReactNode
  footer?: ReactNode
  className?: string
}

/**
 * Accessible modal dialog built on the native <dialog> element:
 * focus trapping, Escape-to-close, and backdrop dismissal come for free.
 */
export function ConfirmDialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  className,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        // Close when clicking the backdrop (the dialog element itself).
        if (e.target === dialogRef.current) onClose()
      }}
      aria-labelledby="gl-dialog-title"
      className={cn(
        'm-auto w-[calc(100vw-2rem)] max-w-md rounded-lg border border-border bg-surface-raised p-0 text-foreground shadow-2xl',
        'backdrop:bg-black/60 backdrop:backdrop-blur-sm',
        'open:animate-in open:fade-in-0 open:zoom-in-95 open:duration-150',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-4 border-b border-border px-4 py-3">
        <div className="flex flex-col gap-0.5">
          <h2 id="gl-dialog-title" className="text-sm font-semibold">
            {title}
          </h2>
          {description ? <p className="text-xs text-text-muted">{description}</p> : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1 text-text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
        >
          <X className="size-4" aria-hidden="true" />
          <span className="sr-only">Close dialog</span>
        </button>
      </div>

      {children ? <div className="px-4 py-4">{children}</div> : null}

      {footer ? (
        <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
          {footer}
        </div>
      ) : null}
    </dialog>
  )
}

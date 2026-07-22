'use client'

import { cn } from '@/lib/utils'
import { QRCodeSVG } from 'qrcode.react'

type QRCodePanelProps = {
  /**
   * Value encoded into the QR code. The integrating application decides
   * what is safe to encode — this component never constructs links.
   */
  value: string
  label?: string
  className?: string
}

export function QRCodePanel({ value, label = 'Scan to open the claim link', className }: QRCodePanelProps) {
  return (
    <figure className={cn('flex flex-col items-center gap-3', className)}>
      <div className="rounded-lg border border-border bg-white p-3">
        <QRCodeSVG value={value} size={160} level="M" marginSize={0} aria-hidden="true" />
      </div>
      <figcaption className="text-center text-[11px] text-text-muted">{label}</figcaption>
    </figure>
  )
}

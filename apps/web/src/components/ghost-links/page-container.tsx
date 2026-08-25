import { cn } from '@/lib/utils'
import type { ReactNode } from 'react'

type PageContainerProps = {
  children: ReactNode
  className?: string
  /** Narrow is used for focused transaction pages like claim. */
  width?: 'default' | 'narrow' | 'wide'
}

/**
 * Inner measure only — never a second centring axis. Every page sits on the
 * same `max-w-rail` as the header and footer; `narrow` caps the content column
 * inside that rail and anchors it left, so a focused page's title and card
 * land on exactly the same line as the wordmark above and the legal strip
 * below. Adding `mx-auto` here would reintroduce the drift this removes.
 */
const measures = {
  narrow: 'max-w-2xl',
  default: 'max-w-none',
  wide: 'max-w-none',
}

export function PageContainer({ children, className, width = 'default' }: PageContainerProps) {
  return (
    <main className="mx-auto flex w-full max-w-rail flex-col gap-6 px-4 py-6 sm:px-6 md:py-10">
      <div className={cn('flex w-full flex-col gap-6', measures[width], className)}>{children}</div>
    </main>
  )
}

type PageHeaderProps = {
  title: string
  description?: string
  className?: string
}

export function PageHeader({ title, description, className }: PageHeaderProps) {
  return (
    <header className={cn('flex flex-col gap-2', className)}>
      <h1 className="text-2xl font-semibold tracking-tight text-balance md:text-3xl">{title}</h1>
      {description ? (
        <p className="max-w-prose text-sm leading-relaxed text-text-secondary">{description}</p>
      ) : null}
    </header>
  )
}

import { cn } from '@/lib/utils'
import type { ReactNode } from 'react'

type PageContainerProps = {
  children: ReactNode
  className?: string
  /** Narrow is used for focused transaction pages like claim. */
  width?: 'default' | 'narrow' | 'wide'
}

const widths = {
  narrow: 'max-w-xl',
  default: 'max-w-5xl',
  wide: 'max-w-6xl',
}

export function PageContainer({ children, className, width = 'default' }: PageContainerProps) {
  return (
    <main className={cn('mx-auto w-full px-4 py-8 sm:px-6 md:py-12', widths[width], className)}>
      {children}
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
    <header className={cn('mb-8 flex flex-col gap-2', className)}>
      <h1 className="text-2xl font-semibold tracking-tight text-balance md:text-3xl">{title}</h1>
      {description ? (
        <p className="max-w-prose text-sm leading-relaxed text-text-secondary">{description}</p>
      ) : null}
    </header>
  )
}

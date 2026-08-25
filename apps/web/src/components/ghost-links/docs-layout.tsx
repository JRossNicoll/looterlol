import { cn } from '@/lib/utils'
import type { ReactNode } from 'react'

export type DocsSection = {
  id: string
  label: string
}

type DocsLayoutProps = {
  title: string
  description?: string
  sections: DocsSection[]
  children: ReactNode
}

/**
 * Compact documentation layout: sticky in-page sidebar navigation on
 * desktop, horizontal scroll list on mobile, readable content width.
 */
export function DocsLayout({ title, description, sections, children }: DocsLayoutProps) {
  return (
    <main className="mx-auto w-full max-w-rail px-4 py-8 sm:px-6 md:py-12">
      <header className="mb-8 flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight text-balance md:text-3xl">{title}</h1>
        {description ? (
          <p className="max-w-prose text-sm leading-relaxed text-text-secondary">{description}</p>
        ) : null}
      </header>

      <div className="flex flex-col gap-8 lg:flex-row lg:gap-12">
        <nav
          aria-label="On this page"
          className="lg:w-52 lg:shrink-0"
        >
          <div className="lg:sticky lg:top-20">
            <p className="mb-2 hidden text-[10px] font-medium uppercase tracking-wider text-text-muted lg:block">
              On this page
            </p>
            <ul className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:gap-0.5 lg:pb-0">
              {sections.map((section) => (
                <li key={section.id} className="shrink-0">
                  <a
                    href={`#${section.id}`}
                    className="flex h-8 items-center whitespace-nowrap rounded-md px-2.5 text-xs text-text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
                  >
                    {section.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </nav>

        <div className="min-w-0 max-w-2xl flex-1">
          <div className="flex flex-col gap-10">{children}</div>
        </div>
      </div>
    </main>
  )
}

type DocsSectionBlockProps = {
  id: string
  title: string
  children: ReactNode
  className?: string
}

export function DocsSectionBlock({ id, title, children, className }: DocsSectionBlockProps) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className={cn('scroll-mt-20', className)}>
      <h2 id={`${id}-heading`} className="mb-3 text-base font-semibold tracking-tight">
        {title}
      </h2>
      <div className="flex flex-col gap-3 text-sm leading-relaxed text-text-secondary [&_strong]:font-medium [&_strong]:text-foreground">
        {children}
      </div>
    </section>
  )
}

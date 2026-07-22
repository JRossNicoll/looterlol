import { cn } from '@/lib/utils'
import { CopyButton } from './copy-button'

type CodeBlockProps = {
  code: string
  language?: string
  className?: string
}

export function CodeBlock({ code, language, className }: CodeBlockProps) {
  return (
    <div className={cn('overflow-hidden rounded-md border border-border bg-surface', className)}>
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-1.5">
        <span className="font-mono text-[11px] uppercase tracking-wider text-text-muted">
          {language ?? 'code'}
        </span>
        <CopyButton value={code} label="Copy" />
      </div>
      <pre className="overflow-x-auto p-3">
        <code className="font-mono text-xs leading-relaxed text-text-secondary">{code}</code>
      </pre>
    </div>
  )
}

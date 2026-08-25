'use client'

import { cn } from '@/lib/utils'
import type { TokenOption } from '@/lib/ghost-links/types'
import { Check, ChevronDown, Search } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { NATIVE_SOL_SENTINEL } from '@ghost-links/shared'
import { SolanaMark } from './solana-mark'

type TokenSelectorProps = {
  tokens: TokenOption[]
  selectedMint: string | null
  onSelectToken: (mint: string) => void
  className?: string
}

function TokenIcon({ token }: { token: TokenOption }) {
  if (token.mint === NATIVE_SOL_SENTINEL) {
    return (
      <span
        aria-hidden="true"
        className="flex size-6 items-center justify-center rounded-full border border-border bg-[#0b0d0c]"
      >
        <SolanaMark className="w-[13px]" />
      </span>
    )
  }
  if (token.iconUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={token.iconUrl || "/placeholder.svg"}
        alt=""
        width={24}
        height={24}
        className="size-6 rounded-full"
      />
    )
  }
  return (
    <span
      aria-hidden="true"
      className="flex size-6 items-center justify-center rounded-full border border-border bg-surface-raised font-mono text-[10px] text-text-secondary"
    >
      {token.symbol.slice(0, 2)}
    </span>
  )
}

/**
 * Compact token dropdown with search. Selection is reported through
 * onSelectToken — no balance fetching or RPC access happens here.
 */
export function TokenSelector({ tokens, selectedMint, onSelectToken, className }: TokenSelectorProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)
  const listboxId = useId()

  const selected = tokens.find((t) => t.mint === selectedMint) ?? null

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return tokens
    return tokens.filter(
      (t) =>
        t.symbol.toLowerCase().includes(q) ||
        t.name.toLowerCase().includes(q) ||
        t.mint.toLowerCase().includes(q),
    )
  }, [tokens, query])

  useEffect(() => {
    if (!open) return
    function onPointerDown(e: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div ref={rootRef} className={cn('relative', className)}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => setOpen((v) => !v)}
        className="flex h-12 w-full items-center justify-between gap-3 rounded-md border border-border bg-surface-raised px-3 text-left transition-colors hover:border-border-strong"
      >
        {selected ? (
          <span className="flex min-w-0 items-center gap-2.5">
            <TokenIcon token={selected} />
            <span className="flex min-w-0 flex-col">
              <span className="text-sm font-medium leading-tight">{selected.symbol}</span>
              <span className="truncate text-[11px] text-text-muted">{selected.name}</span>
            </span>
          </span>
        ) : (
          <span className="text-sm text-text-muted">Select asset</span>
        )}
        <span className="flex items-center gap-2">
          {selected?.balanceFormatted ? (
            <span className="font-mono text-xs text-text-secondary">
              {selected.balanceFormatted}
            </span>
          ) : null}
          <ChevronDown
            className={cn('size-4 text-text-muted transition-transform', open && 'rotate-180')}
            aria-hidden="true"
          />
        </span>
      </button>

      {open ? (
        <div className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-md border border-border bg-surface-raised shadow-2xl">
          <div className="flex items-center gap-2 border-b border-border px-3 py-2">
            <Search className="size-3.5 shrink-0 text-text-muted" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search token or mint"
              aria-label="Search tokens"
              className="w-full bg-transparent text-xs text-foreground outline-none placeholder:text-text-muted"
            />
          </div>
          <ul id={listboxId} role="listbox" aria-label="Tokens" className="max-h-64 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <li className="px-3 py-4 text-center text-xs text-text-muted">No matching tokens</li>
            ) : (
              filtered.map((token) => {
                const isSelected = token.mint === selectedMint
                return (
                  <li key={token.mint} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      disabled={!token.enabled}
                      onClick={() => {
                        onSelectToken(token.mint)
                        setOpen(false)
                        setQuery('')
                      }}
                      className={cn(
                        'flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors',
                        token.enabled
                          ? 'hover:bg-surface-hover'
                          : 'cursor-not-allowed opacity-50',
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <TokenIcon token={token} />
                        <span className="flex min-w-0 flex-col">
                          <span className="text-sm leading-tight">{token.symbol}</span>
                          <span className="truncate text-[11px] text-text-muted">
                            {token.enabled ? token.name : `${token.name} — not supported`}
                          </span>
                        </span>
                      </span>
                      <span className="flex items-center gap-2">
                        {token.balanceFormatted ? (
                          <span className="font-mono text-xs text-text-secondary">
                            {token.balanceFormatted}
                          </span>
                        ) : null}
                        {isSelected ? (
                          <Check className="size-4 text-accent" aria-hidden="true" />
                        ) : null}
                      </span>
                    </button>
                  </li>
                )
              })
            )}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

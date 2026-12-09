'use client'

import { cn } from '@/lib/utils'
import { Menu, X } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { GhostLinksLogo } from './ghost-links-logo'
import { NetworkBadge } from './network-badge'
import { RealWalletControl } from './real-wallet-control'
import { displayNetwork } from '@/lib/ghost-links/app-config'
import { BRANDING } from '@ghost-links/shared'
import { NATIVE_MODE } from '@/lib/native-payment'

const navItems = NATIVE_MODE ? [{ href: '/native', label: 'Payments' }] : [
  { href: '/create', label: 'Create Link' },
  { href: '/inbox', label: 'Inbox' },
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/docs', label: 'Docs' },
  { href: '/security', label: 'Security' },
]

/**
 * Shared application header. Sits on the shared `max-w-rail` datum so the
 * wordmark lines up with page content and the footer.
 */
export function AppHeader() {
  const pathname = usePathname()
  const [menuOpen, setMenuOpen] = useState(false)
  const network = NATIVE_MODE ? 'mainnet' : displayNetwork()

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-rail items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="flex items-center gap-2 rounded-md py-2"
            onClick={() => setMenuOpen(false)}
          >
            <GhostLinksLogo size={28} />
            <span className="text-sm font-semibold tracking-tight">{BRANDING.productName}</span>
          </Link>

          <nav aria-label="Main navigation" className="hidden items-center gap-1 md:flex">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={pathname === item.href ? 'page' : undefined}
                className={cn(
                  'inline-flex h-8 items-center rounded-md px-2.5 text-xs transition-colors',
                  pathname?.startsWith(item.href)
                    ? 'bg-surface-raised text-foreground'
                    : 'text-text-secondary hover:bg-surface-hover hover:text-foreground',
                )}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <NetworkBadge network={network} className="hidden sm:inline-flex" />
          <RealWalletControl />
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-controls="gl-mobile-nav"
            className="rounded-md border border-border p-1.5 text-text-secondary transition-colors hover:bg-surface-hover hover:text-foreground md:hidden"
          >
            {menuOpen ? (
              <X className="size-4" aria-hidden="true" />
            ) : (
              <Menu className="size-4" aria-hidden="true" />
            )}
            <span className="sr-only">{menuOpen ? 'Close menu' : 'Open menu'}</span>
          </button>
        </div>
      </div>

      {menuOpen ? (
        <nav
          id="gl-mobile-nav"
          aria-label="Mobile navigation"
          className="border-t border-border bg-background md:hidden"
        >
          <div className="flex flex-col gap-1 px-4 py-3 sm:px-6">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                aria-current={pathname === item.href ? 'page' : undefined}
                className={cn(
                  '-mx-3 rounded-md px-3 py-2 text-sm transition-colors',
                  pathname?.startsWith(item.href)
                    ? 'bg-surface-raised text-foreground'
                    : 'text-text-secondary hover:bg-surface-hover hover:text-foreground',
                )}
              >
                {item.label}
              </Link>
            ))}
            <div className="mt-2 border-t border-border pt-3 sm:hidden">
              <NetworkBadge network={network} />
            </div>
          </div>
        </nav>
      ) : null}
    </header>
  )
}

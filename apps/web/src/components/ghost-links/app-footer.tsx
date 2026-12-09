import Link from 'next/link'
import { truncateAddress } from '@/lib/ghost-links/formatting'
import { displayNetwork, programAddress as realProgramAddress } from '@/lib/ghost-links/app-config'
import { GhostLinksLogo } from './ghost-links-logo'
import { BRANDING } from '@ghost-links/shared'
import { NATIVE_MODE } from '@/lib/native-payment'

/**
 * Compact application footer. Network and program address come from the real
 * app configuration (NEXT_PUBLIC_ env), never fabricated.
 */
export function AppFooter() {
  if (NATIVE_MODE) return (
    <footer className="border-t border-border bg-surface">
      <div className="mx-auto flex max-w-rail flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-text-secondary sm:px-6">
        <span className="flex items-center gap-2"><GhostLinksLogo size={24} /> Looter · Solana mainnet</span>
        <span>Direct wallet payments · No escrow · Public on-chain transactions</span>
        <a href="mailto:abuse@looter.lol">Report abuse</a>
      </div>
    </footer>
  )
  const network = displayNetwork()
  const programAddress = realProgramAddress()
  return (
    <footer className="border-t border-border bg-surface">
      <div className="mx-auto flex max-w-rail flex-col gap-6 px-4 py-7 sm:px-6 md:flex-row md:items-start md:justify-between">
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <GhostLinksLogo size={24} />
            <span className="text-sm font-semibold">{BRANDING.productName}</span>
          </div>
          <dl className="flex flex-col gap-1.5 text-xs text-text-muted">
            <div className="flex items-center gap-2">
              <dt>Network</dt>
              <dd className="font-mono text-warning">{network}</dd>
            </div>
            <div className="flex items-center gap-2">
              <dt>Program</dt>
              <dd className="font-mono select-all" title={programAddress}>
                {truncateAddress(programAddress, 6)}
              </dd>
            </div>
          </dl>
        </div>

        <nav aria-label="Footer navigation" className="flex flex-col gap-2 text-xs">
          <span className="font-medium uppercase tracking-wider text-text-muted">Resources</span>
          <Link href="/docs" className="text-text-secondary transition-colors hover:text-foreground">
            Documentation
          </Link>
          <Link
            href="/security"
            className="text-text-secondary transition-colors hover:text-foreground"
          >
            Security
          </Link>
          <Link
            href="/security#privacy-limitations"
            className="text-text-secondary transition-colors hover:text-foreground"
          >
            Privacy limitations
          </Link>
          <Link
            href="/security#audit-status"
            className="text-text-secondary transition-colors hover:text-foreground"
          >
            Audit status
          </Link>
        </nav>
      </div>
      <div className="border-t border-border">
        <p className="mx-auto flex max-w-rail flex-col gap-1 px-4 py-3 text-[11px] leading-relaxed text-text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>
            {BRANDING.productName} uses a non-custodial escrow protocol on Solana. Transfers remain visible
            on-chain. This is not an anonymity tool. Unaudited software — {network}.
          </span>
          <a
            href={`mailto:abuse@${BRANDING.domain}`}
            className="shrink-0 transition-colors hover:text-foreground"
          >
            Report abuse
          </a>
        </p>
      </div>
    </footer>
  )
}

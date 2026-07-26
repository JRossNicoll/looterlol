import { CodeBlock } from '@/components/ghost-links/code-block'
import { DocsLayout, DocsSectionBlock } from '@/components/ghost-links/docs-layout'
import { InlineAlert } from '@/components/ghost-links/inline-alert'
import { TechnicalRow } from '@/components/ghost-links/technical-details'
import type { Metadata } from 'next'
import Link from 'next/link'
import { programAddress } from '@/lib/ghost-links/app-config'

export const metadata: Metadata = {
  title: 'Documentation',
  description:
    'How Looter Links work: creating a link, sharing it safely, claiming funds, expiry, and refunds.',
}

const SECTIONS = [
  { id: 'overview', label: 'Overview' },
  { id: 'creating', label: 'Creating a link' },
  { id: 'link-anatomy', label: 'Anatomy of a link' },
  { id: 'sharing', label: 'Sharing safely' },
  { id: 'claiming', label: 'Claiming' },
  { id: 'expiry-refunds', label: 'Expiry & refunds' },
  { id: 'recovery', label: 'Browser recovery' },
  { id: 'fees', label: 'Fees' },
  { id: 'developers', label: 'Developers' },
]

export default function DocsPage() {
  const program = programAddress()
  return (
    <DocsLayout
      title="Documentation"
      description="Everything you need to know about creating, sharing, and claiming Looter Links."
      sections={SECTIONS}
    >
      <DocsSectionBlock id="overview" title="Overview">
        <p>
          A Looter Link is a <strong>funded, one-time claim link</strong> for SOL or supported SPL
          tokens on Solana. The sender escrows funds in an on-chain claim account and receives a
          link. Whoever holds the full link can claim the funds into a wallet of their choice —
          the sender never needs to know the recipient&apos;s address in advance.
        </p>
        <p>
          Each link is single-use. Once claimed, expired-and-refunded, or refunded early, it is
          permanently spent.
        </p>
        <InlineAlert tone="warning" title="Bearer instrument">
          A Looter Link works like cash: anyone holding the complete link can claim the funds.
          Treat it with the same care as the money it carries. See the{' '}
          <Link href="/security" className="underline underline-offset-2 hover:text-foreground">
            security page
          </Link>{' '}
          for details.
        </InlineAlert>
      </DocsSectionBlock>

      <DocsSectionBlock id="creating" title="Creating a link">
        <p>Creating a Looter Link takes three steps on the create page:</p>
        <ol className="list-decimal space-y-1.5 pl-5">
          <li>
            <strong>Configure</strong> — choose an asset, amount, expiry window, and an optional
            private note for the recipient.
          </li>
          <li>
            <strong>Review</strong> — check the transfer summary, including fees, rent, the total
            debit, and the refund address, then approve the funding transaction in your wallet.
          </li>
          <li>
            <strong>Share</strong> — once the transaction confirms, you receive the claim link and
            a QR code. Export the recovery file before sharing.
          </li>
        </ol>
      </DocsSectionBlock>

      <DocsSectionBlock id="link-anatomy" title="Anatomy of a link">
        <p>A claim link has a public part and a private part:</p>
        <CodeBlock
          language="url"
          code={`https://looter.lol/claim/<claim-address>#<private-portion>
                                 └── public ──┘ └──── private ────┘`}
        />
        <p>
          The part after the <strong>#</strong> is a URL fragment. Browsers never send fragments
          to any server, so the private portion stays between the sender and the recipient. The
          claim page reads it locally to authorize the claim.
        </p>
        <InlineAlert tone="info" title="Why this matters">
          If a link is shared without the portion after the #, the claim page will report that the
          private link portion is missing. Always share the complete link.
        </InlineAlert>
      </DocsSectionBlock>

      <DocsSectionBlock id="sharing" title="Sharing safely">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Share the link through a private channel — direct message, encrypted chat, or in person via QR code.</li>
          <li>Never post a funded link publicly. Anyone who sees it first can claim it.</li>
          <li>Avoid channels that generate link previews; some services fetch URLs you paste.</li>
          <li>Send the link to one person only. It can be claimed exactly once.</li>
        </ul>
      </DocsSectionBlock>

      <DocsSectionBlock id="claiming" title="Claiming">
        <p>
          Opening a complete claim link shows the amount, the expiry countdown, and any private
          note. The recipient chooses where to receive the funds:
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Connected wallet</strong> — connect a Solana wallet and claim directly into it.
          </li>
          <li>
            <strong>Manual address</strong> — paste any Solana address to receive the funds there,
            no wallet connection required.
          </li>
        </ul>
        <p>
          Claiming submits a transaction that moves the escrowed funds to the chosen destination.
          An Ed25519 signature produced locally from the private link portion authorizes the
          claim and <strong>binds it to the destination address</strong> — the private key itself
          never appears in the transaction, so an observer cannot redirect the claim. The transfer
          is final: once confirmed, the link is spent and cannot be reused.
        </p>
      </DocsSectionBlock>

      <DocsSectionBlock id="expiry-refunds" title="Expiry and refunds">
        <p>
          Every link has an expiry window chosen at creation — 1 hour, 24 hours, 7 days, or 30
          days. Until the link expires, only the recipient can move the funds by claiming. After
          expiry, the claim is disabled and the funds become <strong>refundable to the sender</strong>.
        </p>
        <p>
          Refunds are triggered from the dashboard. The refund transaction returns the full
          escrowed amount to the wallet that created the link and permanently closes the claim.
        </p>
        <InlineAlert tone="info" title="Unclaimed funds are never lost">
          Funds sit in an on-chain escrow account either until they are claimed or until you
          refund them after expiry. Nothing is burned or forfeited.
        </InlineAlert>
      </DocsSectionBlock>

      <DocsSectionBlock id="recovery" title="Browser recovery">
        <p>
          When you create a link, this browser can keep a local recovery record so you can re-open
          the claim link later from the dashboard. Recovery data never leaves your device.
        </p>
        <p>
          Use <strong>Export Recovery</strong> — on the create success screen or on a dashboard
          card — to download a recovery file. Store it somewhere safe; if you clear your browser
          data without exporting, the only remaining copy of the link is the one you shared.
        </p>
      </DocsSectionBlock>

      <DocsSectionBlock id="fees" title="Fees">
        <p>Each link involves three kinds of cost, all shown in the review summary before you sign:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Protocol fee</strong> — a small fee charged by the underlying claim program at
            creation.
          </li>
          <li>
            <strong>Network fee</strong> — the standard Solana transaction fee (fractions of a
            cent).
          </li>
          <li>
            <strong>Account rent</strong> — a refundable deposit for the on-chain claim account,
            returned when the claim account closes on claim or refund.
          </li>
        </ul>
      </DocsSectionBlock>

      <DocsSectionBlock id="developers" title="Developers">
        <p>
          Looter Links uses the existing open TypeScript SDK (<strong>@ghost-links/sdk</strong>) and a
          versioned REST API. Full references live in the repository under{' '}
          <code className="rounded bg-surface-raised px-1 py-0.5 font-mono text-[12px]">docs/</code>{' '}
          (SDK.md and API.md). No endpoint ever accepts the private bearer key — request schemas
          are strict and reject it.
        </p>
        <CodeBlock
          language="ts"
          code={`import { GhostLinksClient } from "@ghost-links/sdk";

const client = new GhostLinksClient({ connection, programId, network: "devnet" });
const prepared = await client.createSolClaim({ amountLamports, expiresAt, creator });
// prepared.claimUrl → https://…/claim/<id>#<bearer-seed>  (fragment stays local)`}
        />
        <dl className="flex flex-col rounded-md border border-border bg-surface-raised px-3 py-1.5">
          <TechnicalRow label="Deployed program" value={program} />
          <TechnicalRow label="SDK package" value="@ghost-links/sdk" mono={false} />
          <TechnicalRow label="Claim message domain" value="ghost-links-claim-v1" />
        </dl>
      </DocsSectionBlock>
    </DocsLayout>
  )
}

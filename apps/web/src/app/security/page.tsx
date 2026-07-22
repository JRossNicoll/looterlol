import { DocsLayout, DocsSectionBlock } from '@/components/ghost-links/docs-layout'
import { InlineAlert } from '@/components/ghost-links/inline-alert'
import { TechnicalRow } from '@/components/ghost-links/technical-details'
import type { Metadata } from 'next'
import { displayNetwork, programAddress } from '@/lib/ghost-links/app-config'

export const metadata: Metadata = {
  title: 'Security',
  description:
    'What Ghost Links protects, what it does not, bearer-link risks, on-chain visibility, refunds, and audit status.',
}

const SECTIONS = [
  { id: 'protects', label: 'What it protects' },
  { id: 'does-not-protect', label: 'What it does not' },
  { id: 'bearer-risks', label: 'Bearer-link risks' },
  { id: 'on-chain', label: 'On-chain visibility' },
  { id: 'privacy-limitations', label: 'Privacy limitations' },
  { id: 'expiry-refunds', label: 'Expiry & refunds' },
  { id: 'audit-status', label: 'Audit status' },
  { id: 'deployment', label: 'Deployment status' },
]

export default function SecurityPage() {
  const program = programAddress()
  const network = displayNetwork()
  return (
    <DocsLayout
      title="Security"
      description="An honest account of the guarantees Ghost Links makes — and the ones it deliberately does not."
      sections={SECTIONS}
    >
      <DocsSectionBlock id="protects" title="What Ghost Links protects">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>The private link portion never reaches a server.</strong> The bearer portion of
            a claim link lives in the URL fragment, which browsers do not transmit. Claims are
            authorized locally in the recipient&apos;s browser.
          </li>
          <li>
            <strong>Claims are bound to their destination.</strong> The private portion signs an
            Ed25519 authorization over the chosen recipient. The signature — not the key — goes
            on-chain, so an observer or a malicious RPC cannot redirect an in-flight claim.
          </li>
          <li>
            <strong>You don&apos;t need the recipient&apos;s address.</strong> Funds are escrowed
            on-chain, so the sender can pay someone whose wallet address they do not know yet.
          </li>
          <li>
            <strong>One-time use.</strong> Each link can be claimed exactly once. A claimed,
            refunded, or expired-and-refunded link is permanently spent.
          </li>
          <li>
            <strong>Private notes stay in the link.</strong> The optional note travels with the
            private portion, not through any server.
          </li>
          <li>
            <strong>Time-bounded exposure.</strong> Every link has a hard expiry, after which it
            can no longer be claimed and the funds return to the sender&apos;s control.
          </li>
        </ul>
      </DocsSectionBlock>

      <DocsSectionBlock id="does-not-protect" title="What it does not protect">
        <InlineAlert tone="warning" title="Ghost Links is not a privacy tool">
          Ghost Links is a transfer convenience, not an anonymity system. It does not hide,
          obscure, or break the link between transactions.
        </InlineAlert>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>It does not hide the sender.</strong> The funding transaction is signed by and
            publicly attributable to the sender&apos;s wallet.
          </li>
          <li>
            <strong>It does not hide the recipient.</strong> The claim transaction publicly shows
            which address received the funds.
          </li>
          <li>
            <strong>It does not hide amounts.</strong> Escrowed and claimed amounts are visible
            on-chain like any other Solana transfer.
          </li>
          <li>
            <strong>It cannot recover a leaked link.</strong> If someone else obtains the full
            link before the intended recipient claims it, they can take the funds. Before expiry,
            there is no way to cancel a link.
          </li>
          <li>
            <strong>It cannot protect a compromised device.</strong> Malware that can read your
            clipboard, messages, or browser storage can read your links.
          </li>
        </ul>
      </DocsSectionBlock>

      <DocsSectionBlock id="bearer-risks" title="Bearer-link risks">
        <p>
          A funded Ghost Link is a <strong>bearer instrument</strong> — like cash or a signed
          check made out to &quot;bearer.&quot; Possession of the full link is the only thing
          required to claim. That has practical consequences:
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Whoever sees the complete link first can claim it. Share it with one person, privately.</li>
          <li>
            Messaging apps that sync to the cloud, generate link previews, or back up chat history
            create extra copies of your link.
          </li>
          <li>
            Screenshots, screen shares, and shoulder surfing expose the QR code and link just as
            effectively as pasting it publicly.
          </li>
          <li>
            Choose the shortest expiry that works for your recipient — a shorter window means a
            smaller theft opportunity if the link leaks.
          </li>
        </ul>
      </DocsSectionBlock>

      <DocsSectionBlock id="on-chain" title="On-chain visibility">
        <p>
          Everything except the private link portion is public. Anyone inspecting the chain can
          see:
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>the sender&apos;s wallet funding the claim account, with amount and asset,</li>
          <li>the claim account&apos;s address, balance, and expiry parameters,</li>
          <li>the claim or refund transaction, including the destination address and timing.</li>
        </ul>
        <p>
          Observers can therefore connect the sender and the eventual recipient by following the
          escrow account. If that connection is something you need to avoid, Ghost Links is the
          wrong tool.
        </p>
      </DocsSectionBlock>

      <DocsSectionBlock id="privacy-limitations" title="Privacy limitations">
        <p>
          Ghost Links protects the recipient-selection process and allows bearer-style claims, but
          the basic escrow does <strong>not</strong> provide cryptographic unlinkability between
          deposits and withdrawals. Amounts, timing, the sender, and the eventual recipient are all
          visible on-chain and can be correlated. Do not describe or use Ghost Links as an
          anonymity, mixing, or untraceability tool.
        </p>
      </DocsSectionBlock>

      <DocsSectionBlock id="expiry-refunds" title="Expiration and refunds">
        <p>
          Expiry is enforced by the on-chain program, not by this website. After the expiry
          timestamp passes, claim instructions fail and only the creating wallet can move the
          funds, by executing a refund.
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Refunds return the full escrowed amount plus the claim account&apos;s rent deposit.</li>
          <li>Refunds require a transaction signed by the original creating wallet — keep access to it.</li>
          <li>
            Unclaimed funds simply wait in escrow. There is no deadline after which they are
            forfeited, but they remain exposed to anyone holding the link until expiry.
          </li>
        </ul>
      </DocsSectionBlock>

      <DocsSectionBlock id="audit-status" title="Audit status">
        <InlineAlert tone="warning" title="Unaudited software">
          The Ghost Links program and this interface have not undergone an independent security
          audit. Do not rely on them for amounts you cannot afford to lose.
        </InlineAlert>
        <p>
          An audit is required before any mainnet deployment. This page will link to the published
          report when it is available.
        </p>
      </DocsSectionBlock>

      <DocsSectionBlock id="deployment" title="Deployment status">
        <p>
          Ghost Links is not on mainnet. It runs on a local validator and on Solana devnet, where
          tokens have no monetary value and the ledger can be reset at any time, which would erase
          all claim accounts. Use it to evaluate the flow, not to store value.
        </p>
        <dl className="flex flex-col rounded-md border border-border bg-surface-raised px-3 py-1.5">
          <TechnicalRow label="Network" value={network} />
          <TechnicalRow label="Program address" value={program} />
          <TechnicalRow label="Upgrade authority" value="development key (multisig required for mainnet)" mono={false} />
        </dl>
      </DocsSectionBlock>
    </DocsLayout>
  )
}

import Link from "next/link";
import { ArrowRight, KeyRound, Lock, ScanSearch, Wallet } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/ghost-links/page-container";
import { FlowStatusBanner } from "@/components/ghost-links/flow-status-banner";
import { InlineAlert } from "@/components/ghost-links/inline-alert";

export default function InboxPage() {
  return (
    <PageContainer>
      <PageHeader
        title="One identity. A fresh encrypted payment for every send."
        description="Publish a reusable handle without publishing the wallet where you eventually receive funds."
      />
      <FlowStatusBanner />
      <div className="space-y-6">
        <div className="grid gap-4 md:grid-cols-2">
          {[
            [Wallet, "No destination address for senders", "A sender resolves your Inbox encryption key, not your ordinary wallet address."],
            [KeyRound, "A fresh Looter Link every time", "Every payment is an ordinary one-time claim created by the existing settlement protocol."],
            [Lock, "Payment details encrypted locally", "The server stores an opaque envelope. Inbox private keys and bearer seeds remain in browsers."],
            [ScanSearch, "Local discovery and verification", "Your browser scans the global feed, decrypts matches, and checks public claim state on Solana."],
          ].map(([Icon, title, body]) => {
            const ItemIcon = Icon as typeof Wallet;
            return (
              <article key={String(title)} className="surface-raise rounded-lg border border-border bg-surface p-4">
                <ItemIcon className="mb-3 size-5 text-accent" aria-hidden="true" />
                <h2 className="text-sm font-semibold">{String(title)}</h2>
                <p className="mt-2 text-xs leading-relaxed text-text-secondary">{String(body)}</p>
              </article>
            );
          })}
        </div>
        <InlineAlert tone="warning" title="Accurate privacy boundary">
          Looter Inbox encrypts payment discovery, but Solana transactions and surrounding metadata
          remain public. Final Looter Link settlement remains visible on Solana. Timing, amounts,
          sender knowledge, destination-wallet reuse, RPC metadata, and browser compromise can
          still link activity. This is not a mixer or a zero-knowledge anonymity pool.
        </InlineAlert>
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <Link href="/inbox/create" className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-accent px-4 text-sm font-medium text-accent-foreground">
            Create a Looter Inbox <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
          <Link href="/inbox/manage" className="inline-flex h-10 items-center justify-center rounded-md border border-border px-4 text-sm text-text-secondary hover:bg-surface-hover">
            Manage this browser&apos;s Inbox
          </Link>
        </div>
      </div>
    </PageContainer>
  );
}

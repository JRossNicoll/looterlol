import Link from "next/link";
import { ArrowRight, Clock, Link2, Lock, Send, ShieldCheck, Wallet } from "lucide-react";
import { NetworkBadge } from "@/components/ghost-links/network-badge";
import { GhostLinksLogo } from "@/components/ghost-links/ghost-links-logo";
import { FlowStatusBanner } from "@/components/ghost-links/flow-status-banner";
import { displayNetwork, programAddress } from "@/lib/ghost-links/app-config";
import { truncateAddress } from "@/lib/ghost-links/formatting";
import { BRANDING } from "@ghost-links/shared";

export default function HomePage() {
  const network = displayNetwork();
  const program = programAddress();

  return (
    <main>
      {/* Hero */}
      <section className="border-b border-border">
        <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
          <FlowStatusBanner />
        </div>
        <div className="mx-auto grid max-w-6xl gap-14 px-4 pb-20 pt-6 sm:px-6 md:pb-28 lg:grid-cols-[minmax(0,1.08fr)_minmax(360px,0.92fr)] lg:items-center lg:gap-20">
          <div className="max-w-2xl">
            <div className="inline-flex w-fit items-center gap-2.5 rounded-full border border-accent/20 bg-accent/5 px-3.5 py-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
              <span className="flex size-5 items-center justify-center rounded-full border border-accent/25 bg-accent/10">
                <ShieldCheck className="size-3 text-accent" aria-hidden="true" />
              </span>
              <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-text-secondary">
                Non-custodial Solana escrow
              </span>
            </div>
            <h1 className="mt-7 max-w-[13ch] text-[38px] font-semibold leading-[1.04] tracking-[-0.035em] text-balance sm:text-[48px] md:text-[58px]">
              Send crypto with a <span className="text-accent">link.</span>
            </h1>
            <p className="mt-6 max-w-lg text-sm leading-7 text-text-secondary md:text-base">
              Deposit SOL or supported tokens into a non-custodial escrow and share a one-time
              claim link. The recipient chooses the wallet that receives the funds.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <Link
                href="/create"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-accent px-5 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-strong"
              >
                Create a Looter Link
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              <Link
                href="#how-it-works"
                className="inline-flex h-11 items-center justify-center rounded-md border border-border bg-surface/50 px-5 text-sm text-text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
              >
                How it works
              </Link>
            </div>
          </div>

          {/* Static interface preview — clearly labelled, not functional */}
          <div className="w-full max-w-md lg:ml-auto" aria-label="Interface preview">
            <div className="rounded-lg border border-border bg-surface shadow-2xl">
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <div className="flex items-center gap-2">
                  <GhostLinksLogo size={16} />
                  <span className="text-xs font-medium">New Looter Link</span>
                </div>
                <NetworkBadge network={network} />
              </div>
              <div className="flex flex-col gap-3 p-4">
                <div className="flex items-center justify-between rounded-md border border-border bg-surface-raised px-3 py-2.5">
                  <span className="text-xs text-text-muted">Asset</span>
                  <span className="font-mono text-sm font-medium">SOL</span>
                </div>
                <div className="flex items-center justify-between rounded-md border border-border bg-surface-raised px-3 py-2.5">
                  <span className="text-xs text-text-muted">Amount</span>
                  <span className="font-mono text-sm font-medium">2.5 SOL</span>
                </div>
                <div className="flex items-center justify-between rounded-md border border-border bg-surface-raised px-3 py-2.5">
                  <span className="text-xs text-text-muted">Expires</span>
                  <span className="text-sm">24 hours</span>
                </div>
                <div className="flex flex-col gap-1.5 border-t border-border pt-3">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs text-text-muted">Recipient receives</span>
                    <span className="font-mono text-sm font-semibold">2.5 SOL</span>
                  </div>
                </div>
                <div
                  className="mt-1 flex h-10 items-center justify-center rounded-md bg-accent text-sm font-medium text-accent-foreground opacity-90"
                  aria-hidden="true"
                >
                  Review transfer
                </div>
                <p className="text-center text-[10px] text-text-muted">
                  Interface preview — illustration only, not live data
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="border-b border-border">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="text-xl font-semibold tracking-tight md:text-2xl">How it works</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {[
              {
                icon: Lock,
                step: "01",
                title: "Deposit",
                body: "Fund an on-chain escrow with SOL or a supported token. Funds are controlled by the on-chain Solana program, not by Looter.",
              },
              {
                icon: Send,
                step: "02",
                title: "Share",
                body: "Send the one-time claim link privately. The private bearer key lives only in the link fragment and never touches any server.",
              },
              {
                icon: Wallet,
                step: "03",
                title: "Claim",
                body: "The recipient opens the link and chooses any Solana wallet. An Ed25519 signature binds the claim to that destination.",
              },
            ].map((item) => (
              <div
                key={item.step}
                className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5"
              >
                <div className="flex items-center justify-between">
                  <span className="flex size-9 items-center justify-center rounded-md border border-border bg-surface-raised">
                    <item.icon className="size-4 text-accent" aria-hidden="true" />
                  </span>
                  <span className="font-mono text-xs text-text-muted">{item.step}</span>
                </div>
                <h3 className="text-sm font-semibold">{item.title}</h3>
                <p className="text-xs leading-relaxed text-text-secondary">{item.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Security information */}
      <section>
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="flex flex-col gap-8 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-sm">
              <h2 className="text-xl font-semibold tracking-tight md:text-2xl">
                What {BRANDING.productName} is — and isn&apos;t
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-text-secondary">
                {BRANDING.linksProductName} uses non-custodial escrow with deferred recipient selection. It is not
                an anonymity mixer, and transfers remain fully visible on-chain.
              </p>
              <Link
                href="/security"
                className="mt-4 inline-flex items-center gap-1.5 text-sm text-accent transition-colors hover:text-accent-strong"
              >
                Read the security model
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
              <p className="mt-6 text-[11px] text-text-muted">
                Deployed program{" "}
                <span className="select-all font-mono text-text-secondary" title={program}>
                  {truncateAddress(program, 6)}
                </span>
              </p>
            </div>

            <ul className="grid flex-1 gap-3 sm:grid-cols-2">
              {[
                {
                  icon: ShieldCheck,
                  text: "Funds are controlled by a Solana program — never by a custodian.",
                },
                {
                  icon: Wallet,
                  text: "The recipient is chosen at claim time, and a signature binds the claim to that destination.",
                },
                {
                  icon: Clock,
                  text: "Every link expires. Expired, unclaimed links become refundable to the original sender.",
                },
                {
                  icon: Link2,
                  text: "Transfers stay visible on-chain — this is not an anonymity mixer.",
                },
              ].map((item, i) => (
                <li
                  key={i}
                  className="flex items-start gap-3 rounded-md border border-border bg-surface p-4"
                >
                  <item.icon className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
                  <span className="text-xs leading-relaxed text-text-secondary">{item.text}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </main>
  );
}

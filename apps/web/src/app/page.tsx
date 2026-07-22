import Link from "next/link";

const PROGRAM_ID =
  process.env.NEXT_PUBLIC_GHOST_LINKS_PROGRAM_ID ??
  "3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy";

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="border-t border-border py-14">
      <div className="mx-auto max-w-5xl px-4">
        <h2 className="mb-6 text-lg font-semibold tracking-tight">{title}</h2>
        {children}
      </div>
    </section>
  );
}

const STEPS = [
  {
    title: "Deposit",
    body: "Choose SOL or a supported token, an amount and an expiration. Your wallet signs a deposit into a program-derived escrow account.",
  },
  {
    title: "Share the link",
    body: "A 32-byte secret is generated in your browser. The link carries it in the URL fragment — the part servers never receive.",
  },
  {
    title: "Anyone with the link claims",
    body: "The recipient opens the link and chooses any Solana address. The program verifies the secret on-chain and releases the funds.",
  },
  {
    title: "Or refund after expiry",
    body: "If nobody claims before the link expires, only the original sender can recover the deposit.",
  },
];

const FAQ = [
  {
    q: "Is this custodial?",
    a: "No. Funds sit in an account controlled by the on-chain program, addressed by a hash of the claim secret. Ghost Links servers hold no keys and no secrets, and cannot move escrowed funds.",
  },
  {
    q: "Is it anonymous?",
    a: "No. Deposits, claims and refunds are ordinary Solana transactions, visible on-chain. What Ghost Links adds is that the recipient address is not selected at creation — the link bearer chooses it at claim time.",
  },
  {
    q: "What if I lose the link?",
    a: "The secret exists only in your browser. If you opted into local recovery, the dashboard can restore it on this device; you can also export an encrypted recovery file. Otherwise the funds are locked until the link expires, after which you can refund.",
  },
  {
    q: "Can a link be cancelled early?",
    a: "No. A funded link is a bearer commitment until it expires. This protects recipients: a link you receive cannot be pulled back before its stated expiry.",
  },
  {
    q: "What are the fees?",
    a: "A configurable protocol fee (default 0.25%) is added on top of the deposit at creation, plus normal Solana network fees and a small one-time rent for the on-chain claim record. The recipient receives exactly the displayed amount.",
  },
];

export default function HomePage() {
  return (
    <>
      <section className="mx-auto max-w-5xl px-4 pb-16 pt-20 sm:pt-28">
        <p className="mb-4 text-[13px] font-medium uppercase tracking-widest text-accent">
          Non-custodial escrow on Solana
        </p>
        <h1 className="max-w-2xl text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
          Send crypto with a link.
        </h1>
        <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-ink-dim">
          Deposit SOL or tokens into a non-custodial escrow and share a one-time claim
          link. The recipient chooses where the funds are delivered.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link
            href="/create"
            className="rounded-lg bg-accent px-5 py-2.5 text-[13px] font-semibold text-bg transition-opacity hover:opacity-90"
          >
            Create a Ghost Link
          </Link>
          <Link
            href="/docs"
            className="rounded-lg border border-border-strong px-5 py-2.5 text-[13px] font-medium text-ink-dim hover:text-ink"
          >
            Read the docs
          </Link>
        </div>
      </section>

      <Section title="How Ghost Links work">
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step, i) => (
            <li key={step.title} className="rounded-xl border border-border bg-surface p-5">
              <p className="mb-2 font-mono text-[12px] text-accent">0{i + 1}</p>
              <h3 className="mb-1.5 text-sm font-semibold">{step.title}</h3>
              <p className="text-[13px] leading-relaxed text-ink-dim">{step.body}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section title="Security model">
        <div className="grid gap-4 sm:grid-cols-3">
          {[
            {
              t: "Program-controlled escrow",
              b: "Deposits live in a PDA derived from a SHA-256 commitment of the claim secret. Only a valid secret (or the creator, after expiry) can move them.",
            },
            {
              t: "The server never sees the secret",
              b: "Secrets are generated with browser CSPRNG and travel only in the URL fragment. Our API schemas reject any payload that carries one.",
            },
            {
              t: "On-chain verification",
              b: "The program recomputes the commitment from the presented secret on-chain. Nothing is trusted from the frontend or the backend.",
            },
          ].map((c) => (
            <div key={c.t} className="rounded-xl border border-border bg-surface p-5">
              <h3 className="mb-1.5 text-sm font-semibold">{c.t}</h3>
              <p className="text-[13px] leading-relaxed text-ink-dim">{c.b}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-[13px] text-ink-faint">
          Deployed program:{" "}
          <span className="select-all font-mono text-ink-dim">{PROGRAM_ID}</span>
        </p>
      </Section>

      <Section title="SOL and SPL token support">
        <p className="max-w-2xl text-[14px] leading-relaxed text-ink-dim">
          Version one supports native SOL and an allowlisted set of SPL tokens (devnet
          USDC by default), configured per environment — never hard-coded. Token-2022
          mints are not yet supported and are rejected by the program.
        </p>
      </Section>

      <Section title="Developer API and SDK">
        <p className="max-w-2xl text-[14px] leading-relaxed text-ink-dim">
          Build claim links into your own product with{" "}
          <code className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[12.5px]">
            @ghost-links/sdk
          </code>
          : secret generation, commitment derivation, PDA math and transaction builders
          for every instruction — plus a versioned REST API for status and metadata.
        </p>
        <pre className="mt-5 overflow-x-auto rounded-xl border border-border bg-surface p-5 font-mono text-[12.5px] leading-relaxed text-ink-dim">
          {`const client = new GhostLinksClient({ connection, programId, network: "devnet" });
const prepared = await client.createSolClaim({ amountLamports, expiresAt, creator });
// prepared.claimUrl → https://…/claim/<id>#<secret>   (fragment stays local)`}
        </pre>
      </Section>

      <Section title="Honest privacy limitations">
        <div className="max-w-2xl space-y-3 text-[14px] leading-relaxed text-ink-dim">
          <p>
            Ghost Links protect the recipient-selection process and allow bearer-style
            claims, but the basic escrow version does not provide cryptographic
            unlinkability between deposits and withdrawals.
          </p>
          <p>
            Anyone watching the chain can see that a deposit was made, its amount, and
            which address eventually claimed it. Read the full write-up on the{" "}
            <Link href="/security" className="text-ink underline decoration-border underline-offset-2">
              security &amp; privacy page
            </Link>
            .
          </p>
        </div>
      </Section>

      <Section title="FAQ">
        <dl className="grid gap-4 lg:grid-cols-2">
          {FAQ.map((f) => (
            <div key={f.q} className="rounded-xl border border-border bg-surface p-5">
              <dt className="mb-1.5 text-sm font-semibold">{f.q}</dt>
              <dd className="text-[13px] leading-relaxed text-ink-dim">{f.a}</dd>
            </div>
          ))}
        </dl>
      </Section>
    </>
  );
}

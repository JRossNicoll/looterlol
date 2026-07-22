import type { Metadata } from "next";

export const metadata: Metadata = { title: "Security & privacy" };

const PROGRAM_ID =
  process.env.NEXT_PUBLIC_GHOST_LINKS_PROGRAM_ID ??
  "3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy";

function H2({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-3 mt-10 text-base font-semibold tracking-tight">{children}</h2>;
}
function P({ children }: { children: React.ReactNode }) {
  return <p className="mb-3 text-[14px] leading-relaxed text-ink-dim">{children}</p>;
}

export default function SecurityPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      <h1 className="text-xl font-semibold tracking-tight">Security model &amp; privacy limitations</h1>

      <H2>What is protected</H2>
      <P>
        Escrowed funds are held by a program-derived account of the on-chain{" "}
        <span className="font-mono text-[12.5px]">ghost_links</span> program (
        <span className="select-all font-mono text-[12.5px]">{PROGRAM_ID}</span>). Releasing them
        requires either the claim secret (verified by the program itself, on-chain) or — after
        expiry — the creator&apos;s signature. Ghost Links servers cannot move escrowed funds under
        any circumstances: they hold no applicable keys.
      </P>
      <P>
        The claim secret is generated in your browser with{" "}
        <span className="font-mono text-[12.5px]">crypto.getRandomValues</span> (32 bytes) and is
        carried exclusively in the URL fragment, which browsers do not transmit to servers. The
        on-chain escrow stores only{" "}
        <span className="font-mono text-[12.5px]">SHA-256(&quot;ghost-links-v1&quot; || secret)</span>.
        Our API rejects any payload containing secret-like fields; claim pages are served with
        no-store caching, a strict Content Security Policy and{" "}
        <span className="font-mono text-[12.5px]">Referrer-Policy: no-referrer</span>.
      </P>

      <H2>What is NOT protected</H2>
      <P>
        Ghost Links protect the recipient-selection process and allow bearer-style claims, but the
        basic escrow version does not provide cryptographic unlinkability between deposits and
        withdrawals. All deposits, claims and refunds are ordinary public Solana transactions.
        Observers can see amounts, timing, the creator address, and the eventual recipient, and can
        correlate them.
      </P>
      <P>
        A claim link is a bearer instrument. Anyone who obtains it — through chat logs, clipboard
        history, screenshots, shoulder-surfing a QR code, browser extensions, or a compromised
        messaging channel — can take the funds. Treat links like cash.
      </P>

      <H2>Known technical limitations</H2>
      <ul className="mb-3 list-disc space-y-2 pl-5 text-[14px] leading-relaxed text-ink-dim">
        <li>
          Claiming reveals the secret inside the claim transaction. A malicious RPC endpoint could
          theoretically front-run an in-flight claim and redirect it. Claim through RPC endpoints
          you trust; a signature-bound claim scheme is planned for v2.
        </li>
        <li>
          Links with “no expiration” can never be refunded. If such a link is lost, the funds are
          permanently locked.
        </li>
        <li>Token-2022 mints are not supported and are rejected by the program.</li>
        <li>
          The optional sponsored-claim relayer sees the claim transaction (which contains the
          secret being spent) moments before it becomes public on-chain. It never stores or logs
          it. The default wallet-paid flow does not involve the relayer at all.
        </li>
        <li>
          A one-time rent deposit (~0.002 SOL) funds the permanent on-chain claim record; it is not
          returned. This is what makes secret reuse structurally impossible.
        </li>
      </ul>

      <H2>Operational controls</H2>
      <P>
        Deposits have configurable minimum/maximum bounds and a supported-asset allowlist. An
        emergency pause — controlled by the protocol admin, a multisig in production — can stop
        new deposits but can never block claims or refunds. There is no administrative path that
        can redirect escrowed user funds.
      </P>

      <H2>Reporting</H2>
      <P>
        Security reports and abuse complaints: <span className="font-mono text-[12.5px]">security@ghostlinks.example</span>{" "}
        / <span className="font-mono text-[12.5px]">abuse@ghostlinks.example</span>. Please do not
        open public issues for vulnerabilities.
      </P>
    </div>
  );
}

const PROGRAM_ID =
  process.env.NEXT_PUBLIC_GHOST_LINKS_PROGRAM_ID ??
  "3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy";
const NETWORK = process.env.NEXT_PUBLIC_SOLANA_NETWORK ?? "localnet";

export function Footer() {
  return (
    <footer className="border-t border-border py-8 text-[12px] text-ink-faint">
      <div className="mx-auto flex max-w-5xl flex-col gap-2 px-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <p>
            Non-custodial escrow on Solana <span className="text-ink-dim">({NETWORK})</span>.
            Escrow activity is visible on-chain; see{" "}
            <a href="/security" className="underline decoration-border underline-offset-2 hover:text-ink-dim">
              privacy limitations
            </a>
            .
          </p>
          <p className="font-mono">
            Program: <span className="select-all">{PROGRAM_ID}</span>
          </p>
        </div>
        <p>
          Abuse reports:{" "}
          <a href="mailto:abuse@ghostlinks.example" className="underline decoration-border underline-offset-2">
            abuse@ghostlinks.example
          </a>
        </p>
      </div>
    </footer>
  );
}

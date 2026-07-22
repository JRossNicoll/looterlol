import type { Metadata } from "next";

export const metadata: Metadata = { title: "Developer docs" };

function H2({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-3 mt-10 text-base font-semibold tracking-tight">{children}</h2>;
}
function Code({ children }: { children: string }) {
  return (
    <pre className="mb-4 overflow-x-auto rounded-xl border border-border bg-surface p-4 font-mono text-[12.5px] leading-relaxed text-ink-dim">
      {children}
    </pre>
  );
}

export default function DocsPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      <h1 className="text-xl font-semibold tracking-tight">Developer documentation</h1>
      <p className="mt-2 text-[13.5px] text-ink-dim">
        Full documentation lives in the repository under <code className="font-mono text-[12.5px]">docs/</code>.
        This page summarizes the integration surface.
      </p>

      <H2>SDK</H2>
      <Code>{`pnpm add @ghost-links/sdk @solana/web3.js

import { GhostLinksClient } from "@ghost-links/sdk";

const client = new GhostLinksClient({ connection, programId, network: "devnet" });

// Create: generates the secret locally, returns an unsigned transaction
const prepared = await client.createSolClaim({
  amountLamports: 500_000_000n,
  expiresAt: BigInt(Math.floor(Date.now() / 1000) + 86_400),
  creator: wallet.publicKey,
});
// prepared.claimUrl — hand this to the recipient; the fragment never
// reaches any server.

// Claim (bearer): no signature needed beyond a fee payer
const tx = await client.buildClaimSolTransaction({ secret, recipient });`}</Code>

      <H2>REST API (v1)</H2>
      <Code>{`GET  /api/v1/config                      public configuration
GET  /api/v1/tokens                      supported assets
POST /api/v1/claims/prepare              fee quote + blockhash + expected PDA
POST /api/v1/claims/register             register public metadata (chain-verified)
GET  /api/v1/claims/:publicId            claim status (chain-first)
GET  /api/v1/wallets/:address/claims     claims created by a wallet
POST /api/v1/transactions/confirm        record claim/refund signatures
POST /api/v1/claims/sponsor              sponsored claim (feature-flagged)`}</Code>
      <p className="mb-4 text-[13.5px] leading-relaxed text-ink-dim">
        No endpoint accepts a claim secret; request schemas are strict and reject unknown
        fields. The server independently verifies every registration against on-chain
        state before storing it.
      </p>

      <H2>Commitment scheme</H2>
      <Code>{`secret     = 32 bytes from crypto.getRandomValues
commitment = SHA-256("ghost-links-v1" || secret)
claim PDA  = find_program_address(["ghost-link", commitment], program_id)
claim URL  = https://<host>/claim/<claim-pda>#<base64url(secret)>`}</Code>

      <H2>On-chain program</H2>
      <p className="text-[13.5px] leading-relaxed text-ink-dim">
        Instructions: <code className="font-mono text-[12px]">create_sol_claim</code>,{" "}
        <code className="font-mono text-[12px]">create_spl_claim</code>,{" "}
        <code className="font-mono text-[12px]">claim_sol</code>,{" "}
        <code className="font-mono text-[12px]">claim_spl</code>,{" "}
        <code className="font-mono text-[12px]">refund_sol</code>,{" "}
        <code className="font-mono text-[12px]">refund_spl</code>. The program recomputes the
        commitment on-chain from the presented secret; state transitions are strictly
        Created → Claimed or Created → Refunded (after expiry, creator-signed only).
      </p>
    </div>
  );
}

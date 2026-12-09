"use client";

import { useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, getAssociatedTokenAddressSync, getMint, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import bs58 from "bs58";
import { MAINNET_GENESIS, USDC_MINT, parseNativeAmount, parseNativeRecipient, paymentRequestUrl, type NativeAsset } from "@/lib/native-payment";

const field = "w-full rounded-md border border-border bg-background px-3 py-3 text-sm text-foreground";
const button = "rounded-md bg-accent px-4 py-3 text-sm font-semibold text-accent-foreground disabled:opacity-50";

export function NativePayment() {
  const params = useSearchParams();
  const { connection } = useConnection();
  const { publicKey, signTransaction, connected } = useWallet();
  const { setVisible } = useWalletModal();
  const [recipient, setRecipient] = useState(params.get("recipient") ?? "");
  const [amount, setAmount] = useState(params.get("amount") ?? "");
  const [asset, setAsset] = useState<NativeAsset>(params.get("asset") === "USDC" ? "USDC" : "SOL");
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState("");
  const [signature, setSignature] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [request, setRequest] = useState("");
  const [copied, setCopied] = useState(false);
  const inputLocked = busy || Boolean(signature);
  const validAsset = !params.has("asset") || ["SOL", "USDC"].includes(params.get("asset") ?? "");

  function validate() {
    if (!validAsset) throw new Error("Unsupported asset in this payment link. Open a fresh payment form.");
    return { destination: parseNativeRecipient(recipient), raw: parseNativeAmount(amount, asset) };
  }

  function startReview() {
    setError("");
    try {
      validate();
      if (!publicKey) { setVisible(true); return; }
      if (publicKey.equals(parseNativeRecipient(recipient))) throw new Error("Choose a recipient other than your own wallet.");
      setReview(true);
    } catch (e) { setError(e instanceof Error ? e.message : "Invalid payment."); }
  }

  async function pay() {
    if (lock.current || !review || !publicKey || !signTransaction || signature) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const { destination, raw } = validate();
      const sender = publicKey;
      if (sender.equals(destination)) throw new Error("Choose a different recipient.");
      if (await connection.getGenesisHash() !== MAINNET_GENESIS) throw new Error("RPC is not Solana mainnet. Nothing was sent.");
      const latest = await connection.getLatestBlockhash("confirmed");
      const tx = new Transaction({ feePayer: sender, blockhash: latest.blockhash, lastValidBlockHeight: latest.lastValidBlockHeight });
      if (asset === "SOL") {
        tx.add(SystemProgram.transfer({ fromPubkey: sender, toPubkey: destination, lamports: raw }));
      } else {
        const mint = new PublicKey(USDC_MINT);
        const info = await getMint(connection, mint, "confirmed", TOKEN_PROGRAM_ID);
        if (info.decimals !== 6) throw new Error("Unexpected USDC mint decimals.");
        const source = getAssociatedTokenAddressSync(mint, sender);
        const target = getAssociatedTokenAddressSync(mint, destination);
        tx.add(createAssociatedTokenAccountIdempotentInstruction(sender, target, destination, mint));
        tx.add(createTransferCheckedInstruction(source, mint, target, sender, raw, 6));
      }
      const expected = tx.serializeMessage();
      const signed = await signTransaction(tx);
      if (!signed.serializeMessage().equals(expected) || !signed.signature) throw new Error("Wallet returned an unexpected transaction. Nothing was submitted.");
      const bytes = signed.serialize();
      const id = bs58.encode(signed.signature);
      // Persist the signature before broadcasting. An ambiguous RPC response
      // must never be interpreted as permission to send a second payment.
      setSignature(id);
      const submitted = await connection.sendRawTransaction(bytes, { skipPreflight: false, preflightCommitment: "confirmed", maxRetries: 3 });
      if (submitted !== id) throw new Error("Unexpected RPC signature. Check the explorer before retrying.");
      const result = await connection.confirmTransaction({ ...latest, signature: id }, "confirmed");
      if (result.value.err) throw new Error("The transaction failed on-chain. Check the explorer for details.");
      setConfirmed(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Payment could not be confirmed.");
    } finally { lock.current = false; setBusy(false); setReview(false); }
  }

  function createRequest() {
    setError(""); setCopied(false);
    try {
      if (!publicKey) { setVisible(true); return; }
      setRequest(paymentRequestUrl(window.location.origin, publicKey.toBase58(), amount, asset));
    } catch (e) { setError(e instanceof Error ? e.message : "Invalid request."); }
  }

  return (
    <main className="mx-auto max-w-rail px-4 py-12 sm:px-6 md:py-20">
      <div className="grid gap-10 lg:grid-cols-2 lg:items-start">
        <section className="max-w-xl">
          <p className="text-xs font-semibold uppercase tracking-widest text-accent">Solana mainnet · Direct payments</p>
          <h1 className="mt-5 text-4xl font-semibold tracking-tight md:text-6xl">Send crypto.<br/><span className="text-accent">Straight to a wallet.</span></h1>
          <p className="mt-5 text-sm leading-7 text-text-secondary">Send SOL or USDC directly, or create a shareable request for someone to pay your wallet. No custom escrow, no platform custody, and no hidden fees.</p>
          <section aria-labelledby="platform-metrics" className="mt-8 overflow-hidden rounded-lg border border-border bg-surface">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-5">
              <h2 id="platform-metrics" className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-secondary">Platform metrics</h2>
              <span className="rounded border border-border px-2 py-0.5 text-[10px] text-text-muted">Illustrative · unverified</span>
            </div>
            <dl className="grid divide-y divide-border sm:grid-cols-2 sm:divide-x sm:divide-y-0">
              {[
                { label: "Looter links created", value: "1,840" },
                { label: "Total volume escrowed", value: "$48,201,495" },
              ].map((metric) => (
                <div key={metric.label} className="min-w-0 px-4 py-5 sm:px-5">
                  <dt className="text-xs text-text-secondary">{metric.label}</dt>
                  <dd className="mt-2 font-mono text-[clamp(1.25rem,2.4vw,1.65rem)] font-semibold leading-tight tracking-tight tabular-nums text-foreground">{metric.value}</dd>
                  <div className="mt-4 h-px w-8 bg-accent/60" aria-hidden="true" />
                </div>
              ))}
            </dl>
            <p className="border-t border-border px-4 py-2.5 text-[10px] leading-relaxed text-text-muted sm:px-5">Example figures for layout preview only. Not live or verified transaction data.</p>
          </section>
          <div className="mt-8 rounded-lg border border-border bg-surface p-5 text-sm leading-6 text-text-secondary">Mainnet uses real assets. Payments are public and irreversible once confirmed. A payment request is not a funded claim link; no funds move until a payer approves a transaction.</div>
        </section>
        <section className="space-y-5 rounded-xl border border-border bg-surface p-5 sm:p-7">
          <h2 className="text-xl font-semibold">Payment</h2>
          <label className="block space-y-2 text-sm">Asset<select className={field} value={asset} disabled={inputLocked} onChange={e=>{setAsset(e.target.value as NativeAsset);setReview(false);setRequest("");}}><option value="SOL">SOL</option><option value="USDC">USDC</option></select></label>
          <label className="block space-y-2 text-sm">Amount<input className={field} inputMode="decimal" value={amount} maxLength={32} disabled={inputLocked} onChange={e=>{setAmount(e.target.value);setReview(false);setRequest("");}} placeholder="0.00"/></label>
          <label className="block space-y-2 text-sm">Recipient wallet<input className={field} value={recipient} maxLength={64} disabled={inputLocked} onChange={e=>{setRecipient(e.target.value);setReview(false);}} placeholder="Solana address" autoComplete="off" spellCheck={false}/></label>
          {error && <p role="alert" className="break-words text-sm text-red-400">{error}</p>}
          {review && !signature && <div className="space-y-3 rounded-md border border-border p-4 text-sm">
            <p>Send <strong>{amount} {asset}</strong> from:</p><p className="break-all font-mono text-xs">{publicKey?.toBase58()}</p>
            <p>To:</p><p className="break-all font-mono text-xs">{recipient.trim()}</p>
            <p className="text-text-secondary">Network fees apply. USDC may require the payer to fund the recipient token account. Check the full address and wallet approval.</p>
            <button type="button" className={button+" w-full"} disabled={busy || !signTransaction} onClick={()=>void pay()}>{busy?"Awaiting wallet / network…":"Approve in wallet"}</button>
            <button type="button" className="w-full rounded-md border border-border p-2" disabled={busy} onClick={()=>setReview(false)}>Cancel</button>
          </div>}
          {signature ? <div className="space-y-2 rounded-md border border-border p-4 text-sm">
            <p>{confirmed?"Confirmed on Solana mainnet.": "Submitted or awaiting confirmation. Do not retry until you verify its status."}</p>
            <a className="break-all text-accent" href={"https://explorer.solana.com/tx/"+signature} target="_blank" rel="noopener noreferrer">View transaction</a>
          </div> : !review && <button className={button+" w-full"} type="button" disabled={busy} onClick={startReview}>{connected?"Review payment":"Connect wallet"}</button>}
          {!signature && !review && <button type="button" className="w-full rounded-md border border-border p-3 text-sm" disabled={busy} onClick={createRequest}>Create request to my wallet</button>}
          {request && <div className="space-y-2 rounded-md border border-border p-4 text-sm"><p>Unfunded request link</p><input aria-label="Payment request URL" className={field} value={request} readOnly/><button type="button" className="text-accent" onClick={()=>void navigator.clipboard.writeText(request).then(()=>setCopied(true)).catch(()=>setError("Copy the URL manually."))}>{copied?"Copied":"Copy request link"}</button></div>}
        </section>
      </div>
    </main>
  );
}

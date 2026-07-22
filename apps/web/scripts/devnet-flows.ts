/**
 * End-to-end real-transaction flows against a live cluster (devnet by
 * default). Exercises create → claim → refund for SOL and an allowlisted SPL
 * token with real signatures, printing every transaction signature and the
 * observed fee/amount deltas.
 *
 * This is the automated, keypair-driven counterpart to manual Phantom/Backpack
 * testing (wallet extensions can't be driven headlessly). Run:
 *   RPC_URL=https://api.devnet.solana.com \
 *   GHOST_LINKS_PROGRAM_ID=<id> ADMIN_KEYPAIR=~/.config/solana/id.json \
 *   pnpm --filter @ghost-links/web exec tsx scripts/devnet-flows.ts
 */
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import bs58 from "bs58";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotent,
  createMint,
  getAccount,
  getAssociatedTokenAddressSync,
  getOrCreateAssociatedTokenAccount,
  mintTo,
} from "@solana/spl-token";
import { generateSecret, generateNonce } from "@ghost-links/shared";
import {
  buildClaimMessage,
  claimSolInstruction,
  claimSplInstruction,
  createSolClaimInstruction,
  createSplClaimInstruction,
  deriveBearerPubkey,
  deriveClaimPda,
  deriveConfigPda,
  ed25519VerifyInstruction,
  initializeConfigInstruction,
  refundSolInstruction,
  setSupportedMintInstruction,
  signClaimMessage,
} from "@ghost-links/sdk";

const RPC = process.env.RPC_URL ?? "https://api.devnet.solana.com";
const PROGRAM_ID = new PublicKey(process.env.GHOST_LINKS_PROGRAM_ID!);
const adminPath = process.env.ADMIN_KEYPAIR ?? join(homedir(), ".config", "solana", "id.json");
const admin = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(adminPath, "utf8"))));
const connection = new Connection(RPC, "confirmed");

const FEE_BPS = 25;
const log: Record<string, unknown> = { rpc: RPC, programId: PROGRAM_ID.toBase58() };

async function send(ixs: TransactionInstruction[], signers: Keypair[]): Promise<string> {
  const tx = new Transaction().add(...ixs);
  tx.feePayer = signers[0]!.publicKey;
  return sendAndConfirmTransaction(connection, tx, signers, { commitment: "confirmed" });
}
async function bal(pk: PublicKey): Promise<bigint> {
  return BigInt(await connection.getBalance(pk));
}

async function main(): Promise<void> {
  const genesisHash = bs58.decode(await connection.getGenesisHash());
  log.genesisHash = Buffer.from(genesisHash).toString("hex");
  log.admin = admin.publicKey.toBase58();
  log.adminBalanceSol = Number(await bal(admin.publicKey)) / LAMPORTS_PER_SOL;

  // ── config ────────────────────────────────────────────────────────────────
  const [configPda] = deriveConfigPda(PROGRAM_ID);
  if (!(await connection.getAccountInfo(configPda))) {
    log.initConfigSig = await send(
      [
        initializeConfigInstruction({
          programId: PROGRAM_ID,
          admin: admin.publicKey,
          feeRecipient: admin.publicKey,
          protocolFeeBps: FEE_BPS,
          minSolLamports: 1_000_000n,
          maxSolLamports: 100_000_000_000n,
          maxClaimLifetimeSeconds: 2_592_000n,
          genesisHash,
        }),
      ],
      [admin],
    );
  } else {
    log.initConfig = "already initialized";
  }

  // ── SOL create → claim ──────────────────────────────────────────────────────
  {
    const secret = generateSecret();
    const bearer = deriveBearerPubkey(secret);
    const nonce = generateNonce();
    const amount = 5_000_000n;
    const slot = await connection.getSlot("confirmed");
    const now = (await connection.getBlockTime(slot))!;
    const expiresAt = BigInt(now + 3600);
    const [pda] = deriveClaimPda(bearer, PROGRAM_ID);
    const createSig = await send(
      [
        createSolClaimInstruction({
          programId: PROGRAM_ID,
          bearerPubkey: bearer,
          nonce,
          amount,
          expiresAt,
          creator: admin.publicKey,
          feeRecipient: admin.publicKey,
        }),
      ],
      [admin],
    );
    const recipient = Keypair.generate().publicKey;
    const message = buildClaimMessage({
      genesisHash,
      programId: PROGRAM_ID,
      claimPda: pda,
      recipient,
      nonce,
      expiresAt,
    });
    const claimSig = await send(
      [
        ed25519VerifyInstruction({ bearerPubkey: bearer, message, signature: signClaimMessage(secret, message) }),
        claimSolInstruction({ programId: PROGRAM_ID, bearerPubkey: bearer, creator: admin.publicKey, recipient }),
      ],
      [admin],
    );
    log.solFlow = {
      claimPda: pda.toBase58(),
      createSig,
      claimSig,
      deliveredLamports: Number(await bal(recipient)),
      expectedLamports: Number(amount),
      accountClosed: (await connection.getAccountInfo(pda)) === null,
    };
  }

  // ── SOL create → refund (short expiry) ─────────────────────────────────────
  {
    const secret = generateSecret();
    const bearer = deriveBearerPubkey(secret);
    const nonce = generateNonce();
    const amount = 3_000_000n;
    const slot = await connection.getSlot("confirmed");
    const now = (await connection.getBlockTime(slot))!;
    const expiresAt = BigInt(now + 8);
    const [pda] = deriveClaimPda(bearer, PROGRAM_ID);
    const createSig = await send(
      [
        createSolClaimInstruction({
          programId: PROGRAM_ID,
          bearerPubkey: bearer,
          nonce,
          amount,
          expiresAt,
          creator: admin.publicKey,
          feeRecipient: admin.publicKey,
        }),
      ],
      [admin],
    );
    // wait past expiry
    for (let i = 0; i < 30; i++) {
      const s = await connection.getSlot("confirmed");
      if ((await connection.getBlockTime(s))! > Number(expiresAt)) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    const refundSig = await send(
      [refundSolInstruction({ programId: PROGRAM_ID, bearerPubkey: bearer, creator: admin.publicKey })],
      [admin],
    );
    log.solRefundFlow = {
      claimPda: pda.toBase58(),
      createSig,
      refundSig,
      accountClosed: (await connection.getAccountInfo(pda)) === null,
    };
  }

  // ── SPL create → claim ──────────────────────────────────────────────────────
  {
    const mint = await createMint(connection, admin, admin.publicKey, null, 6);
    await send(
      [setSupportedMintInstruction({ programId: PROGRAM_ID, admin: admin.publicKey, mint, enabled: true })],
      [admin],
    );
    const adminAta = await getOrCreateAssociatedTokenAccount(connection, admin, mint, admin.publicKey);
    await mintTo(connection, admin, mint, adminAta.address, admin, 1_000_000_000n);

    const secret = generateSecret();
    const bearer = deriveBearerPubkey(secret);
    const nonce = generateNonce();
    const amount = 10_000_000n;
    const slot = await connection.getSlot("confirmed");
    const now = (await connection.getBlockTime(slot))!;
    const expiresAt = BigInt(now + 3600);
    const [pda] = deriveClaimPda(bearer, PROGRAM_ID);
    const createSig = await send(
      [
        createSplClaimInstruction({
          programId: PROGRAM_ID,
          bearerPubkey: bearer,
          nonce,
          amount,
          expiresAt,
          creator: admin.publicKey,
          feeRecipient: admin.publicKey,
          mint,
          creatorTokenAccount: adminAta.address,
        }),
      ],
      [admin],
    );
    const recipient = Keypair.generate();
    const recipientAta = await createAssociatedTokenAccountIdempotent(connection, admin, mint, recipient.publicKey);
    const message = buildClaimMessage({
      genesisHash,
      programId: PROGRAM_ID,
      claimPda: pda,
      recipient: recipient.publicKey,
      nonce,
      expiresAt,
    });
    const claimSig = await send(
      [
        ed25519VerifyInstruction({ bearerPubkey: bearer, message, signature: signClaimMessage(secret, message) }),
        claimSplInstruction({
          programId: PROGRAM_ID,
          bearerPubkey: bearer,
          mint,
          recipientTokenAccount: recipientAta,
          creator: admin.publicKey,
        }),
      ],
      [admin],
    );
    log.splFlow = {
      mint: mint.toBase58(),
      claimPda: pda.toBase58(),
      createSig,
      claimSig,
      deliveredTokens: Number((await getAccount(connection, recipientAta)).amount),
      expectedTokens: Number(amount),
      escrowClosed:
        (await connection.getAccountInfo(getAssociatedTokenAddressSync(mint, pda, true))) === null,
    };
  }

  console.log(JSON.stringify(log, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

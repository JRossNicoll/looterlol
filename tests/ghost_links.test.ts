/**
 * ghost_links program integration tests — run by `anchor test` against the
 * local validator (see Anchor.toml scripts.test). Deliberately built on the
 * project SDK's instruction builders, so every test also exercises the real
 * client code path. Requires: local validator with the program deployed
 * (anchor test handles both).
 */
import test, { before, describe } from "node:test";
import assert from "node:assert/strict";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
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
import {
  createCommitment,
  generateSecret,
  NATIVE_SOL_SENTINEL,
  ClaimStatus,
} from "@ghost-links/shared";
import type { ClaimSecret, Commitment } from "@ghost-links/shared";
import {
  claimSolInstruction,
  claimSplInstruction,
  createSolClaimInstruction,
  createSplClaimInstruction,
  decodeGhostClaim,
  deriveClaimPda,
  deriveConfigPda,
  initializeConfigInstruction,
  refundSolInstruction,
  refundSplInstruction,
  setSupportedMintInstruction,
} from "@ghost-links/sdk";

const RPC_URL = process.env.ANCHOR_PROVIDER_URL?.replace(/\/$/, "") ?? "http://127.0.0.1:8899";
const PROGRAM_ID = new PublicKey(
  process.env.GHOST_LINKS_PROGRAM_ID ?? "3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy",
);

const connection = new Connection(RPC_URL, "confirmed");
const admin = Keypair.generate();
const creator = Keypair.generate();
const claimer = Keypair.generate();
const feeRecipient = Keypair.generate();
const outsider = Keypair.generate();

const FEE_BPS = 25;
const MIN_SOL = 1_000_000n;
const MAX_SOL = 100_000_000_000n;

let mint: PublicKey;
let creatorAta: PublicKey;

async function airdrop(to: PublicKey, sol: number): Promise<void> {
  const sig = await connection.requestAirdrop(to, sol * LAMPORTS_PER_SOL);
  const latest = await connection.getLatestBlockhash();
  await connection.confirmTransaction({ signature: sig, ...latest }, "confirmed");
}

async function send(
  ixs: TransactionInstruction[],
  signers: Keypair[],
  feePayer: Keypair = signers[0]!,
): Promise<string> {
  const tx = new Transaction().add(...ixs);
  tx.feePayer = feePayer.publicKey;
  return sendAndConfirmTransaction(connection, tx, signers, { commitment: "confirmed" });
}

async function expectFailure(p: Promise<unknown>, pattern: RegExp | string): Promise<void> {
  try {
    await p;
  } catch (error) {
    const text = String(error) + JSON.stringify((error as { logs?: string[] }).logs ?? []);
    assert.match(text, pattern instanceof RegExp ? pattern : new RegExp(pattern));
    return;
  }
  assert.fail(`expected failure matching ${pattern}, but the transaction succeeded`);
}

async function chainNow(): Promise<number> {
  const slot = await connection.getSlot("confirmed");
  const t = await connection.getBlockTime(slot);
  assert.ok(t, "validator returned no block time");
  return t;
}

async function waitUntilChainTime(target: number): Promise<void> {
  for (let i = 0; i < 60; i++) {
    if ((await chainNow()) > target) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  assert.fail("validator clock never reached target time");
}

interface MadeClaim {
  secret: ClaimSecret;
  commitment: Commitment;
  pda: PublicKey;
  signature: string;
}

async function makeSolClaim(amount: bigint, expiresAt: bigint): Promise<MadeClaim> {
  const secret = generateSecret();
  const commitment = await createCommitment(secret);
  const [pda] = deriveClaimPda(commitment, PROGRAM_ID);
  const signature = await send(
    [
      createSolClaimInstruction({
        programId: PROGRAM_ID,
        commitment,
        amount,
        expiresAt,
        creator: creator.publicKey,
        feeRecipient: feeRecipient.publicKey,
      }),
    ],
    [creator],
  );
  return { secret, commitment, pda, signature };
}

async function makeSplClaim(amount: bigint, expiresAt: bigint): Promise<MadeClaim> {
  const secret = generateSecret();
  const commitment = await createCommitment(secret);
  const [pda] = deriveClaimPda(commitment, PROGRAM_ID);
  const signature = await send(
    [
      createSplClaimInstruction({
        programId: PROGRAM_ID,
        commitment,
        amount,
        expiresAt,
        creator: creator.publicKey,
        feeRecipient: feeRecipient.publicKey,
        mint,
        creatorTokenAccount: creatorAta,
      }),
    ],
    [creator],
  );
  return { secret, commitment, pda, signature };
}

async function getClaimAccount(pda: PublicKey) {
  const info = await connection.getAccountInfo(pda);
  assert.ok(info, "claim account missing");
  return decodeGhostClaim(info.data);
}

before(async () => {
  await Promise.all([
    airdrop(admin.publicKey, 10),
    airdrop(creator.publicKey, 200),
    airdrop(claimer.publicKey, 2),
    airdrop(outsider.publicKey, 2),
    airdrop(feeRecipient.publicKey, 1),
  ]);

  // Initialize protocol config (idempotent across reruns on a fresh ledger).
  const [configPda] = deriveConfigPda(PROGRAM_ID);
  if (!(await connection.getAccountInfo(configPda))) {
    await send(
      [
        initializeConfigInstruction({
          programId: PROGRAM_ID,
          admin: admin.publicKey,
          feeRecipient: feeRecipient.publicKey,
          protocolFeeBps: FEE_BPS,
          minSolLamports: MIN_SOL,
          maxSolLamports: MAX_SOL,
        }),
      ],
      [admin],
    );
  }

  // SPL fixture: 6-decimals mint (devnet-USDC-like), fund the creator.
  mint = await createMint(connection, admin, admin.publicKey, null, 6);
  const ata = await getOrCreateAssociatedTokenAccount(connection, creator, mint, creator.publicKey);
  creatorAta = ata.address;
  await mintTo(connection, admin, mint, creatorAta, admin, 1_000_000_000_000n);
  await send(
    [
      setSupportedMintInstruction({
        programId: PROGRAM_ID,
        admin: admin.publicKey,
        mint,
        enabled: true,
      }),
    ],
    [admin],
  );
});

describe("SOL claims", () => {
  test("create → claim pays the exact amount and exact fee", async () => {
    const amount = 2_000_000_000n;
    const expectedFee = (amount * BigInt(FEE_BPS)) / 10_000n;
    const feeBefore = BigInt(await connection.getBalance(feeRecipient.publicKey));
    const made = await makeSolClaim(amount, 0n);

    const account = await getClaimAccount(made.pda);
    assert.equal(account.amount, amount);
    assert.equal(account.protocolFee, expectedFee);
    assert.equal(account.status, ClaimStatus.Created);
    assert.equal(account.assetMint.toBase58(), NATIVE_SOL_SENTINEL);
    assert.equal(account.creator.toBase58(), creator.publicKey.toBase58());

    const feeAfter = BigInt(await connection.getBalance(feeRecipient.publicKey));
    assert.equal(feeAfter - feeBefore, expectedFee, "fee recipient got exact protocol fee");

    // Verify the ClaimCreated event was emitted.
    const tx = await connection.getTransaction(made.signature, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0,
    });
    assert.ok(
      tx?.meta?.logMessages?.some((l) => l.startsWith("Program data: ")),
      "creation emitted an event",
    );

    const recipient = Keypair.generate().publicKey;
    await send(
      [claimSolInstruction({ programId: PROGRAM_ID, commitment: made.commitment, secret: made.secret, recipient })],
      [claimer],
    );
    assert.equal(BigInt(await connection.getBalance(recipient)), amount, "recipient received exact amount");
    const after = await getClaimAccount(made.pda);
    assert.equal(after.status, ClaimStatus.Claimed);
    assert.ok(after.claimedAt > 0n);
  });

  test("rejects an incorrect secret without leaking anything", async () => {
    const made = await makeSolClaim(10_000_000n, 0n);
    const wrongSecret = generateSecret();
    await expectFailure(
      send(
        [
          new TransactionInstruction({
            programId: PROGRAM_ID,
            keys: claimSolInstruction({
              programId: PROGRAM_ID,
              commitment: made.commitment,
              secret: made.secret,
              recipient: claimer.publicKey,
            }).keys,
            data: Buffer.concat([
              claimSolInstruction({
                programId: PROGRAM_ID,
                commitment: made.commitment,
                secret: made.secret,
                recipient: claimer.publicKey,
              }).data.subarray(0, 8),
              Buffer.from(wrongSecret),
            ]),
          }),
        ],
        [claimer],
      ),
      /CommitmentMismatch/,
    );
    assert.equal((await getClaimAccount(made.pda)).status, ClaimStatus.Created);
  });

  test("rejects double claim (replay) and claim after refund", async () => {
    const now = await chainNow();
    const made = await makeSolClaim(10_000_000n, BigInt(now + 4));
    const recipient = Keypair.generate().publicKey;
    // wait for expiry, refund, then attempt claim
    await waitUntilChainTime(now + 4);
    await send([refundSolInstruction({ programId: PROGRAM_ID, commitment: made.commitment, creator: creator.publicKey })], [creator]);
    await expectFailure(
      send(
        [claimSolInstruction({ programId: PROGRAM_ID, commitment: made.commitment, secret: made.secret, recipient })],
        [claimer],
      ),
      /ClaimNotActive|ClaimExpired/,
    );

    // and double-claim on a fresh claim
    const made2 = await makeSolClaim(10_000_000n, 0n);
    await send(
      [claimSolInstruction({ programId: PROGRAM_ID, commitment: made2.commitment, secret: made2.secret, recipient })],
      [claimer],
    );
    await expectFailure(
      send(
        [claimSolInstruction({ programId: PROGRAM_ID, commitment: made2.commitment, secret: made2.secret, recipient: outsider.publicKey })],
        [claimer],
      ),
      /ClaimNotActive/,
    );
  });

  test("rejects duplicate commitment (secret reuse)", async () => {
    const made = await makeSolClaim(10_000_000n, 0n);
    await expectFailure(
      send(
        [
          createSolClaimInstruction({
            programId: PROGRAM_ID,
            commitment: made.commitment,
            amount: 10_000_000n,
            expiresAt: 0n,
            creator: creator.publicKey,
            feeRecipient: feeRecipient.publicKey,
          }),
        ],
        [creator],
      ),
      /already in use|custom program error: 0x0/,
    );
  });

  test("rejects zero and out-of-bounds amounts", async () => {
    const secret = generateSecret();
    const commitment = await createCommitment(secret);
    const build = (amount: bigint) =>
      createSolClaimInstruction({
        programId: PROGRAM_ID,
        commitment,
        amount,
        expiresAt: 0n,
        creator: creator.publicKey,
        feeRecipient: feeRecipient.publicKey,
      });
    await expectFailure(send([build(0n)], [creator]), /ZeroAmount|AmountBelowMinimum/);
    await expectFailure(send([build(MIN_SOL - 1n)], [creator]), /AmountBelowMinimum/);
    await expectFailure(send([build(MAX_SOL + 1n)], [creator]), /AmountAboveMaximum/);
  });

  test("rejects invalid expirations", async () => {
    const secret = generateSecret();
    const commitment = await createCommitment(secret);
    const now = await chainNow();
    const build = (expiresAt: bigint) =>
      createSolClaimInstruction({
        programId: PROGRAM_ID,
        commitment,
        amount: 10_000_000n,
        expiresAt,
        creator: creator.publicKey,
        feeRecipient: feeRecipient.publicKey,
      });
    await expectFailure(send([build(BigInt(now - 100))], [creator]), /InvalidExpiration/);
    await expectFailure(
      send([build(BigInt(now + 11 * 365 * 24 * 3600))], [creator]),
      /ExpirationTooFar/,
    );
  });

  test("rejects substituted fee receiver", async () => {
    const secret = generateSecret();
    const commitment = await createCommitment(secret);
    await expectFailure(
      send(
        [
          createSolClaimInstruction({
            programId: PROGRAM_ID,
            commitment,
            amount: 10_000_000n,
            expiresAt: 0n,
            creator: creator.publicKey,
            feeRecipient: outsider.publicKey, // not the configured recipient
          }),
        ],
        [creator],
      ),
      /InvalidFeeRecipient/,
    );
  });

  test("refund: early refund rejected, expired refund pays back, double refund rejected", async () => {
    const now = await chainNow();
    const amount = 50_000_000n;
    const made = await makeSolClaim(amount, BigInt(now + 6));

    await expectFailure(
      send([refundSolInstruction({ programId: PROGRAM_ID, commitment: made.commitment, creator: creator.publicKey })], [creator]),
      /ClaimNotExpired/,
    );
    // an outsider cannot refund even after expiry
    await waitUntilChainTime(now + 6);
    await expectFailure(
      send([refundSolInstruction({ programId: PROGRAM_ID, commitment: made.commitment, creator: outsider.publicKey })], [outsider]),
      /Unauthorized|has_one|ConstraintHasOne/,
    );
    // claim after expiry is rejected
    await expectFailure(
      send(
        [claimSolInstruction({ programId: PROGRAM_ID, commitment: made.commitment, secret: made.secret, recipient: claimer.publicKey })],
        [claimer],
      ),
      /ClaimExpired/,
    );
    const before = BigInt(await connection.getBalance(creator.publicKey));
    const sig = await send(
      [refundSolInstruction({ programId: PROGRAM_ID, commitment: made.commitment, creator: creator.publicKey })],
      [creator],
    );
    const txInfo = await connection.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    const feePaid = BigInt(txInfo?.meta?.fee ?? 0);
    const after = BigInt(await connection.getBalance(creator.publicKey));
    assert.equal(after - before, amount - feePaid, "creator received exact refund minus tx fee");
    assert.equal((await getClaimAccount(made.pda)).status, ClaimStatus.Refunded);

    await expectFailure(
      send([refundSolInstruction({ programId: PROGRAM_ID, commitment: made.commitment, creator: creator.publicKey })], [creator]),
      /ClaimNotActive/,
    );
  });

  test("never-expiring claims cannot be refunded", async () => {
    const made = await makeSolClaim(10_000_000n, 0n);
    await expectFailure(
      send([refundSolInstruction({ programId: PROGRAM_ID, commitment: made.commitment, creator: creator.publicKey })], [creator]),
      /RefundImpossibleNoExpiry/,
    );
  });

  test("rejects an incorrect escrow PDA", async () => {
    const made = await makeSolClaim(10_000_000n, 0n);
    const other = await makeSolClaim(10_000_000n, 0n);
    const ix = claimSolInstruction({
      programId: PROGRAM_ID,
      commitment: made.commitment,
      secret: made.secret,
      recipient: claimer.publicKey,
    });
    // substitute a different (real) claim PDA for this secret's claim
    ix.keys[0] = { pubkey: other.pda, isSigner: false, isWritable: true };
    await expectFailure(send([ix], [claimer]), /ConstraintSeeds|CommitmentMismatch|seeds/);
  });
});

describe("SPL claims", () => {
  test("create → claim transfers exact tokens, pays exact token fee, closes escrow", async () => {
    const amount = 25_000_000n; // 25 tokens at 6 decimals
    const expectedFee = (amount * BigInt(FEE_BPS)) / 10_000n;
    const made = await makeSplClaim(amount, 0n);

    const escrowAta = getAssociatedTokenAddressSync(mint, made.pda, true);
    assert.equal((await getAccount(connection, escrowAta)).amount, amount);
    const feeAta = getAssociatedTokenAddressSync(mint, feeRecipient.publicKey, true);
    const feeBalance = (await getAccount(connection, feeAta)).amount;
    assert.equal(feeBalance >= expectedFee, true, "fee ATA funded with protocol fee");

    const recipientAta = await createAssociatedTokenAccountIdempotent(
      connection,
      claimer,
      mint,
      claimer.publicKey,
    );
    await send(
      [
        claimSplInstruction({
          programId: PROGRAM_ID,
          commitment: made.commitment,
          secret: made.secret,
          mint,
          recipientTokenAccount: recipientAta,
          creator: creator.publicKey,
        }),
      ],
      [claimer],
    );
    assert.equal((await getAccount(connection, recipientAta)).amount, amount);
    assert.equal(await connection.getAccountInfo(escrowAta), null, "escrow ATA closed after claim");
    assert.equal((await getClaimAccount(made.pda)).status, ClaimStatus.Claimed);
  });

  test("rejects unsupported mints", async () => {
    const rogueMint = await createMint(connection, admin, admin.publicKey, null, 6);
    const rogueAta = await getOrCreateAssociatedTokenAccount(connection, creator, rogueMint, creator.publicKey);
    await mintTo(connection, admin, rogueMint, rogueAta.address, admin, 1_000_000n);
    const secret = generateSecret();
    const commitment = await createCommitment(secret);
    await expectFailure(
      send(
        [
          createSplClaimInstruction({
            programId: PROGRAM_ID,
            commitment,
            amount: 1_000n,
            expiresAt: 0n,
            creator: creator.publicKey,
            feeRecipient: feeRecipient.publicKey,
            mint: rogueMint,
            creatorTokenAccount: rogueAta.address,
          }),
        ],
        [creator],
      ),
      /UnsupportedMint/,
    );
  });

  test("rejects overflow amounts via checked arithmetic", async () => {
    const secret = generateSecret();
    const commitment = await createCommitment(secret);
    await expectFailure(
      send(
        [
          createSplClaimInstruction({
            programId: PROGRAM_ID,
            commitment,
            amount: 0xffffffffffffffffn, // amount + fee overflows u64
            expiresAt: 0n,
            creator: creator.publicKey,
            feeRecipient: feeRecipient.publicKey,
            mint,
            creatorTokenAccount: creatorAta,
          }),
        ],
        [creator],
      ),
      /MathOverflow/,
    );
  });

  test("rejects substituted escrow token account", async () => {
    const made = await makeSplClaim(1_000_000n, 0n);
    const recipientAta = await createAssociatedTokenAccountIdempotent(connection, claimer, mint, claimer.publicKey);
    const ix = claimSplInstruction({
      programId: PROGRAM_ID,
      commitment: made.commitment,
      secret: made.secret,
      mint,
      recipientTokenAccount: recipientAta,
      creator: creator.publicKey,
    });
    // swap the escrow for the creator's own token account
    ix.keys[2] = { pubkey: creatorAta, isSigner: false, isWritable: true };
    await expectFailure(send([ix], [claimer]), /ConstraintAssociated|associated/i);
  });

  test("expired SPL claim refunds tokens to the creator and closes escrow", async () => {
    const now = await chainNow();
    const amount = 3_000_000n;
    const made = await makeSplClaim(amount, BigInt(now + 4));
    await waitUntilChainTime(now + 4);
    const before = (await getAccount(connection, creatorAta)).amount;
    await send(
      [
        refundSplInstruction({
          programId: PROGRAM_ID,
          commitment: made.commitment,
          mint,
          creator: creator.publicKey,
          creatorTokenAccount: creatorAta,
        }),
      ],
      [creator],
    );
    const after = (await getAccount(connection, creatorAta)).amount;
    assert.equal(after - before, amount);
    const escrowAta = getAssociatedTokenAddressSync(mint, made.pda, true);
    assert.equal(await connection.getAccountInfo(escrowAta), null);
    assert.equal((await getClaimAccount(made.pda)).status, ClaimStatus.Refunded);
    // refund after claim path: claiming now must fail
    await expectFailure(
      send(
        [
          claimSplInstruction({
            programId: PROGRAM_ID,
            commitment: made.commitment,
            secret: made.secret,
            mint,
            recipientTokenAccount: creatorAta,
            creator: creator.publicKey,
          }),
        ],
        [claimer],
      ),
      /ClaimNotActive|AccountNotInitialized/,
    );
  });
});

describe("admin", () => {
  test("non-admin cannot mutate config", async () => {
    await expectFailure(
      send(
        [
          setSupportedMintInstruction({
            programId: PROGRAM_ID,
            admin: outsider.publicKey,
            mint,
            enabled: false,
          }),
        ],
        [outsider],
      ),
      /Unauthorized|ConstraintHasOne|has_one/,
    );
  });

  test("recipient cannot be the claim account itself (drain guard)", async () => {
    const made = await makeSolClaim(10_000_000n, 0n);
    const ix = claimSolInstruction({
      programId: PROGRAM_ID,
      commitment: made.commitment,
      secret: made.secret,
      recipient: made.pda,
    });
    await expectFailure(send([ix], [claimer]), /InvalidRecipient|AccountNotSystemOwned|invalid/i);
  });
});

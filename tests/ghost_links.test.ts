/**
 * ghost_links program integration tests — run by `anchor test` against the
 * local validator. Built on the project SDK's builders so every test also
 * exercises the real client code path.
 */
import test, { before, describe } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import bs58 from "bs58";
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
import { generateSecret, generateNonce } from "@ghost-links/shared";
import type { ClaimMessage, ClaimSecret } from "@ghost-links/shared";
import {
  buildClaimMessage,
  claimSolInstruction,
  claimSplInstruction,
  createSolClaimInstruction,
  createSplClaimInstruction,
  decodeGhostClaim,
  deriveBearerPubkey,
  deriveClaimPda,
  deriveConfigPda,
  ed25519VerifyInstruction,
  initializeConfigInstruction,
  refundSolInstruction,
  refundSplInstruction,
  setSupportedMintInstruction,
  signClaimMessage,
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
const MAX_LIFETIME = 2_592_000n; // 30 days

let genesisHash: Uint8Array;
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
  for (let i = 0; i < 90; i++) {
    if ((await chainNow()) > target) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  assert.fail("validator clock never reached target time");
}

interface MadeClaim {
  secret: ClaimSecret;
  bearer: PublicKey;
  nonce: bigint;
  expiresAt: bigint;
  pda: PublicKey;
  signature: string;
}

async function makeSolClaim(
  amount: bigint,
  lifetimeSeconds: number,
  opts: { nonce?: bigint } = {},
): Promise<MadeClaim> {
  const secret = generateSecret();
  const bearer = deriveBearerPubkey(secret);
  const nonce = opts.nonce ?? generateNonce();
  const expiresAt = BigInt((await chainNow()) + lifetimeSeconds);
  const [pda] = deriveClaimPda(bearer, PROGRAM_ID);
  const signature = await send(
    [
      createSolClaimInstruction({
        programId: PROGRAM_ID,
        bearerPubkey: bearer,
        nonce,
        amount,
        expiresAt,
        creator: creator.publicKey,
        feeRecipient: feeRecipient.publicKey,
      }),
    ],
    [creator],
  );
  return { secret, bearer, nonce, expiresAt, pda, signature };
}

async function makeSplClaim(amount: bigint, lifetimeSeconds: number): Promise<MadeClaim> {
  const secret = generateSecret();
  const bearer = deriveBearerPubkey(secret);
  const nonce = generateNonce();
  const expiresAt = BigInt((await chainNow()) + lifetimeSeconds);
  const [pda] = deriveClaimPda(bearer, PROGRAM_ID);
  const signature = await send(
    [
      createSplClaimInstruction({
        programId: PROGRAM_ID,
        bearerPubkey: bearer,
        nonce,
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
  return { secret, bearer, nonce, expiresAt, pda, signature };
}

function authMessage(made: MadeClaim, recipient: PublicKey): ClaimMessage {
  return buildClaimMessage({
    genesisHash,
    programId: PROGRAM_ID,
    claimPda: made.pda,
    recipient,
    nonce: made.nonce,
    expiresAt: made.expiresAt,
  });
}

/** The canonical [ed25519 verify, claim_sol] pair. */
function solClaimIxs(made: MadeClaim, recipient: PublicKey): TransactionInstruction[] {
  const message = authMessage(made, recipient);
  return [
    ed25519VerifyInstruction({
      bearerPubkey: made.bearer,
      message,
      signature: signClaimMessage(made.secret, message),
    }),
    claimSolInstruction({
      programId: PROGRAM_ID,
      bearerPubkey: made.bearer,
      creator: creator.publicKey,
      recipient,
    }),
  ];
}

async function getClaimAccount(pda: PublicKey) {
  const info = await connection.getAccountInfo(pda);
  assert.ok(info, "claim account missing");
  return decodeGhostClaim(info.data);
}

before(async () => {
  await Promise.all([
    airdrop(admin.publicKey, 10),
    airdrop(creator.publicKey, 500),
    airdrop(claimer.publicKey, 2),
    airdrop(outsider.publicKey, 2),
    airdrop(feeRecipient.publicKey, 1),
  ]);
  genesisHash = bs58.decode(await connection.getGenesisHash());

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
          maxClaimLifetimeSeconds: MAX_LIFETIME,
          genesisHash,
        }),
      ],
      [admin],
    );
  }

  mint = await createMint(connection, admin, admin.publicKey, null, 6);
  const ata = await getOrCreateAssociatedTokenAccount(connection, creator, mint, creator.publicKey);
  creatorAta = ata.address;
  await mintTo(connection, admin, mint, creatorAta, admin, 1_000_000_000_000n);
  await send(
    [setSupportedMintInstruction({ programId: PROGRAM_ID, admin: admin.publicKey, mint, enabled: true })],
    [admin],
  );
});

describe("SOL create/claim/refund happy paths", () => {
  test("create → claim pays exact amount + fee, closes account, rent to creator", async () => {
    const amount = 2_000_000_000n;
    const expectedFee = (amount * BigInt(FEE_BPS)) / 10_000n;
    const feeBefore = BigInt(await connection.getBalance(feeRecipient.publicKey));
    const made = await makeSolClaim(amount, 3600);

    const account = await getClaimAccount(made.pda);
    assert.equal(account.amount, amount);
    assert.equal(account.protocolFee, expectedFee);
    assert.equal(account.bearerPubkey.toBase58(), made.bearer.toBase58());
    assert.equal(account.nonce, made.nonce);
    const rentLamports = BigInt(
      (await connection.getAccountInfo(made.pda))!.lamports,
    ) - amount;
    assert.ok(rentLamports > 0n, "claim account holds rent + amount");

    const feeAfter = BigInt(await connection.getBalance(feeRecipient.publicKey));
    assert.equal(feeAfter - feeBefore, expectedFee, "exact protocol fee");

    // event emitted on create
    const createTx = await connection.getTransaction(made.signature, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0,
    });
    assert.ok(createTx?.meta?.logMessages?.some((l) => l.startsWith("Program data: ")));

    const recipient = Keypair.generate().publicKey;
    const creatorBefore = BigInt(await connection.getBalance(creator.publicKey));
    await send(solClaimIxs(made, recipient), [claimer]);

    assert.equal(BigInt(await connection.getBalance(recipient)), amount, "exact delivery");
    // settlement CLOSES the claim account; rent returns to the creator
    assert.equal(await connection.getAccountInfo(made.pda), null, "claim account closed");
    const creatorAfter = BigInt(await connection.getBalance(creator.publicKey));
    assert.equal(creatorAfter - creatorBefore, rentLamports, "rent refunded to creator");
  });

  test("expired claim refunds amount + rent to creator; funds are never trapped", async () => {
    const amount = 50_000_000n;
    const made = await makeSolClaim(amount, 4);
    const rentPlusAmount = BigInt((await connection.getAccountInfo(made.pda))!.lamports);

    await expectFailure(
      send(
        [refundSolInstruction({ programId: PROGRAM_ID, bearerPubkey: made.bearer, creator: creator.publicKey })],
        [creator],
      ),
      /ClaimNotExpired/,
    );
    await waitUntilChainTime(Number(made.expiresAt));

    // outsider cannot refund even after expiry
    await expectFailure(
      send(
        [refundSolInstruction({ programId: PROGRAM_ID, bearerPubkey: made.bearer, creator: outsider.publicKey })],
        [outsider],
      ),
      /Unauthorized|ConstraintHasOne|has_one/,
    );
    // claim after expiry rejected — even with a perfectly valid signature
    await expectFailure(send(solClaimIxs(made, claimer.publicKey), [claimer]), /ClaimExpired/);

    const before = BigInt(await connection.getBalance(creator.publicKey));
    const sig = await send(
      [refundSolInstruction({ programId: PROGRAM_ID, bearerPubkey: made.bearer, creator: creator.publicKey })],
      [creator],
    );
    const txInfo = await connection.getTransaction(sig, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0,
    });
    const feePaid = BigInt(txInfo?.meta?.fee ?? 0);
    const after = BigInt(await connection.getBalance(creator.publicKey));
    assert.equal(after - before, rentPlusAmount - feePaid, "amount + rent both returned");
    assert.equal(await connection.getAccountInfo(made.pda), null, "claim account closed");

    // double refund: account is gone
    await expectFailure(
      send(
        [refundSolInstruction({ programId: PROGRAM_ID, bearerPubkey: made.bearer, creator: creator.publicKey })],
        [creator],
      ),
      /AccountNotInitialized|AccountOwnedByWrongProgram|could not find account/i,
    );
  });
});

describe("signature authorization attacks", () => {
  test("recipient substitution: signature for A cannot deliver to B", async () => {
    const made = await makeSolClaim(10_000_000n, 3600);
    const [ed] = solClaimIxs(made, claimer.publicKey); // signed for claimer
    const claimToOutsider = claimSolInstruction({
      programId: PROGRAM_ID,
      bearerPubkey: made.bearer,
      creator: creator.publicKey,
      recipient: outsider.publicKey, // delivery target swapped
    });
    await expectFailure(send([ed!, claimToOutsider], [outsider]), /AuthorizationMessageMismatch/);
    assert.ok(await connection.getAccountInfo(made.pda), "claim untouched");
  });

  test("claim-PDA substitution: authorization for claim A cannot settle claim B", async () => {
    const a = await makeSolClaim(10_000_000n, 3600);
    const b = await makeSolClaim(10_000_000n, 3600);
    const [edForA] = solClaimIxs(a, claimer.publicKey);
    const claimB = claimSolInstruction({
      programId: PROGRAM_ID,
      bearerPubkey: b.bearer,
      creator: creator.publicKey,
      recipient: claimer.publicKey,
    });
    await expectFailure(send([edForA!, claimB], [claimer]), /BearerKeyMismatch/);
  });

  test("cross-program/cross-network replay: message with foreign program id or genesis fails", async () => {
    const made = await makeSolClaim(10_000_000n, 3600);
    for (const tamper of [
      { programId: Keypair.generate().publicKey }, // foreign program deployment
      { genesisHash: createHash("sha256").update("other-cluster").digest() }, // foreign network
    ]) {
      const message = buildClaimMessage({
        genesisHash,
        programId: PROGRAM_ID,
        claimPda: made.pda,
        recipient: claimer.publicKey,
        nonce: made.nonce,
        expiresAt: made.expiresAt,
        ...tamper,
      });
      const ed = ed25519VerifyInstruction({
        bearerPubkey: made.bearer,
        message,
        signature: signClaimMessage(made.secret, message),
      });
      const claim = claimSolInstruction({
        programId: PROGRAM_ID,
        bearerPubkey: made.bearer,
        creator: creator.publicKey,
        recipient: claimer.publicKey,
      });
      await expectFailure(send([ed, claim], [claimer]), /AuthorizationMessageMismatch/);
    }
  });

  test("altered message fields (nonce, expiry) are rejected", async () => {
    const made = await makeSolClaim(10_000_000n, 3600);
    for (const tamper of [{ nonce: made.nonce + 1n }, { expiresAt: made.expiresAt + 1n }]) {
      const message = buildClaimMessage({
        genesisHash,
        programId: PROGRAM_ID,
        claimPda: made.pda,
        recipient: claimer.publicKey,
        nonce: made.nonce,
        expiresAt: made.expiresAt,
        ...tamper,
      });
      const ed = ed25519VerifyInstruction({
        bearerPubkey: made.bearer,
        message,
        signature: signClaimMessage(made.secret, message),
      });
      const claim = claimSolInstruction({
        programId: PROGRAM_ID,
        bearerPubkey: made.bearer,
        creator: creator.publicKey,
        recipient: claimer.publicKey,
      });
      await expectFailure(send([ed, claim], [claimer]), /AuthorizationMessageMismatch/);
    }
  });

  test("incorrect public key: valid signature by the wrong key is rejected", async () => {
    const made = await makeSolClaim(10_000_000n, 3600);
    const wrongSeed = generateSecret();
    const message = authMessage(made, claimer.publicKey);
    const ed = ed25519VerifyInstruction({
      bearerPubkey: deriveBearerPubkey(wrongSeed), // not the claim's bearer
      message,
      signature: signClaimMessage(wrongSeed, message),
    });
    const claim = claimSolInstruction({
      programId: PROGRAM_ID,
      bearerPubkey: made.bearer,
      creator: creator.publicKey,
      recipient: claimer.publicKey,
    });
    await expectFailure(send([ed, claim], [claimer]), /BearerKeyMismatch/);
  });

  test("cryptographically invalid signature fails at the precompile", async () => {
    const made = await makeSolClaim(10_000_000n, 3600);
    const message = authMessage(made, claimer.publicKey);
    const ed = ed25519VerifyInstruction({
      bearerPubkey: made.bearer,
      message,
      signature: new Uint8Array(64), // garbage
    });
    const claim = claimSolInstruction({
      programId: PROGRAM_ID,
      bearerPubkey: made.bearer,
      creator: creator.publicKey,
      recipient: claimer.publicKey,
    });
    // The native ed25519 program rejects the bad signature at instruction 0,
    // failing the whole transaction (custom program error 0x2).
    await expectFailure(
      send([ed, claim], [claimer]),
      /Instruction 0|custom program error: 0x2|precompile|signature|invalid/i,
    );
  });

  test("missing verification instruction", async () => {
    const made = await makeSolClaim(10_000_000n, 3600);
    const claim = claimSolInstruction({
      programId: PROGRAM_ID,
      bearerPubkey: made.bearer,
      creator: creator.publicKey,
      recipient: claimer.publicKey,
    });
    await expectFailure(send([claim], [claimer]), /MissingSignatureVerification/);
  });

  test("fake verification instruction (foreign program in the ed25519 slot)", async () => {
    const made = await makeSolClaim(10_000_000n, 3600);
    const fake = SystemProgram.transfer({
      fromPubkey: claimer.publicKey,
      toPubkey: claimer.publicKey,
      lamports: 0,
    });
    const claim = claimSolInstruction({
      programId: PROGRAM_ID,
      bearerPubkey: made.bearer,
      creator: creator.publicKey,
      recipient: claimer.publicKey,
    });
    await expectFailure(send([fake, claim], [claimer]), /MissingSignatureVerification/);
  });

  test("incorrect instructions sysvar account is rejected", async () => {
    const made = await makeSolClaim(10_000_000n, 3600);
    const [ed] = solClaimIxs(made, claimer.publicKey);
    const claim = claimSolInstruction({
      programId: PROGRAM_ID,
      bearerPubkey: made.bearer,
      creator: creator.publicKey,
      recipient: claimer.publicKey,
    });
    // substitute an arbitrary account for the instructions sysvar
    claim.keys[4] = { pubkey: outsider.publicKey, isSigner: false, isWritable: false };
    await expectFailure(
      send([ed!, claim], [claimer]),
      /MalformedSignatureVerification|ConstraintAddress|address constraint/i,
    );
  });

  test("signature replay: settled claim cannot be claimed again; recreated claim needs a fresh signature", async () => {
    const made = await makeSolClaim(10_000_000n, 3600);
    const recipient = Keypair.generate().publicKey;
    const ixs = solClaimIxs(made, recipient);
    await send(ixs, [claimer]);
    // double claim / replay of the exact same pair: account is closed
    await expectFailure(
      send(ixs, [claimer]),
      /AccountNotInitialized|AccountOwnedByWrongProgram|could not find account/i,
    );

    // re-create a claim at the SAME PDA (same bearer key, new nonce)
    const nonce2 = generateNonce();
    const expiresAt2 = BigInt((await chainNow()) + 3600);
    await send(
      [
        createSolClaimInstruction({
          programId: PROGRAM_ID,
          bearerPubkey: made.bearer,
          nonce: nonce2,
          amount: 10_000_000n,
          expiresAt: expiresAt2,
          creator: creator.publicKey,
          feeRecipient: feeRecipient.publicKey,
        }),
      ],
      [creator],
    );
    // the OLD signature (old nonce/expiry) must not settle the new claim
    await expectFailure(send(solClaimIxs(made, recipient), [claimer]), /AuthorizationMessageMismatch/);
    // a fresh signature over the new nonce works
    const fresh: MadeClaim = { ...made, nonce: nonce2, expiresAt: expiresAt2 };
    await send(solClaimIxs(fresh, recipient), [claimer]);
    assert.equal(await connection.getAccountInfo(made.pda), null);
  });
});

describe("creation validation", () => {
  test("zero expiry, past expiry, and beyond-maximum expiry are rejected", async () => {
    const secret = generateSecret();
    const bearer = deriveBearerPubkey(secret);
    const now = await chainNow();
    const build = (expiresAt: bigint) =>
      createSolClaimInstruction({
        programId: PROGRAM_ID,
        bearerPubkey: bearer,
        nonce: generateNonce(),
        amount: 10_000_000n,
        expiresAt,
        creator: creator.publicKey,
        feeRecipient: feeRecipient.publicKey,
      });
    await expectFailure(send([build(0n)], [creator]), /InvalidExpiration/);
    await expectFailure(send([build(BigInt(now - 100))], [creator]), /InvalidExpiration/);
    await expectFailure(
      send([build(BigInt(now) + MAX_LIFETIME + 120n)], [creator]),
      /ExpiryTooLong/,
    );
  });

  test("zero amounts, bounds, zero nonce, and bad bearer keys are rejected", async () => {
    const now = BigInt(await chainNow()) + 3600n;
    const build = (over: Partial<Parameters<typeof createSolClaimInstruction>[0]>) =>
      createSolClaimInstruction({
        programId: PROGRAM_ID,
        bearerPubkey: deriveBearerPubkey(generateSecret()),
        nonce: generateNonce(),
        amount: 10_000_000n,
        expiresAt: now,
        creator: creator.publicKey,
        feeRecipient: feeRecipient.publicKey,
        ...over,
      });
    await expectFailure(send([build({ amount: 0n })], [creator]), /ZeroAmount|AmountBelowMinimum/);
    await expectFailure(send([build({ amount: MIN_SOL - 1n })], [creator]), /AmountBelowMinimum/);
    await expectFailure(send([build({ amount: MAX_SOL + 1n })], [creator]), /AmountAboveMaximum/);
    await expectFailure(send([build({ nonce: 0n })], [creator]), /InvalidNonce/);
    await expectFailure(
      send([build({ bearerPubkey: creator.publicKey })], [creator]),
      /InvalidBearerKey/,
    );
  });

  test("duplicate live bearer key (PDA collision) is rejected", async () => {
    const made = await makeSolClaim(10_000_000n, 3600);
    await expectFailure(
      send(
        [
          createSolClaimInstruction({
            programId: PROGRAM_ID,
            bearerPubkey: made.bearer,
            nonce: generateNonce(),
            amount: 10_000_000n,
            expiresAt: made.expiresAt,
            creator: creator.publicKey,
            feeRecipient: feeRecipient.publicKey,
          }),
        ],
        [creator],
      ),
      /already in use|custom program error: 0x0/,
    );
  });

  test("substituted fee receiver is rejected", async () => {
    await expectFailure(
      send(
        [
          createSolClaimInstruction({
            programId: PROGRAM_ID,
            bearerPubkey: deriveBearerPubkey(generateSecret()),
            nonce: generateNonce(),
            amount: 10_000_000n,
            expiresAt: BigInt(await chainNow()) + 3600n,
            creator: creator.publicKey,
            feeRecipient: outsider.publicKey,
          }),
        ],
        [creator],
      ),
      /InvalidFeeRecipient/,
    );
  });
});

describe("SPL claims", () => {
  function splClaimIxs(made: MadeClaim, owner: PublicKey, ata: PublicKey): TransactionInstruction[] {
    const message = authMessage(made, owner);
    return [
      ed25519VerifyInstruction({
        bearerPubkey: made.bearer,
        message,
        signature: signClaimMessage(made.secret, message),
      }),
      claimSplInstruction({
        programId: PROGRAM_ID,
        bearerPubkey: made.bearer,
        mint,
        recipientTokenAccount: ata,
        creator: creator.publicKey,
      }),
    ];
  }

  test("create → claim delivers exact tokens + exact token fee; both accounts closed", async () => {
    const amount = 25_000_000n;
    const expectedFee = (amount * BigInt(FEE_BPS)) / 10_000n;
    const made = await makeSplClaim(amount, 3600);

    const escrowAta = getAssociatedTokenAddressSync(mint, made.pda, true);
    assert.equal((await getAccount(connection, escrowAta)).amount, amount);
    const feeAta = getAssociatedTokenAddressSync(mint, feeRecipient.publicKey, true);
    assert.ok((await getAccount(connection, feeAta)).amount >= expectedFee);

    const recipientAta = await createAssociatedTokenAccountIdempotent(
      connection,
      claimer,
      mint,
      claimer.publicKey,
    );
    const balBefore = (await getAccount(connection, recipientAta)).amount;
    await send(splClaimIxs(made, claimer.publicKey, recipientAta), [claimer]);
    assert.equal((await getAccount(connection, recipientAta)).amount - balBefore, amount);
    assert.equal(await connection.getAccountInfo(escrowAta), null, "escrow ATA closed");
    assert.equal(await connection.getAccountInfo(made.pda), null, "claim account closed");
  });

  test("SPL recipient binding: signature for owner A cannot deliver to owner B's account", async () => {
    const made = await makeSplClaim(1_000_000n, 3600);
    const outsiderAta = await createAssociatedTokenAccountIdempotent(
      connection,
      outsider,
      mint,
      outsider.publicKey,
    );
    // signed for claimer's wallet, delivered to outsider's token account
    await expectFailure(
      send(splClaimIxs(made, claimer.publicKey, outsiderAta), [outsider]),
      /AuthorizationMessageMismatch/,
    );
  });

  test("substituted escrow token account is rejected", async () => {
    const made = await makeSplClaim(1_000_000n, 3600);
    const recipientAta = await createAssociatedTokenAccountIdempotent(
      connection,
      claimer,
      mint,
      claimer.publicKey,
    );
    const [ed, claimIx] = splClaimIxs(made, claimer.publicKey, recipientAta);
    claimIx!.keys[3] = { pubkey: creatorAta, isSigner: false, isWritable: true };
    // The substituted account is not the claim PDA's escrow ATA: Anchor's
    // associated-token constraints check the token owner, so the rejection
    // surfaces as ConstraintTokenOwner (2015) — still a hard rejection.
    await expectFailure(
      send([ed!, claimIx!], [claimer]),
      /ConstraintAssociated|ConstraintTokenOwner|associated|token owner/i,
    );
  });

  test("unsupported mint and overflow amounts are rejected at creation", async () => {
    const rogueMint = await createMint(connection, admin, admin.publicKey, null, 6);
    const rogueAta = await getOrCreateAssociatedTokenAccount(connection, creator, rogueMint, creator.publicKey);
    await mintTo(connection, admin, rogueMint, rogueAta.address, admin, 1_000_000n);
    const expiresAt = BigInt(await chainNow()) + 3600n;
    await expectFailure(
      send(
        [
          createSplClaimInstruction({
            programId: PROGRAM_ID,
            bearerPubkey: deriveBearerPubkey(generateSecret()),
            nonce: generateNonce(),
            amount: 1_000n,
            expiresAt,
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
    await expectFailure(
      send(
        [
          createSplClaimInstruction({
            programId: PROGRAM_ID,
            bearerPubkey: deriveBearerPubkey(generateSecret()),
            nonce: generateNonce(),
            amount: 0xffffffffffffffffn, // amount + fee overflows u64
            expiresAt,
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

  test("expired SPL claim refunds tokens + all rent to creator, closes both accounts", async () => {
    const amount = 3_000_000n;
    const made = await makeSplClaim(amount, 4);
    await waitUntilChainTime(Number(made.expiresAt));
    const before = (await getAccount(connection, creatorAta)).amount;
    await send(
      [
        refundSplInstruction({
          programId: PROGRAM_ID,
          bearerPubkey: made.bearer,
          mint,
          creator: creator.publicKey,
          creatorTokenAccount: creatorAta,
        }),
      ],
      [creator],
    );
    assert.equal((await getAccount(connection, creatorAta)).amount - before, amount);
    assert.equal(
      await connection.getAccountInfo(getAssociatedTokenAddressSync(mint, made.pda, true)),
      null,
    );
    assert.equal(await connection.getAccountInfo(made.pda), null);
    // claim after refund: nothing left to claim
    const recipientAta = getAssociatedTokenAddressSync(mint, claimer.publicKey);
    await expectFailure(
      send(splClaimIxs(made, claimer.publicKey, recipientAta), [claimer]),
      /AccountNotInitialized|could not find account/i,
    );
  });
});

describe("admin and misc", () => {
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

  test("recipient cannot be the claim account itself", async () => {
    const made = await makeSolClaim(10_000_000n, 3600);
    const message = authMessage(made, made.pda);
    const ed = ed25519VerifyInstruction({
      bearerPubkey: made.bearer,
      message,
      signature: signClaimMessage(made.secret, message),
    });
    const claim = claimSolInstruction({
      programId: PROGRAM_ID,
      bearerPubkey: made.bearer,
      creator: creator.publicKey,
      recipient: made.pda,
    });
    await expectFailure(
      send([ed, claim], [claimer]),
      /InvalidRecipient|AccountNotSystemOwned|invalid/i,
    );
  });
});

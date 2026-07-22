/**
 * One-time protocol config initialization + mint allowlisting.
 * Usage (local validator or devnet):
 *   ADMIN_KEYPAIR=path/to/id.json pnpm --filter @ghost-links/web init:config
 * Reads fee settings and supported mints from the environment (.env).
 */
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import bs58 from "bs58";
import {
  deriveConfigPda,
  initializeConfigInstruction,
  setSupportedMintInstruction,
  decodeProtocolConfig,
} from "@ghost-links/sdk";

const RPC = process.env.NEXT_PUBLIC_SOLANA_RPC_URL ?? "http://127.0.0.1:8899";
const PROGRAM_ID = new PublicKey(
  process.env.NEXT_PUBLIC_GHOST_LINKS_PROGRAM_ID ??
    "3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy",
);
const keypairPath =
  process.env.ADMIN_KEYPAIR ?? join(homedir(), ".config", "solana", "id.json");
const admin = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(readFileSync(keypairPath, "utf8")) as number[]),
);
const feeRecipient = new PublicKey(process.env.GHOST_LINK_FEE_RECIPIENT || admin.publicKey);

async function main(): Promise<void> {
  const connection = new Connection(RPC, "confirmed");
  const [configPda] = deriveConfigPda(PROGRAM_ID);
  const existing = await connection.getAccountInfo(configPda);

  if (!existing) {
    // Pin the cluster identity into the config: it anchors cross-network
    // replay protection for claim authorizations.
    const genesisHash = bs58.decode(await connection.getGenesisHash());
    const ix = initializeConfigInstruction({
      programId: PROGRAM_ID,
      admin: admin.publicKey,
      feeRecipient,
      protocolFeeBps: Number(process.env.GHOST_LINK_PROTOCOL_FEE_BPS ?? 25),
      minSolLamports: BigInt(process.env.GHOST_LINK_MIN_SOL_LAMPORTS ?? "1000000"),
      maxSolLamports: BigInt(process.env.GHOST_LINK_MAX_SOL_LAMPORTS ?? "100000000000"),
      maxClaimLifetimeSeconds: BigInt(process.env.GHOST_LINK_MAX_CLAIM_LIFETIME_SECONDS ?? "2592000"),
      genesisHash,
    });
    const sig = await sendAndConfirmTransaction(connection, new Transaction().add(ix), [admin]);
    console.log(`config initialized: ${sig}`);
  } else {
    console.log("config already initialized");
  }

  const mints = (process.env.SUPPORTED_SPL_TOKENS ?? "")
    .split(",")
    .map((s) => s.trim().split(":")[0])
    .filter((s): s is string => Boolean(s));
  const state = decodeProtocolConfig((await connection.getAccountInfo(configPda))!.data);
  for (const mint of mints) {
    if (state.supportedMints.some((m) => m.toBase58() === mint)) {
      console.log(`mint already allowlisted: ${mint}`);
      continue;
    }
    const ix = setSupportedMintInstruction({
      programId: PROGRAM_ID,
      admin: admin.publicKey,
      mint: new PublicKey(mint),
      enabled: true,
    });
    const sig = await sendAndConfirmTransaction(connection, new Transaction().add(ix), [admin]);
    console.log(`mint allowlisted ${mint}: ${sig}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

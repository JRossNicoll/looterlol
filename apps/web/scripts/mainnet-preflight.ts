import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { decodeProtocolConfig, deriveConfigPda } from "@ghost-links/sdk";
import { TOKEN_PROGRAM_ID, unpackMint } from "@solana/spl-token";
import { Connection, PublicKey } from "@solana/web3.js";
import bs58 from "bs58";
import { parseEnv } from "../src/lib/env";

const MAINNET_GENESIS_HASH = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
const UPGRADEABLE_LOADER_ID = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");

function fail(message: string): never {
  throw new Error(message);
}

function assertEqual(actual: string, expected: string, label: string): void {
  if (actual !== expected) fail(`${label} mismatch: expected ${expected}, received ${actual}`);
}

function git(...args: string[]): string {
  return execFileSync("git", args, { cwd: resolve(process.cwd(), "../.."), encoding: "utf8" }).trim();
}

function decodeProgramDataAddress(data: Buffer): PublicKey {
  if (data.length < 36 || data.readUInt32LE(0) !== 2) {
    fail("program account is not an upgradeable-loader Program account");
  }
  return new PublicKey(data.subarray(4, 36));
}

function decodeUpgradeAuthority(data: Buffer): PublicKey {
  if (data.length < 45 || data.readUInt32LE(0) !== 3) {
    fail("program-data account has an invalid upgradeable-loader layout");
  }
  const option = data[12];
  if (option === 0) fail("program is immutable; expected the reviewed multisig upgrade authority");
  if (option !== 1) fail("program-data account contains an invalid authority option");
  return new PublicKey(data.subarray(13, 45));
}

function configuredMints(raw: string): Map<string, number> {
  const result = new Map<string, number>();
  for (const item of raw.split(",").map((value) => value.trim()).filter(Boolean)) {
    const [address, symbol, decimalsText, ...extra] = item.split(":");
    const decimals = Number(decimalsText);
    if (!address || !symbol || extra.length || !Number.isInteger(decimals) || decimals < 0 || decimals > 255) {
      fail(`invalid SUPPORTED_SPL_TOKENS entry: ${item}`);
    }
    const canonical = new PublicKey(address).toBase58();
    if (result.has(canonical)) fail(`duplicate supported mint: ${canonical}`);
    result.set(canonical, decimals);
  }
  return result;
}

async function main(): Promise<void> {
  const release = parseEnv(process.env);
  if (release.NEXT_PUBLIC_SOLANA_NETWORK !== "mainnet-beta") {
    fail("preflight only runs with NEXT_PUBLIC_SOLANA_NETWORK=mainnet-beta");
  }

  const head = git("rev-parse", "HEAD");
  assertEqual(head, release.MAINNET_RELEASE_COMMIT_SHA, "release commit");
  if (git("status", "--porcelain")) fail("working tree is not clean; build and deploy from the reviewed commit");

  const programArtifact = resolve(process.cwd(), "../../target/deploy/ghost_links.so");
  if (!existsSync(programArtifact)) fail(`verifiable program artifact not found: ${programArtifact}`);
  const artifactHash = createHash("sha256").update(readFileSync(programArtifact)).digest("hex");
  assertEqual(artifactHash, release.MAINNET_VERIFIABLE_BUILD_SHA256.toLowerCase(), "program artifact SHA-256");

  const connection = new Connection(release.NEXT_PUBLIC_SOLANA_RPC_URL, "finalized");
  const genesisHash = await connection.getGenesisHash();
  assertEqual(genesisHash, MAINNET_GENESIS_HASH, "RPC genesis hash");

  const programId = new PublicKey(release.NEXT_PUBLIC_GHOST_LINKS_PROGRAM_ID);
  const programInfo = await connection.getAccountInfo(programId, "finalized");
  if (!programInfo) fail("program account does not exist on mainnet");
  if (!programInfo.executable) fail("program account is not executable");
  assertEqual(programInfo.owner.toBase58(), UPGRADEABLE_LOADER_ID.toBase58(), "program owner");

  const programDataAddress = decodeProgramDataAddress(programInfo.data);
  const programDataInfo = await connection.getAccountInfo(programDataAddress, "finalized");
  if (!programDataInfo) fail("program-data account does not exist");
  assertEqual(programDataInfo.owner.toBase58(), UPGRADEABLE_LOADER_ID.toBase58(), "program-data owner");
  const upgradeAuthority = decodeUpgradeAuthority(programDataInfo.data);
  assertEqual(
    upgradeAuthority.toBase58(),
    release.MAINNET_EXPECTED_UPGRADE_AUTHORITY,
    "upgrade authority",
  );

  const [configAddress] = deriveConfigPda(programId);
  const configInfo = await connection.getAccountInfo(configAddress, "finalized");
  if (!configInfo) fail("protocol config PDA does not exist");
  assertEqual(configInfo.owner.toBase58(), programId.toBase58(), "config owner");
  const config = decodeProtocolConfig(configInfo.data);
  assertEqual(config.admin.toBase58(), release.MAINNET_EXPECTED_ADMIN, "config admin");
  assertEqual(config.feeRecipient.toBase58(), release.GHOST_LINK_FEE_RECIPIENT, "fee recipient");
  assertEqual(String(config.protocolFeeBps), String(release.GHOST_LINK_PROTOCOL_FEE_BPS), "protocol fee");
  assertEqual(String(config.minSolLamports), String(release.GHOST_LINK_MIN_SOL_LAMPORTS), "minimum SOL");
  assertEqual(String(config.maxSolLamports), String(release.GHOST_LINK_MAX_SOL_LAMPORTS), "maximum SOL");
  assertEqual(
    String(config.maxClaimLifetimeSeconds),
    String(release.GHOST_LINK_MAX_CLAIM_LIFETIME_SECONDS),
    "maximum claim lifetime",
  );
  assertEqual(bs58.encode(config.genesisHash), genesisHash, "config genesis hash");
  assertEqual(String(config.paused), release.MAINNET_EXPECTED_PAUSED, "config pause state");

  const expectedMints = configuredMints(release.SUPPORTED_SPL_TOKENS);
  const onChainMints = [...config.supportedMints].map((mint) => mint.toBase58()).sort();
  const configured = [...expectedMints.keys()].sort();
  assertEqual(JSON.stringify(onChainMints), JSON.stringify(configured), "supported mint allowlist");
  for (const [address, decimals] of expectedMints) {
    const mintAddress = new PublicKey(address);
    const info = await connection.getAccountInfo(mintAddress, "finalized");
    if (!info) fail(`supported mint does not exist: ${address}`);
    assertEqual(info.owner.toBase58(), TOKEN_PROGRAM_ID.toBase58(), `mint owner (${address})`);
    const mint = unpackMint(mintAddress, info, TOKEN_PROGRAM_ID);
    assertEqual(String(mint.decimals), String(decimals), `mint decimals (${address})`);
    if (mint.freezeAuthority) {
      console.warn(`WARNING: ${address} has freeze authority ${mint.freezeAuthority.toBase58()}`);
    }
  }

  console.log("MAINNET PREFLIGHT PASSED");
  console.log(`program: ${programId.toBase58()}`);
  console.log(`program data: ${programDataAddress.toBase58()}`);
  console.log(`upgrade authority: ${upgradeAuthority.toBase58()}`);
  console.log(`config: ${configAddress.toBase58()} (${config.paused ? "paused" : "active"})`);
  console.log(`supported mints: ${configured.length}`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`MAINNET PREFLIGHT FAILED: ${message}`);
  process.exitCode = 1;
});

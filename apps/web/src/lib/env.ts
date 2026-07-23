import { PublicKey } from "@solana/web3.js";
import { z } from "zod";

const LOCALNET_PROGRAM_ID = "3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy";
const DEVNET_PROGRAM_ID = "FCqys5M6ZqYg7Ff3uEdCgkjYgSoMVB8mZSBFPji297dc";

const strictBoolean = z
  .enum(["true", "false"])
  .default("false")
  .transform((value) => value === "true");

const optionalUrl = z.union([z.literal(""), z.string().url()]);
const optionalSolanaAddress = z.union([
  z.literal(""),
  z.string().refine((value) => {
    try {
      return new PublicKey(value).toBase58() === value;
    } catch {
      return false;
    }
  }, "must be a canonical Solana address"),
]);

const baseSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_SOLANA_RPC_URL: z.string().url().default("http://127.0.0.1:8899"),
  SOLANA_WS_URL: z.string().default(""),
  NEXT_PUBLIC_SOLANA_NETWORK: z.enum(["localnet", "devnet", "mainnet-beta"]).default("localnet"),
  NEXT_PUBLIC_GHOST_LINKS_PROGRAM_ID: z.string().default(LOCALNET_PROGRAM_ID),
  NEXT_PUBLIC_EXPLORER_URL: z.string().url().default("https://explorer.solana.com"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  DATABASE_URL: z.string().default(""),
  REDIS_URL: z.string().default(""),
  CLIENT_IP_HEADER: z
    .enum(["x-forwarded-for", "x-real-ip", "cf-connecting-ip"])
    .default("x-forwarded-for"),
  GHOST_LINK_PROTOCOL_FEE_BPS: z.coerce.number().int().min(0).max(500).default(25),
  GHOST_LINK_MIN_SOL_LAMPORTS: z.coerce.bigint().positive().default(1_000_000n),
  GHOST_LINK_MAX_SOL_LAMPORTS: z.coerce.bigint().positive().default(100_000_000_000n),
  GHOST_LINK_FEE_RECIPIENT: optionalSolanaAddress.default(""),
  GHOST_LINK_MAX_CLAIM_LIFETIME_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .max(366 * 24 * 3600)
    .default(2_592_000),
  SUPPORTED_SPL_TOKENS: z.string().default(""),
  ENABLE_SPONSORED_CLAIMS: strictBoolean,
  RELAYER_LOCAL_KEYPAIR: z.string().default(""),
  RELAYER_MAX_FEE_LAMPORTS: z.coerce.number().int().positive().default(100_000),
  RELAYER_MAX_COMPUTE_UNITS: z.coerce.number().int().positive().default(200_000),
  RELAYER_PER_IP_PER_HOUR: z.coerce.number().int().positive().default(10),
  RELAYER_PER_CLAIM_ATTEMPTS: z.coerce.number().int().positive().default(5),
  INBOX_REGISTRATION_CHALLENGE_SECONDS: z.coerce.number().int().min(60).max(900).default(300),
  INBOX_ANNOUNCEMENT_MIN_SOL_LAMPORTS: z.coerce.bigint().positive().default(1_000_000n),
  INBOX_ANNOUNCEMENT_MIN_TOKEN_RAW: z.coerce.bigint().positive().default(1n),
  INBOX_ANNOUNCEMENT_MAX_CIPHERTEXT_BYTES: z.coerce.number().int().min(512).max(32_000).default(18_000),
  INBOX_ANNOUNCEMENT_PAGE_SIZE: z.coerce.number().int().min(10).max(500).default(100),
  SENTRY_DSN: optionalUrl.default(""),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  ENABLE_COMPLIANCE_SCREENING: strictBoolean,
  COMPLIANCE_API_URL: optionalUrl.default(""),

  // Mainnet release evidence. These values do not replace independent review;
  // they make it impossible to start a mainnet process without naming the
  // exact reviewed artifacts and authorities.
  MAINNET_RELEASE_ACKNOWLEDGED: strictBoolean,
  MAINNET_AUDIT_REPORT_URL: optionalUrl.default(""),
  MAINNET_VERIFIABLE_BUILD_SHA256: z.string().default(""),
  MAINNET_RELEASE_COMMIT_SHA: z.string().default(""),
  MAINNET_EXPECTED_UPGRADE_AUTHORITY: optionalSolanaAddress.default(""),
  MAINNET_EXPECTED_ADMIN: optionalSolanaAddress.default(""),
  MAINNET_EXPECTED_PAUSED: z.enum(["", "true", "false"]).default(""),
  MAINNET_COMPLIANCE_DECISION: z
    .enum(["", "documented-disabled", "external-screening"])
    .default(""),
});

function addIssue(ctx: z.RefinementCtx, path: string, message: string): void {
  ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
}

function isOriginOnly(value: string): boolean {
  const url = new URL(value);
  return !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash;
}

function hasProtocol(value: string, protocols: string[]): boolean {
  try {
    return protocols.includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "0.0.0.0", "::1", "[::1]"]);

/** True for any URL whose host resolves to the local machine. */
export function isLoopbackUrl(value: string): boolean {
  if (!value) return false;
  try {
    const host = new URL(value).hostname.replace(/^\[|\]$/g, "").toLowerCase();
    return LOOPBACK_HOSTS.has(host) || host === "::1" || host.endsWith(".localhost");
  } catch {
    return false;
  }
}

const LOCAL_ONLY_RPC_MESSAGE =
  "Production deployment is configured with a local-only Solana RPC. Configure devnet or complete the mainnet release gates.";

const serverSchema = baseSchema.superRefine((value, ctx) => {
  if (!isOriginOnly(value.NEXT_PUBLIC_APP_URL)) {
    addIssue(ctx, "NEXT_PUBLIC_APP_URL", "must be an origin with no path, query, hash, or credentials");
  }
  if (value.GHOST_LINK_MIN_SOL_LAMPORTS > value.GHOST_LINK_MAX_SOL_LAMPORTS) {
    addIssue(ctx, "GHOST_LINK_MIN_SOL_LAMPORTS", "must not exceed the maximum deposit");
  }
  if (value.DATABASE_URL && !hasProtocol(value.DATABASE_URL, ["postgres:", "postgresql:"])) {
    addIssue(ctx, "DATABASE_URL", "must use postgres:// or postgresql://");
  }
  if (value.REDIS_URL && !hasProtocol(value.REDIS_URL, ["redis:", "rediss:"])) {
    addIssue(ctx, "REDIS_URL", "must use redis:// or rediss://");
  }
  if (value.ENABLE_SPONSORED_CLAIMS && !value.RELAYER_LOCAL_KEYPAIR) {
    addIssue(ctx, "RELAYER_LOCAL_KEYPAIR", "is required when sponsored claims are enabled outside mainnet");
  }
  if (value.NODE_ENV === "production" && value.RELAYER_LOCAL_KEYPAIR) {
    addIssue(ctx, "RELAYER_LOCAL_KEYPAIR", "local secret keys are forbidden in production");
  }
  if (value.ENABLE_COMPLIANCE_SCREENING) {
    addIssue(ctx, "ENABLE_COMPLIANCE_SCREENING", "screening is not implemented; do not enable a no-op control");
  }

  // ── Production must target a real, reachable public cluster ────────────────
  // A public deployment must never silently fall back to localnet or a
  // loopback RPC. localnet and loopback addresses stay allowed for local
  // development and automated tests (NODE_ENV !== "production").
  //
  // This is a RUNTIME guard on genuine PUBLIC deployments only. "Public" means
  // the app is served from a public https origin (production Vercel sets
  // NEXT_PUBLIC_APP_URL=https://looter.lol); local `next start` and the
  // Playwright suite run with the http://localhost:3000 default and must keep
  // working against localnet. It is also skipped during `next build`
  // (NEXT_PHASE=phase-production-build). Vercel injects the real env at build
  // and request time, and every API route calls env() per request, so a
  // misconfigured localnet-in-production public deployment still fails clearly
  // the moment it serves traffic.
  const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build";
  const servesPublicOrigin =
    hasProtocol(value.NEXT_PUBLIC_APP_URL, ["https:"]) &&
    !isLoopbackUrl(value.NEXT_PUBLIC_APP_URL);
  if (value.NODE_ENV === "production" && !isBuildPhase && servesPublicOrigin) {
    if (value.NEXT_PUBLIC_SOLANA_NETWORK === "localnet") {
      addIssue(ctx, "NEXT_PUBLIC_SOLANA_NETWORK", LOCAL_ONLY_RPC_MESSAGE);
    }
    if (isLoopbackUrl(value.NEXT_PUBLIC_SOLANA_RPC_URL)) {
      addIssue(ctx, "NEXT_PUBLIC_SOLANA_RPC_URL", LOCAL_ONLY_RPC_MESSAGE);
    }
    if (value.SOLANA_WS_URL && isLoopbackUrl(value.SOLANA_WS_URL)) {
      addIssue(ctx, "SOLANA_WS_URL", LOCAL_ONLY_RPC_MESSAGE);
    }
    // Non-mainnet production (the devnet public beta): the program id must be
    // a real deployed cluster id, never the committed localnet dev key.
    if (
      value.NEXT_PUBLIC_SOLANA_NETWORK !== "mainnet-beta" &&
      value.NEXT_PUBLIC_GHOST_LINKS_PROGRAM_ID === LOCALNET_PROGRAM_ID
    ) {
      addIssue(
        ctx,
        "NEXT_PUBLIC_GHOST_LINKS_PROGRAM_ID",
        "must be the deployed devnet program id in production, not the localnet dev key",
      );
    }
  }

  if (value.NEXT_PUBLIC_SOLANA_NETWORK !== "mainnet-beta") return;

  const required = (path: keyof typeof value, message = "is required for mainnet") => {
    if (!value[path]) addIssue(ctx, String(path), message);
  };

  if (value.NODE_ENV !== "production") {
    addIssue(ctx, "NODE_ENV", "must be production for mainnet");
  }
  if (!value.MAINNET_RELEASE_ACKNOWLEDGED) {
    addIssue(ctx, "MAINNET_RELEASE_ACKNOWLEDGED", "must be true after the release checklist is signed off");
  }
  if ([LOCALNET_PROGRAM_ID, DEVNET_PROGRAM_ID].includes(value.NEXT_PUBLIC_GHOST_LINKS_PROGRAM_ID)) {
    addIssue(ctx, "NEXT_PUBLIC_GHOST_LINKS_PROGRAM_ID", "must be a fresh audited mainnet program id");
  }
  try {
    new PublicKey(value.NEXT_PUBLIC_GHOST_LINKS_PROGRAM_ID);
  } catch {
    addIssue(ctx, "NEXT_PUBLIC_GHOST_LINKS_PROGRAM_ID", "must be a valid Solana address");
  }
  if (new URL(value.NEXT_PUBLIC_APP_URL).origin !== "https://looter.lol") {
    addIssue(ctx, "NEXT_PUBLIC_APP_URL", "must be exactly the canonical https://looter.lol origin");
  }
  if (!hasProtocol(value.NEXT_PUBLIC_SOLANA_RPC_URL, ["https:"])) {
    addIssue(ctx, "NEXT_PUBLIC_SOLANA_RPC_URL", "must use HTTPS on mainnet");
  }
  if (!hasProtocol(value.SOLANA_WS_URL, ["wss:"])) {
    addIssue(ctx, "SOLANA_WS_URL", "must use WSS on mainnet");
  }
  if (!hasProtocol(value.NEXT_PUBLIC_EXPLORER_URL, ["https:"])) {
    addIssue(ctx, "NEXT_PUBLIC_EXPLORER_URL", "must use HTTPS on mainnet");
  }
  required("DATABASE_URL");
  required("REDIS_URL");
  required("GHOST_LINK_FEE_RECIPIENT");
  required("SENTRY_DSN");
  required("MAINNET_AUDIT_REPORT_URL");
  required("MAINNET_EXPECTED_UPGRADE_AUTHORITY");
  required("MAINNET_EXPECTED_ADMIN");
  required("MAINNET_EXPECTED_PAUSED", "must explicitly name the expected on-chain pause state");
  required("MAINNET_COMPLIANCE_DECISION", "must record the reviewed compliance decision");
  if (value.DATABASE_URL) {
    const sslMode = new URL(value.DATABASE_URL).searchParams.get("sslmode");
    if (!sslMode || !["require", "verify-ca", "verify-full"].includes(sslMode)) {
      addIssue(ctx, "DATABASE_URL", "must explicitly require TLS with sslmode=require or stronger");
    }
  }
  if (value.REDIS_URL && !hasProtocol(value.REDIS_URL, ["rediss:"])) {
    addIssue(ctx, "REDIS_URL", "must use rediss:// TLS on mainnet");
  }
  if (!/^https:\/\//.test(value.MAINNET_AUDIT_REPORT_URL)) {
    addIssue(ctx, "MAINNET_AUDIT_REPORT_URL", "must use HTTPS");
  }
  if (!/^[a-f0-9]{64}$/i.test(value.MAINNET_VERIFIABLE_BUILD_SHA256)) {
    addIssue(ctx, "MAINNET_VERIFIABLE_BUILD_SHA256", "must be a 64-character SHA-256 digest");
  }
  if (!/^[a-f0-9]{40}$/i.test(value.MAINNET_RELEASE_COMMIT_SHA)) {
    addIssue(ctx, "MAINNET_RELEASE_COMMIT_SHA", "must be a full 40-character Git commit SHA");
  }
  if (value.ENABLE_SPONSORED_CLAIMS) {
    addIssue(ctx, "ENABLE_SPONSORED_CLAIMS", "must remain false until a non-exportable KMS signer is implemented");
  }
});

export type ServerEnv = z.infer<typeof serverSchema>;

export function parseEnv(input: Record<string, unknown>): ServerEnv {
  return serverSchema.parse(input);
}

let cached: ServerEnv | null = null;

export function env(): ServerEnv {
  if (!cached) cached = parseEnv(process.env);
  return cached;
}

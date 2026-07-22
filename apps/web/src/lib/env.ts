import { z } from "zod";

/**
 * Zod-validated environment. Server-only values must never be imported from
 * client components (enforced by keeping this module out of "use client"
 * files; public values are re-exported via public-env.ts).
 */
const serverSchema = z.object({
  NEXT_PUBLIC_SOLANA_RPC_URL: z.string().url().default("http://127.0.0.1:8899"),
  SOLANA_WS_URL: z.string().default(""),
  NEXT_PUBLIC_SOLANA_NETWORK: z.enum(["localnet", "devnet", "mainnet-beta"]).default("localnet"),
  NEXT_PUBLIC_GHOST_LINKS_PROGRAM_ID: z
    .string()
    .default("3tcaWbzR56FekYwHmFhezxmBdtHNV8sBezcTZz95VjHy"),
  NEXT_PUBLIC_EXPLORER_URL: z.string().url().default("https://explorer.solana.com"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  DATABASE_URL: z.string().default(""),
  REDIS_URL: z.string().default(""),
  GHOST_LINK_PROTOCOL_FEE_BPS: z.coerce.number().int().min(0).max(500).default(25),
  GHOST_LINK_MIN_SOL_LAMPORTS: z.coerce.bigint().positive().default(1_000_000n),
  GHOST_LINK_MAX_SOL_LAMPORTS: z.coerce.bigint().positive().default(100_000_000_000n),
  GHOST_LINK_FEE_RECIPIENT: z.string().default(""),
  GHOST_LINK_MAX_CLAIM_LIFETIME_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .max(366 * 24 * 3600)
    .default(2_592_000),
  SUPPORTED_SPL_TOKENS: z.string().default(""),
  ENABLE_SPONSORED_CLAIMS: z
    .string()
    .default("false")
    .transform((v) => v === "true"),
  RELAYER_LOCAL_KEYPAIR: z.string().default(""),
  RELAYER_MAX_FEE_LAMPORTS: z.coerce.number().int().positive().default(100_000),
  RELAYER_MAX_COMPUTE_UNITS: z.coerce.number().int().positive().default(200_000),
  RELAYER_PER_IP_PER_HOUR: z.coerce.number().int().positive().default(10),
  RELAYER_PER_CLAIM_ATTEMPTS: z.coerce.number().int().positive().default(5),
  SENTRY_DSN: z.string().default(""),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  ENABLE_COMPLIANCE_SCREENING: z
    .string()
    .default("false")
    .transform((v) => v === "true"),
  COMPLIANCE_API_URL: z.string().default(""),
});

let cached: z.infer<typeof serverSchema> | null = null;

export function env(): z.infer<typeof serverSchema> {
  if (!cached) cached = serverSchema.parse(process.env);
  return cached;
}

import { Redis } from "ioredis";
import { env } from "./env";
import { logger } from "./logger";

/**
 * Sliding-window rate limiter. Uses Redis when REDIS_URL is configured
 * (required for multi-instance deployments); falls back to a per-process
 * in-memory window for local development.
 */
let redis: Redis | null = null;
let redisFailed = false;

function getRedis(): Redis | null {
  const url = env().REDIS_URL;
  if (!url || redisFailed) return null;
  if (!redis) {
    redis = new Redis(url, { maxRetriesPerRequest: 1, lazyConnect: true });
    redis.on("error", (err) => {
      if (!redisFailed) {
        redisFailed = true;
        logger.warn({ err: err.message }, "redis unavailable; rate-limit policy will fail closed where required");
      }
    });
  }
  return redis;
}

const memory = new Map<string, number[]>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  available: boolean;
}

export function mustUseDistributedRateLimit(network: string): boolean {
  return network === "mainnet-beta";
}

export async function rateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  const now = Date.now();
  const mainnet = mustUseDistributedRateLimit(env().NEXT_PUBLIC_SOLANA_NETWORK);
  const r = getRedis();
  if (r) {
    try {
      const redisKey = `rl:${key}`;
      const count = await r.incr(redisKey);
      if (count === 1) await r.expire(redisKey, windowSeconds);
      return { allowed: count <= limit, remaining: Math.max(0, limit - count), available: true };
    } catch {
      if (mainnet) return { allowed: false, remaining: 0, available: false };
    }
  }
  // In-memory limits are safe for local development and single-instance
  // devnet previews. Mainnet must never silently weaken rate limiting when
  // Redis is absent or unavailable.
  if (mainnet) return { allowed: false, remaining: 0, available: false };
  const cutoff = now - windowSeconds * 1000;
  const hits = (memory.get(key) ?? []).filter((t) => t > cutoff);
  hits.push(now);
  memory.set(key, hits);
  if (memory.size > 10_000) {
    for (const [k, v] of memory) if (v.every((t) => t <= cutoff)) memory.delete(k);
  }
  return {
    allowed: hits.length <= limit,
    remaining: Math.max(0, limit - hits.length),
    available: true,
  };
}

export function clientIp(req: Request, header = env().CLIENT_IP_HEADER): string {
  const raw = req.headers.get(header);
  const value = header === "x-forwarded-for" ? raw?.split(",")[0]?.trim() : raw?.trim();
  if (!value || value.length > 128 || /[\r\n\0]/.test(value)) return "unknown";
  return value;
}

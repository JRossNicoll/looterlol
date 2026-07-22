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
        logger.warn({ err: err.message }, "redis unavailable; using in-memory rate limits");
      }
    });
  }
  return redis;
}

const memory = new Map<string, number[]>();

export async function rateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<{ allowed: boolean; remaining: number }> {
  const now = Date.now();
  const r = getRedis();
  if (r) {
    try {
      const redisKey = `rl:${key}`;
      const count = await r.incr(redisKey);
      if (count === 1) await r.expire(redisKey, windowSeconds);
      return { allowed: count <= limit, remaining: Math.max(0, limit - count) };
    } catch {
      // fall through to memory
    }
  }
  const cutoff = now - windowSeconds * 1000;
  const hits = (memory.get(key) ?? []).filter((t) => t > cutoff);
  hits.push(now);
  memory.set(key, hits);
  if (memory.size > 10_000) {
    for (const [k, v] of memory) if (v.every((t) => t <= cutoff)) memory.delete(k);
  }
  return { allowed: hits.length <= limit, remaining: Math.max(0, limit - hits.length) };
}

export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  return fwd?.split(",")[0]?.trim() || "unknown";
}

import { NextResponse } from "next/server";
import type { ZodSchema } from "zod";
import { reportError } from "./error-reporting";
import { clientIp, rateLimit } from "./rate-limit";

export function json(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export function apiError(status: number, message: string): NextResponse {
  // Sanitised errors only: no stack traces, no internal identifiers.
  return json({ error: message }, status);
}

/**
 * Wraps a route handler with rate limiting and sanitised error handling.
 * Never logs request bodies (claim endpoints carry commitments and addresses;
 * secrets should never appear, but bodies stay unlogged as defense-in-depth).
 */
export function withApiGuard(
  route: string,
  limitPerMinute: number,
  handler: (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<NextResponse>,
) {
  return async (
    req: Request,
    ctx: { params: Promise<Record<string, string>> },
  ): Promise<NextResponse> => {
    const { allowed } = await rateLimit(`${route}:${clientIp(req)}`, limitPerMinute, 60);
    if (!allowed) return apiError(429, "rate limit exceeded");
    try {
      return await handler(req, ctx);
    } catch (error) {
      await reportError(error, { route });
      return apiError(500, "internal error");
    }
  };
}

export async function parseBody<T>(
  req: Request,
  schema: ZodSchema<T>,
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return { ok: false, response: apiError(400, "invalid JSON body") };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return {
      ok: false,
      response: apiError(400, `invalid request: ${first?.path.join(".")} ${first?.message}`),
    };
  }
  return { ok: true, data: parsed.data };
}

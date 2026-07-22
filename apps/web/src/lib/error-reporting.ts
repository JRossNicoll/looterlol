import { logger, safeUrlForLogs } from "./logger";
import { env } from "./env";

/**
 * Minimal Sentry-envelope-compatible error reporter.
 *
 * Deliberately not the full @sentry/nextjs SDK: a hand-rolled reporter keeps
 * the supply-chain surface small and makes the redaction rules auditable in
 * one screen. Any SENTRY_DSN-compatible ingest endpoint works.
 */
interface ReportContext {
  route?: string;
  requestId?: string;
  [key: string]: unknown;
}

const SENSITIVE_PATTERN = /(secret|fragment|private|seed|mnemonic)/i;

function sanitizeContext(ctx: ReportContext): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(ctx)) {
    if (SENSITIVE_PATTERN.test(k)) {
      out[k] = "[REDACTED]";
    } else if (typeof v === "string") {
      out[k] = safeUrlForLogs(v).slice(0, 512);
    } else if (typeof v === "number" || typeof v === "boolean" || v === null) {
      out[k] = v;
    } else {
      out[k] = "[OBJECT-OMITTED]";
    }
  }
  return out;
}

export async function reportError(error: unknown, context: ReportContext = {}): Promise<void> {
  const err = error instanceof Error ? error : new Error(String(error));
  const ctx = sanitizeContext(context);
  logger.error({ err: { message: err.message, stack: err.stack }, ...ctx }, "error reported");

  const dsn = env().SENTRY_DSN;
  if (!dsn) return;
  try {
    const u = new URL(dsn);
    const projectId = u.pathname.replace(/^\//, "");
    const ingest = `${u.protocol}//${u.host}/api/${projectId}/envelope/`;
    const header = JSON.stringify({
      sent_at: new Date().toISOString(),
      sdk: { name: "ghost-links-reporter", version: "0.1.0" },
      dsn,
    });
    const item = JSON.stringify({ type: "event" });
    const event = JSON.stringify({
      level: "error",
      platform: "node",
      exception: {
        values: [{ type: err.name, value: err.message.slice(0, 1024) }],
      },
      extra: ctx,
    });
    await fetch(ingest, {
      method: "POST",
      headers: { "Content-Type": "application/x-sentry-envelope" },
      body: `${header}\n${item}\n${event}\n`,
    });
  } catch (e) {
    logger.warn({ err: String(e) }, "error report delivery failed");
  }
}

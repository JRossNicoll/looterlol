import pino from "pino";
import { env } from "./env";

/**
 * Structured logger with hard redaction. Defense-in-depth: the raw secret is
 * never supposed to reach the server at all (it lives in the URL fragment),
 * but if any code path ever logs an object containing look-alike fields they
 * are censored before serialization.
 */
const SENSITIVE_KEYS = [
  "secret",
  "encodedSecret",
  "rawSecret",
  "fragment",
  "hash",
  "privateKey",
  "secretKey",
  "seed",
  "mnemonic",
  "authorization",
  "cookie",
];

export const logger = pino({
  level: env().LOG_LEVEL,
  redact: {
    paths: [
      ...SENSITIVE_KEYS,
      ...SENSITIVE_KEYS.map((k) => `*.${k}`),
      ...SENSITIVE_KEYS.map((k) => `*.*.${k}`),
      "req.headers.authorization",
      "req.headers.cookie",
      // Claim-related endpoints must not have their bodies logged at all;
      // this is a second layer in case a request logger is added later.
      "req.body",
      "body",
    ],
    censor: "[REDACTED]",
  },
  base: { service: "ghost-links-web" },
});

/** Strips URL fragments from any string before it can be logged. */
export function safeUrlForLogs(url: string): string {
  const i = url.indexOf("#");
  return i === -1 ? url : `${url.slice(0, i)}#[FRAGMENT-STRIPPED]`;
}

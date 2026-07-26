import { expect } from "vitest";

/**
 * Asserts that a Drizzle/postgres.js query rejects with a specific database
 * constraint violation.
 *
 * postgres.js truncates its `message` to the failing SQL, so the constraint
 * name lives in the error's other fields (`constraint_name`, `detail`,
 * `severity`, …). Matching only against `error.message` therefore fails even
 * when the database correctly rejected the row. This helper flattens the whole
 * error object so the assertion reflects what PostgreSQL actually reported.
 */
export async function expectDbViolation(
  promise: Promise<unknown>,
  pattern: RegExp,
): Promise<void> {
  let thrown: unknown;
  try {
    await promise;
  } catch (error) {
    thrown = error;
  }
  expect(thrown, "expected the query to be rejected by the database").toBeDefined();

  // Drizzle wraps the driver error, and postgres.js keeps the PostgreSQL
  // fields (constraint_name, detail, code, …) on the cause — walk the chain.
  const chain: Record<string, unknown>[] = [];
  let current: unknown = thrown;
  for (let depth = 0; current && typeof current === "object" && depth < 5; depth++) {
    chain.push(current as Record<string, unknown>);
    current = (current as { cause?: unknown }).cause;
  }

  const surface = chain
    .flatMap((err) => [
      err.message,
      err.constraint_name,
      err.constraint,
      err.detail,
      err.code,
      err.table_name,
      err.routine,
    ])
    .filter((value): value is string => typeof value === "string")
    .join(" | ");

  expect(surface, `database error did not match ${pattern}: ${surface}`).toMatch(pattern);
}

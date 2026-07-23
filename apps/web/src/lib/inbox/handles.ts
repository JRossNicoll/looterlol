const HANDLE_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const RESERVED_INBOX_HANDLES = new Set([
  "admin",
  "api",
  "app",
  "claim",
  "create",
  "dashboard",
  "docs",
  "ghost",
  "help",
  "inbox",
  "security",
  "support",
  "system",
]);

export function normalizeInboxHandle(value: string): string {
  const handle = value.trim().toLowerCase();
  if (handle.length < 3 || handle.length > 24) {
    throw new Error("handle must be 3 to 24 characters");
  }
  if (!HANDLE_RE.test(handle)) {
    throw new Error("use lowercase ASCII letters, numbers, and single hyphens only");
  }
  if (RESERVED_INBOX_HANDLES.has(handle)) throw new Error("handle is reserved");
  return handle;
}

export function isInboxHandle(value: string): boolean {
  try {
    normalizeInboxHandle(value);
    return true;
  } catch {
    return false;
  }
}

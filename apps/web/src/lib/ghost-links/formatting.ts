/**
 * Ghost Links — display-only formatting helpers.
 * No cryptocurrency arithmetic. Amount values are treated as opaque strings.
 */

/** Truncates a Solana address for display: "7JxK…3Qp4". */
export function truncateAddress(address: string, chars = 4): string {
  if (address.length <= chars * 2 + 1) return address
  return `${address.slice(0, chars)}…${address.slice(-chars)}`
}

/** Truncates a transaction signature for display. */
export function truncateSignature(signature: string): string {
  return truncateAddress(signature, 8)
}

/** Formats an ISO date string into a readable local date + time label. */
export function formatDateTime(iso: string): string {
  const date = new Date(iso)
  return date.toLocaleString(undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

/** Formats an ISO date string into a short local date label. */
export function formatDate(iso: string): string {
  const date = new Date(iso)
  return date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

/**
 * Formats the remaining time until an ISO timestamp as a compact countdown
 * label, e.g. "23h 41m" or "6d 12h". Returns "Expired" when in the past.
 */
export function formatCountdown(expiresAtIso: string, now: Date = new Date()): string {
  const diffMs = new Date(expiresAtIso).getTime() - now.getTime()
  if (diffMs <= 0) return 'Expired'

  const totalMinutes = Math.floor(diffMs / 60_000)
  const days = Math.floor(totalMinutes / 1_440)
  const hours = Math.floor((totalMinutes % 1_440) / 60)
  const minutes = totalMinutes % 60

  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${minutes}m`
  return `${minutes}m`
}

/** Human label for an expiry option. */
export function expiryOptionLabel(option: '1h' | '24h' | '7d' | '30d'): string {
  switch (option) {
    case '1h':
      return '1 hour'
    case '24h':
      return '24 hours'
    case '7d':
      return '7 days'
    case '30d':
      return '30 days'
  }
}

/** Computes the local expiry Date for an expiry option relative to now. */
export function expiryOptionDate(option: '1h' | '24h' | '7d' | '30d', now: Date = new Date()): Date {
  const ms: Record<typeof option, number> = {
    '1h': 3_600_000,
    '24h': 86_400_000,
    '7d': 604_800_000,
    '30d': 2_592_000_000,
  }
  return new Date(now.getTime() + ms[option])
}

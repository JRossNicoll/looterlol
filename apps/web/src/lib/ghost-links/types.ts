/**
 * Ghost Links — shared frontend type contracts.
 *
 * These types define the boundary between the visual components in this
 * design implementation and the real application logic (SDK, wallet,
 * API routes). All monetary values use string raw values — never
 * JavaScript floating-point arithmetic.
 */

export type Network = 'localnet' | 'devnet' | 'mainnet'

export type ClaimStatus =
  | 'active'
  | 'claimed'
  | 'expired'
  | 'refundable'
  | 'refunded'
  | 'invalid'

export type TransactionStage =
  | 'idle'
  | 'preparing'
  | 'awaiting-signature'
  | 'submitted'
  | 'confirming'
  | 'confirmed'
  | 'failed'

export type WalletStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'wrong-network'
  | 'unsupported'

export type TokenOption = {
  mint: string
  symbol: string
  name: string
  decimals: number
  iconUrl?: string
  balanceRaw?: string
  balanceFormatted?: string
  enabled: boolean
}

export type ExpiryOption = '1h' | '24h' | '7d' | '30d'

export type GhostClaimDisplay = {
  id: string
  claimAddress: string
  creatorAddress: string
  assetMint?: string
  symbol: string
  amountRaw: string
  amountFormatted: string
  createdAt: string
  expiresAt: string
  status: ClaimStatus
  transactionSignature?: string
  recoveryAvailable: boolean
}

/**
 * Safe claim-page private state. The actual private bearer seed lives only
 * in the URL fragment and MUST NEVER be passed to any component as a prop,
 * rendered on the server, logged, or sent anywhere.
 */
export type ClaimPrivateState = {
  bearerKeyAvailable: boolean
  locallyValidated: boolean
}

export type ClaimPageState =
  | 'loading'
  | 'valid'
  | 'missing-fragment'
  | 'invalid'
  | 'already-claimed'
  | 'expired'
  | 'refunded'
  | 'wrong-network'
  | 'rpc-unavailable'

export type CreateFormValues = {
  mint: string | null
  amountInput: string
  amountRaw?: string
  expiry: ExpiryOption
  privateNote: string
}

export type TransferSummaryData = {
  recipientReceives: string
  symbol: string
  protocolFee: string
  networkFee: string
  accountRent: string
  totalDebit: string
  expiresAtLabel: string
  refundAddress: string
  network: Network
  programAddress: string
}

export type WalletControlProps = {
  status: WalletStatus
  address?: string
  balanceLabel?: string
  onConnect?: () => void
  onDisconnect?: () => void
}

export type ClaimLinkDisplayProps = {
  maskedLink: string
  revealedLink?: string
  isRevealed: boolean
  isCopied: boolean
  onReveal: () => void
  onHide: () => void
  onCopy: () => void
}

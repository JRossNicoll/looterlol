/**
 * ============================================================
 * DEMO DATA — VISUAL PREVIEW ONLY
 * ============================================================
 * Everything in this file is fabricated placeholder data used
 * exclusively to preview the Ghost Links design system.
 *
 * Nothing here is a real address, signature, secret, or balance.
 * Production components must NEVER import from this file — real
 * data flows in through typed props from the existing SDK,
 * wallet, and API logic.
 * ============================================================
 */

import type { GhostClaimDisplay, TokenOption, TransferSummaryData } from './types'

export const DEMO_PROGRAM_ADDRESS = 'GhstLnkPr0gram1111111111111111111111111111'

export const DEMO_WALLET_ADDRESS = '7JxKf2mVznW4qLcAeRtY8uHb3dNs6PgXo9wEiM5kQp4'

export const DEMO_TX_SIGNATURE =
  '5UfDemoSig2qXvR8tKw1mJnLpYcE3aZbG6hNsV4oTiA9dCxWuB7yFgHkMrPeQjL1nSzVt2xKw8mYcR4bDgN6pTaEo'

/** Masked claim link. The bullets stand in for the private bearer portion. */
export const DEMO_MASKED_LINK = 'https://ghostlinks.app/claim/7Jx...Qp4#••••••••••••'

/** A "revealed" placeholder — still not a real secret, clearly demo. */
export const DEMO_REVEALED_LINK =
  'https://ghostlinks.app/claim/7JxKf2mQp4#demo-preview-not-a-real-secret'

export const DEMO_TOKENS: TokenOption[] = [
  {
    mint: 'So11111111111111111111111111111111111111112',
    symbol: 'SOL',
    name: 'Solana',
    decimals: 9,
    balanceRaw: '12480000000',
    balanceFormatted: '12.48',
    enabled: true,
  },
  {
    mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    symbol: 'USDC',
    name: 'USD Coin',
    decimals: 6,
    balanceRaw: '842190000',
    balanceFormatted: '842.19',
    enabled: true,
  },
  {
    mint: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
    symbol: 'USDT',
    name: 'Tether USD',
    decimals: 6,
    balanceRaw: '150000000',
    balanceFormatted: '150.00',
    enabled: true,
  },
  {
    mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    symbol: 'JUP',
    name: 'Jupiter',
    decimals: 6,
    balanceRaw: '0',
    balanceFormatted: '0',
    enabled: true,
  },
  {
    mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    symbol: 'BONK',
    name: 'Bonk',
    decimals: 5,
    enabled: false,
  },
]

export const DEMO_SUMMARY: TransferSummaryData = {
  recipientReceives: '2.5',
  symbol: 'SOL',
  protocolFee: '0.0025 SOL',
  networkFee: '~0.000005 SOL',
  accountRent: '0.00203928 SOL',
  totalDebit: '2.50454428 SOL',
  expiresAtLabel: 'Expires 24 July 2026 at 4:32 AM',
  refundAddress: DEMO_WALLET_ADDRESS,
  network: 'devnet',
  programAddress: DEMO_PROGRAM_ADDRESS,
}

function hoursFromNow(hours: number): string {
  return new Date(Date.now() + hours * 3_600_000).toISOString()
}

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3_600_000).toISOString()
}

export const DEMO_CLAIMS: GhostClaimDisplay[] = [
  {
    id: 'demo-claim-1',
    claimAddress: 'CLmA1DemoAddr111111111111111111111111111111',
    creatorAddress: DEMO_WALLET_ADDRESS,
    symbol: 'SOL',
    amountRaw: '2500000000',
    amountFormatted: '2.5',
    createdAt: hoursAgo(2),
    expiresAt: hoursFromNow(22),
    status: 'active',
    transactionSignature: DEMO_TX_SIGNATURE,
    recoveryAvailable: true,
  },
  {
    id: 'demo-claim-2',
    claimAddress: 'CLmA2DemoAddr222222222222222222222222222222',
    creatorAddress: DEMO_WALLET_ADDRESS,
    assetMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    symbol: 'USDC',
    amountRaw: '100000000',
    amountFormatted: '100.00',
    createdAt: hoursAgo(30),
    expiresAt: hoursFromNow(138),
    status: 'active',
    transactionSignature: DEMO_TX_SIGNATURE,
    recoveryAvailable: true,
  },
  {
    id: 'demo-claim-3',
    claimAddress: 'CLmA3DemoAddr333333333333333333333333333333',
    creatorAddress: DEMO_WALLET_ADDRESS,
    symbol: 'SOL',
    amountRaw: '500000000',
    amountFormatted: '0.5',
    createdAt: hoursAgo(72),
    expiresAt: hoursAgo(48),
    status: 'claimed',
    transactionSignature: DEMO_TX_SIGNATURE,
    recoveryAvailable: true,
  },
  {
    id: 'demo-claim-4',
    claimAddress: 'CLmA4DemoAddr444444444444444444444444444444',
    creatorAddress: DEMO_WALLET_ADDRESS,
    symbol: 'SOL',
    amountRaw: '10000000000',
    amountFormatted: '10',
    createdAt: hoursAgo(200),
    expiresAt: hoursAgo(8),
    status: 'refundable',
    transactionSignature: DEMO_TX_SIGNATURE,
    recoveryAvailable: true,
  },
  {
    id: 'demo-claim-5',
    claimAddress: 'CLmA5DemoAddr555555555555555555555555555555',
    creatorAddress: DEMO_WALLET_ADDRESS,
    assetMint: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
    symbol: 'USDT',
    amountRaw: '25000000',
    amountFormatted: '25.00',
    createdAt: hoursAgo(400),
    expiresAt: hoursAgo(230),
    status: 'refunded',
    transactionSignature: DEMO_TX_SIGNATURE,
    recoveryAvailable: false,
  },
  {
    id: 'demo-claim-6',
    claimAddress: 'CLmA6DemoAddr666666666666666666666666666666',
    creatorAddress: DEMO_WALLET_ADDRESS,
    symbol: 'SOL',
    amountRaw: '1250000000',
    amountFormatted: '1.25',
    createdAt: hoursAgo(500),
    expiresAt: hoursAgo(330),
    status: 'claimed',
    transactionSignature: DEMO_TX_SIGNATURE,
    recoveryAvailable: false,
  },
]

/** Demo claim used by the claim page preview. */
export const DEMO_INCOMING_CLAIM: GhostClaimDisplay = {
  id: 'demo-incoming-claim',
  claimAddress: 'CLmIncDemoAddr77777777777777777777777777777',
  creatorAddress: 'SndR9DemoCreator888888888888888888888888888',
  symbol: 'SOL',
  amountRaw: '2500000000',
  amountFormatted: '2.5',
  createdAt: hoursAgo(1),
  expiresAt: hoursFromNow(23),
  status: 'active',
  recoveryAvailable: false,
}

export const DEMO_PRIVATE_NOTE = 'Thanks for helping with the move — lunch is on me.'

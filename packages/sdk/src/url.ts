import {
  decodeSecret,
  encodeSecret,
  type ClaimSecret,
  type EncodedSecret,
  type PublicClaimId,
} from "@ghost-links/shared";

/**
 * Claim URL layout:  <origin>/claim/<publicClaimId>#<encodedSecret>
 *
 * The secret lives ONLY in the URL fragment. Browsers never transmit the
 * fragment in HTTP requests, so the server cannot observe it. Everything
 * before the '#' is public information (the claim PDA address).
 */
export function createClaimUrl(
  origin: string,
  publicClaimId: PublicClaimId,
  secret: ClaimSecret,
): string {
  const base = origin.replace(/\/+$/, "");
  if (!/^https?:\/\//.test(base)) throw new Error("origin must be an http(s) URL");
  return `${base}/claim/${publicClaimId}#${encodeSecret(secret)}`;
}

export interface ParsedClaimUrl {
  publicClaimId: PublicClaimId;
  /** null when the fragment was stripped (e.g. by a chat app or copy). */
  secret: ClaimSecret | null;
  encodedSecret: EncodedSecret | null;
}

export function parseClaimUrl(url: string): ParsedClaimUrl {
  const u = new URL(url);
  const match = u.pathname.match(/\/claim\/([1-9A-HJ-NP-Za-km-z]{32,44})\/?$/);
  if (!match || !match[1]) throw new Error("not a claim URL");
  const publicClaimId = match[1] as PublicClaimId;
  const fragment = u.hash.startsWith("#") ? u.hash.slice(1) : u.hash;
  if (!fragment) return { publicClaimId, secret: null, encodedSecret: null };
  const secret = decodeSecret(fragment); // throws on malformed fragments
  return {
    publicClaimId,
    secret,
    encodedSecret: fragment as EncodedSecret,
  };
}

const encoder = new TextEncoder();

/** Unambiguous u32-big-endian length-prefixed UTF-8 field encoding. */
export function canonicalFields(fields: readonly (string | number)[]): Uint8Array {
  const encoded = fields.map((field) => encoder.encode(String(field)));
  const length = encoded.reduce((total, field) => total + 4 + field.length, 0);
  const out = new Uint8Array(length);
  const view = new DataView(out.buffer);
  let offset = 0;
  for (const field of encoded) {
    view.setUint32(offset, field.length, false);
    offset += 4;
    out.set(field, offset);
    offset += field.length;
  }
  return out;
}

export function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

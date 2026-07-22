/** Minimal borsh-compatible primitives for the fixed program interface. */

export class ByteWriter {
  private chunks: Uint8Array[] = [];

  bytes(b: Uint8Array): this {
    this.chunks.push(b);
    return this;
  }

  u8(v: number): this {
    if (!Number.isInteger(v) || v < 0 || v > 0xff) throw new RangeError("u8 out of range");
    return this.bytes(Uint8Array.of(v));
  }

  u16(v: number): this {
    if (!Number.isInteger(v) || v < 0 || v > 0xffff) throw new RangeError("u16 out of range");
    const b = new Uint8Array(2);
    new DataView(b.buffer).setUint16(0, v, true);
    return this.bytes(b);
  }

  u64(v: bigint): this {
    if (v < 0n || v > 0xffffffffffffffffn) throw new RangeError("u64 out of range");
    const b = new Uint8Array(8);
    new DataView(b.buffer).setBigUint64(0, v, true);
    return this.bytes(b);
  }

  i64(v: bigint): this {
    if (v < -(2n ** 63n) || v >= 2n ** 63n) throw new RangeError("i64 out of range");
    const b = new Uint8Array(8);
    new DataView(b.buffer).setBigInt64(0, v, true);
    return this.bytes(b);
  }

  fixedBytes(b: Uint8Array, len: number): this {
    if (b.length !== len) throw new RangeError(`expected exactly ${len} bytes`);
    return this.bytes(b);
  }

  option<T>(v: T | null | undefined, write: (w: ByteWriter, v: T) => void): this {
    if (v === null || v === undefined) return this.u8(0);
    this.u8(1);
    write(this, v);
    return this;
  }

  build(): Uint8Array {
    const total = this.chunks.reduce((n, c) => n + c.length, 0);
    const out = new Uint8Array(total);
    let off = 0;
    for (const c of this.chunks) {
      out.set(c, off);
      off += c.length;
    }
    return out;
  }
}

export class ByteReader {
  private off = 0;
  constructor(private readonly buf: Uint8Array) {}

  u8(): number {
    const v = this.buf[this.off];
    if (v === undefined) throw new RangeError("buffer underrun");
    this.off += 1;
    return v;
  }

  u16(): number {
    const v = new DataView(this.buf.buffer, this.buf.byteOffset + this.off, 2).getUint16(0, true);
    this.off += 2;
    return v;
  }

  u64(): bigint {
    const v = new DataView(this.buf.buffer, this.buf.byteOffset + this.off, 8).getBigUint64(0, true);
    this.off += 8;
    return v;
  }

  i64(): bigint {
    const v = new DataView(this.buf.buffer, this.buf.byteOffset + this.off, 8).getBigInt64(0, true);
    this.off += 8;
    return v;
  }

  u32(): number {
    const v = new DataView(this.buf.buffer, this.buf.byteOffset + this.off, 4).getUint32(0, true);
    this.off += 4;
    return v;
  }

  fixedBytes(len: number): Uint8Array {
    if (this.off + len > this.buf.length) throw new RangeError("buffer underrun");
    const v = this.buf.slice(this.off, this.off + len);
    this.off += len;
    return v;
  }

  bool(): boolean {
    return this.u8() === 1;
  }
}

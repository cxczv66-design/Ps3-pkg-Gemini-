export interface ParsedPkgInfo {
  valid: boolean;
  magic: string;
  revisionLabel: 'Retail (0x8000)' | 'Debug (0x0000)' | 'Unknown';
  pkgTypeLabel: 'PS3' | 'PSP / PS Vita' | 'Unknown';
  headerSize: number;
  itemCount: number;
  totalSizeBytes: number;
  dataOffsetBytes: number;
  dataSizeBytes: number;
  contentId: string;
  sha1Hex: string;
  error?: string;
}

function readU16BE(buf: Uint8Array, off: number): number {
  return ((buf[off] << 8) | buf[off + 1]) >>> 0;
}

function readU32BE(buf: Uint8Array, off: number): number {
  return (
    ((buf[off] << 24) | (buf[off + 1] << 16) | (buf[off + 2] << 8) | buf[off + 3]) >>> 0
  );
}

function readU64BE(buf: Uint8Array, off: number): number {
  const hi = readU32BE(buf, off);
  const lo = readU32BE(buf, off + 4);
  return hi * 4294967296 + lo;
}

function writeU16BE(buf: Uint8Array, off: number, val: number): void {
  buf[off] = (val >>> 8) & 0xff;
  buf[off + 1] = val & 0xff;
}

function writeU32BE(buf: Uint8Array, off: number, val: number): void {
  buf[off] = (val >>> 24) & 0xff;
  buf[off + 1] = (val >>> 16) & 0xff;
  buf[off + 2] = (val >>> 8) & 0xff;
  buf[off + 3] = val & 0xff;
}

function rotl(n: number, bits: number): number {
  return ((n << bits) | (n >>> (32 - bits))) >>> 0;
}

/**
 * Pure TypeScript RFC 3174 SHA-1 implementation for synchronous PKG/file verification.
 */
export function computeSha1Hex(data: Uint8Array): string {
  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;

  const ml = data.length * 8;
  const paddedLen = Math.ceil((data.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(data, 0);
  padded[data.length] = 0x80;

  const hi = Math.floor(ml / 4294967296);
  const lo = ml >>> 0;
  writeU32BE(padded, paddedLen - 8, hi);
  writeU32BE(padded, paddedLen - 4, lo);

  const w = new Uint32Array(80);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = readU32BE(padded, offset + i * 4);
    }
    for (let i = 16; i < 80; i++) {
      w[i] = rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;

    for (let i = 0; i < 80; i++) {
      let f = 0;
      let k = 0;
      if (i < 20) {
        f = (b & c) | (~b & d);
        k = 0x5a827999;
      } else if (i < 40) {
        f = b ^ c ^ d;
        k = 0x6ed9eba1;
      } else if (i < 60) {
        f = (b & c) | (b & d) | (c & d);
        k = 0x8f1bbcdc;
      } else {
        f = b ^ c ^ d;
        k = 0xca62c1d6;
      }
      const temp = (rotl(a, 5) + f + e + k + w[i]) >>> 0;
      e = d;
      d = c;
      c = rotl(b, 30);
      b = a;
      a = temp;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
  }

  return [h0, h1, h2, h3, h4]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

/**
 * Parses a PlayStation 3 .PKG binary header (\x7fPKG).
 */
export function parsePkgBytes(bytes: Uint8Array): ParsedPkgInfo {
  const sha1Hex = computeSha1Hex(bytes);

  if (bytes.length < 0x80) {
    return {
      valid: false,
      magic: '',
      revisionLabel: 'Unknown',
      pkgTypeLabel: 'Unknown',
      headerSize: 0,
      itemCount: 0,
      totalSizeBytes: bytes.length,
      dataOffsetBytes: 0,
      dataSizeBytes: 0,
      contentId: '',
      sha1Hex,
      error: 'الملف أصغر من الحد الأدنى لترويسة PS3 PKG (128 بايت).',
    };
  }

  const isPkgMagic =
    bytes[0] === 0x7f &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4b &&
    bytes[3] === 0x47;

  const magic = `${bytes[0].toString(16).padStart(2, '0')} ${String.fromCharCode(
    bytes[1],
    bytes[2],
    bytes[3]
  )}`;

  if (!isPkgMagic) {
    return {
      valid: false,
      magic,
      revisionLabel: 'Unknown',
      pkgTypeLabel: 'Unknown',
      headerSize: 0,
      itemCount: 0,
      totalSizeBytes: bytes.length,
      dataOffsetBytes: 0,
      dataSizeBytes: 0,
      contentId: '',
      sha1Hex,
      error: 'ترويسة الملف لا تطابق صيغة PS3 PKG الرسمية (\\x7FPKG).',
    };
  }

  const pkgRev = readU16BE(bytes, 4);
  const pkgType = readU16BE(bytes, 6);
  const headerSize = readU32BE(bytes, 8);
  const itemCount = readU32BE(bytes, 0x14);
  const totalSizeBytes = readU64BE(bytes, 0x18);
  const dataOffsetBytes = readU64BE(bytes, 0x20);
  const dataSizeBytes = readU64BE(bytes, 0x28);

  const cidRaw = bytes.subarray(0x30, 0x60);
  const zeroIdx = cidRaw.indexOf(0);
  const cidSlice = zeroIdx >= 0 ? cidRaw.subarray(0, zeroIdx) : cidRaw;
  const contentId = new TextDecoder().decode(cidSlice).trim() || 'UNKNOWN-CONTENT-ID';

  const revisionLabel =
    pkgRev === 0x8000
      ? 'Retail (0x8000)'
      : pkgRev === 0x0000
      ? 'Debug (0x0000)'
      : 'Unknown';

  const pkgTypeLabel =
    pkgType === 0x0001
      ? 'PS3'
      : pkgType === 0x0002
      ? 'PSP / PS Vita'
      : 'Unknown';

  return {
    valid: true,
    magic: '7F PKG',
    revisionLabel,
    pkgTypeLabel,
    headerSize,
    itemCount,
    totalSizeBytes,
    dataOffsetBytes,
    dataSizeBytes,
    contentId,
    sha1Hex,
  };
}

/**
 * Generates a valid minimal PS3 PKG test header + payload for browser/CI verification.
 */
export function buildSamplePkgBytes(contentId: string, itemCount = 4): Uint8Array {
  const headerSize = 0xc0;
  const payloadSize = 64;
  const totalSize = headerSize + payloadSize;
  const buf = new Uint8Array(totalSize);

  buf[0] = 0x7f;
  buf[1] = 0x50;
  buf[2] = 0x4b;
  buf[3] = 0x47;
  writeU16BE(buf, 4, 0x8000); // Retail
  writeU16BE(buf, 6, 0x0001); // PS3
  writeU32BE(buf, 8, headerSize);
  writeU32BE(buf, 0x10, 0xc0); // metadata offset
  writeU32BE(buf, 0x14, itemCount);
  writeU32BE(buf, 0x1c, totalSize);
  writeU32BE(buf, 0x24, headerSize); // data offset
  writeU32BE(buf, 0x2c, payloadSize); // data size

  const enc = new TextEncoder().encode(contentId.slice(0, 36));
  buf.set(enc, 0x30);
  return buf;
}

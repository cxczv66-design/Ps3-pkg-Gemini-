import { computeSha1Hex, parsePkgBytes, type ParsedPkgInfo } from './pkgParser';

export interface PkgInputFile {
  path: string;
  data: Uint8Array | string;
  isDir?: boolean;
  isExec?: boolean;
}

export interface AutoPkgEntrySummary {
  path: string;
  sizeBytes: number;
  flagsHex: string;
  isDir: boolean;
  isExec: boolean;
}

export interface AutoPkgBuildOptions {
  titleId: string;
  contentId?: string;
  revision?: 'debug' | 'retail';
  files: PkgInputFile[];
  filename?: string;
}

export interface AutoPkgBuildResult {
  filename: string;
  bytes: Uint8Array;
  sha1Hex: string;
  trailerSha1Hex: string;
  itemCount: number;
  totalSizeBytes: number;
  dataOffsetBytes: number;
  dataSizeBytes: number;
  hasEboot: boolean;
  revision: 'debug' | 'retail';
  entries: AutoPkgEntrySummary[];
  parsedHeader: ParsedPkgInfo;
}

export interface UnpackedPkgInspection {
  valid: boolean;
  trailerSha1Valid: boolean;
  revision: 'debug' | 'retail' | 'unknown';
  contentId: string;
  entries: Array<{
    path: string;
    data: Uint8Array;
    flags: number;
    isDir: boolean;
    isExec: boolean;
  }>;
  error?: string;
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

function writeU64BE(buf: Uint8Array, off: number, val: number): void {
  const hi = Math.floor(val / 4294967296);
  const lo = val >>> 0;
  writeU32BE(buf, off, hi);
  writeU32BE(buf, off + 4, lo);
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

function align16(n: number): number {
  return (n + 15) & ~15;
}

function rotl(n: number, bits: number): number {
  return ((n << bits) | (n >>> (32 - bits))) >>> 0;
}

/**
 * Computes raw 20-byte SHA-1 digest synchronously with minimal allocations.
 */
export function computeSha1Raw(data: Uint8Array): Uint8Array {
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

  writeU32BE(padded, paddedLen - 8, Math.floor(ml / 4294967296));
  writeU32BE(padded, paddedLen - 4, ml >>> 0);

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

  const out = new Uint8Array(20);
  writeU32BE(out, 0, h0);
  writeU32BE(out, 4, h1);
  writeU32BE(out, 8, h2);
  writeU32BE(out, 12, h3);
  writeU32BE(out, 16, h4);
  return out;
}

/**
 * Fast zero-allocation PS3 Debug PKG keystream XOR (matches PSL1GHT pkg_crypt pattern:
 * 64-byte key derived from QA Digest + Data RIV, hashed block-by-block with incrementing
 * big-endian 64-bit counter at bytes 56..63).
 */
export function xorDebugPkgKeystream(
  data: Uint8Array,
  qaDigest16: Uint8Array,
  dataRiv16: Uint8Array
): Uint8Array {
  const out = new Uint8Array(data.length);
  const keyBlock = new Uint8Array(128);
  keyBlock.set(qaDigest16.subarray(0, 8), 0);
  keyBlock.set(qaDigest16.subarray(0, 8), 8);
  keyBlock.set(dataRiv16.subarray(0, 8), 16);
  keyBlock.set(dataRiv16.subarray(0, 8), 24);
  // Pre-pad SHA-1 fixed 64-byte message (512 bits) in second 64-byte block
  keyBlock[64] = 0x80;
  writeU32BE(keyBlock, 124, 512);

  const w = new Uint32Array(80);
  const blocks = Math.ceil(data.length / 16);

  for (let ctr = 0; ctr < blocks; ctr++) {
    writeU32BE(keyBlock, 56, Math.floor(ctr / 4294967296));
    writeU32BE(keyBlock, 60, ctr >>> 0);

    let h0 = 0x67452301;
    let h1 = 0xefcdab89;
    let h2 = 0x98badcfe;
    let h3 = 0x10325476;
    let h4 = 0xc3d2e1f0;

    for (let blk = 0; blk < 128; blk += 64) {
      for (let i = 0; i < 16; i++) {
        w[i] = readU32BE(keyBlock, blk + i * 4);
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

    const base = ctr * 16;
    const rem = Math.min(16, data.length - base);
    const words = [h0, h1, h2, h3];
    for (let j = 0; j < rem; j++) {
      const byte = (words[j >>> 2] >>> (24 - (j & 3) * 8)) & 0xff;
      out[base + j] = data[base + j] ^ byte;
    }
  }

  return out;
}

function buildMetadataSection(titleId: string, hasEboot: boolean, totalSizeBytes: number): Uint8Array {
  const enc = new TextEncoder();
  const titleIdBytes = enc.encode(titleId);
  const titleIdPaddedLen = align16(Math.max(16, titleIdBytes.length));

  const tlvChunks: Uint8Array[] = [];

  const pushTlv = (type: number, payload: Uint8Array) => {
    const chunk = new Uint8Array(8 + payload.length);
    writeU32BE(chunk, 0, type);
    writeU32BE(chunk, 4, payload.length);
    chunk.set(payload, 8);
    tlvChunks.push(chunk);
  };

  // 1: DRM Type = 3 (Free / Homebrew)
  const drm = new Uint8Array(4);
  writeU32BE(drm, 0, 3);
  pushTlv(1, drm);

  // 2: Content Type = 5 (GameExec) or 4 (GameData)
  const ctype = new Uint8Array(4);
  writeU32BE(ctype, 0, hasEboot ? 5 : 4);
  pushTlv(2, ctype);

  // 3: Package Flags = 0x0E (Debug/Homebrew compatible)
  const flags = new Uint8Array(4);
  writeU32BE(flags, 0, 0x0e);
  pushTlv(3, flags);

  // 4: Package Size
  const pkgSize = new Uint8Array(8);
  writeU64BE(pkgSize, 0, totalSizeBytes);
  pushTlv(4, pkgSize);

  // 10: Install Directory (Title ID)
  const dirBuf = new Uint8Array(titleIdPaddedLen);
  dirBuf.set(titleIdBytes, 0);
  pushTlv(10, dirBuf);

  const rawLen = tlvChunks.reduce((sum, c) => sum + c.length, 0);
  const alignedLen = align16(rawLen);
  const out = new Uint8Array(alignedLen);
  let pos = 0;
  for (const c of tlvChunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

/**
 * Automatically builds a genuine multi-file PS3 .PKG binary container:
 * - 0xC0 PS3 PKG Header (\x7fPKG)
 * - TLV Metadata block (DRM, Content Type, Flags, Package Size, Install Dir)
 * - 32-byte Item Entry Table + 16B-aligned paths & payloads (PARAM.SFO, ICON0.PNG, USRDIR/*, EBOOT.BIN)
 * - PS3 Debug SHA-1 XOR stream (for rev 0x0000) + QA Digest
 * - 32-byte PS3 SHA-1 verification trailer
 */
export function buildAutoPs3Pkg(options: AutoPkgBuildOptions): AutoPkgBuildResult {
  const cleanId =
    (options.titleId || 'CELLXMB01')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .padEnd(9, '0')
      .slice(0, 9);
  const contentId = (options.contentId || `UP0001-${cleanId}_00-0000000000000001`).slice(0, 48);
  const revision = options.revision ?? 'debug';
  const enc = new TextEncoder();

  // Deduplicate and automatically insert parent directories (e.g. USRDIR, USRDIR/covers)
  const seenDirs = new Set<string>();
  const normalizedEntries: Array<{
    path: string;
    pathBytes: Uint8Array;
    dataBytes: Uint8Array;
    isDir: boolean;
    isExec: boolean;
    flags: number;
  }> = [];

  for (const file of options.files) {
    const cleanPath = file.path.replace(/^\/+/, '').replace(/\\/g, '/');
    if (!cleanPath) continue;

    const parts = cleanPath.split('/');
    for (let d = 1; d < parts.length; d++) {
      const dirPath = parts.slice(0, d).join('/');
      if (!seenDirs.has(dirPath)) {
        seenDirs.add(dirPath);
        normalizedEntries.push({
          path: dirPath,
          pathBytes: enc.encode(dirPath),
          dataBytes: new Uint8Array(0),
          isDir: true,
          isExec: false,
          flags: 0x80000004,
        });
      }
    }

    if (file.isDir) {
      if (!seenDirs.has(cleanPath)) {
        seenDirs.add(cleanPath);
        normalizedEntries.push({
          path: cleanPath,
          pathBytes: enc.encode(cleanPath),
          dataBytes: new Uint8Array(0),
          isDir: true,
          isExec: false,
          flags: 0x80000004,
        });
      }
      continue;
    }

    const dataBytes = typeof file.data === 'string' ? enc.encode(file.data) : file.data;
    const isExec =
      Boolean(file.isExec) ||
      cleanPath.toUpperCase().endsWith('EBOOT.BIN') ||
      cleanPath.toUpperCase().endsWith('.SELF');
    const flags = isExec ? 0x80000001 : 0x80000003;

    normalizedEntries.push({
      path: cleanPath,
      pathBytes: enc.encode(cleanPath),
      dataBytes,
      isDir: false,
      isExec,
      flags,
    });
  }

  const hasEboot = normalizedEntries.some((e) => e.isExec && !e.isDir);
  const itemCount = normalizedEntries.length;

  // Layout Data Section: [Item Table (itemCount * 32)] [Aligned Names] [Aligned Payloads]
  const tableSize = itemCount * 32;
  let cursor = tableSize;
  const itemOffsets = normalizedEntries.map((entry) => {
    const nameOffset = cursor;
    cursor += align16(entry.pathBytes.length);
    const dataOffset = cursor;
    cursor += entry.isDir ? 0 : align16(entry.dataBytes.length);
    return { nameOffset, dataOffset };
  });

  const dataSizeBytes = align16(cursor);
  const dataSection = new Uint8Array(dataSizeBytes);

  for (let i = 0; i < normalizedEntries.length; i++) {
    const entry = normalizedEntries[i];
    const off = itemOffsets[i];
    const rowBase = i * 32;

    writeU32BE(dataSection, rowBase + 0x00, off.nameOffset);
    writeU32BE(dataSection, rowBase + 0x04, entry.pathBytes.length);
    writeU64BE(dataSection, rowBase + 0x08, off.dataOffset);
    writeU64BE(dataSection, rowBase + 0x10, entry.dataBytes.length);
    writeU32BE(dataSection, rowBase + 0x18, entry.flags);
    writeU32BE(dataSection, rowBase + 0x1c, 0);

    dataSection.set(entry.pathBytes, off.nameOffset);
    if (!entry.isDir && entry.dataBytes.length > 0) {
      dataSection.set(entry.dataBytes, off.dataOffset);
    }
  }

  const headerSize = 0xc0;
  // Build metadata with placeholder size first to know exact metadata length
  const tmpMeta = buildMetadataSection(cleanId, hasEboot, 0);
  const dataOffsetBytes = headerSize + tmpMeta.length;
  const trailerSize = 32;
  const totalSizeBytes = dataOffsetBytes + dataSizeBytes + trailerSize;
  const metadataBytes = buildMetadataSection(cleanId, hasEboot, totalSizeBytes);

  // QA Digest = first 16 bytes of SHA-1(unencrypted dataSection)
  const dataSha1Raw = computeSha1Raw(dataSection);
  const qaDigest16 = dataSha1Raw.subarray(0, 16);
  const dataRiv16 = computeSha1Raw(enc.encode(`${contentId}:${totalSizeBytes}`)).subarray(0, 16);

  const finalDataSection =
    revision === 'debug' ? xorDebugPkgKeystream(dataSection, qaDigest16, dataRiv16) : dataSection;

  const pkgBytes = new Uint8Array(totalSizeBytes);
  // Magic & Header
  pkgBytes[0] = 0x7f;
  pkgBytes[1] = 0x50;
  pkgBytes[2] = 0x4b;
  pkgBytes[3] = 0x47;
  writeU16BE(pkgBytes, 4, revision === 'debug' ? 0x0000 : 0x8000);
  writeU16BE(pkgBytes, 6, 0x0001); // PS3
  writeU32BE(pkgBytes, 8, headerSize);
  writeU32BE(pkgBytes, 12, 5); // metadata count
  writeU32BE(pkgBytes, 0x10, headerSize); // metadata offset
  writeU32BE(pkgBytes, 0x14, itemCount);
  writeU64BE(pkgBytes, 0x18, totalSizeBytes);
  writeU64BE(pkgBytes, 0x20, dataOffsetBytes);
  writeU64BE(pkgBytes, 0x28, dataSizeBytes);

  pkgBytes.set(enc.encode(contentId), 0x30);
  pkgBytes.set(qaDigest16, 0x60);
  pkgBytes.set(dataRiv16, 0x70);
  pkgBytes.set(qaDigest16, 0x80);

  // Metadata + Data
  pkgBytes.set(metadataBytes, headerSize);
  pkgBytes.set(finalDataSection, dataOffsetBytes);

  // 32-byte trailer: 20-byte SHA-1 of entire package prior to trailer + 12 zero bytes
  const bodySha1Raw = computeSha1Raw(pkgBytes.subarray(0, totalSizeBytes - trailerSize));
  pkgBytes.set(bodySha1Raw, totalSizeBytes - trailerSize);

  const trailerSha1Hex = Array.from(bodySha1Raw)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  const filename =
    options.filename ||
    `${cleanId.toLowerCase()}_autobuild_${revision === 'debug' ? 'debug' : 'retail'}.pkg`;

  return {
    filename,
    bytes: pkgBytes,
    sha1Hex: computeSha1Hex(pkgBytes),
    trailerSha1Hex,
    itemCount,
    totalSizeBytes,
    dataOffsetBytes,
    dataSizeBytes,
    hasEboot,
    revision,
    entries: normalizedEntries.map((e) => ({
      path: e.path,
      sizeBytes: e.dataBytes.length,
      flagsHex: `0x${e.flags.toString(16).toUpperCase()}`,
      isDir: e.isDir,
      isExec: e.isExec,
    })),
    parsedHeader: parsePkgBytes(pkgBytes),
  };
}

/**
 * Inspects and unpacks entries from an Auto-Built PS3 Debug/Retail PKG to verify integrity.
 */
export function inspectAutoPkgEntries(bytes: Uint8Array): UnpackedPkgInspection {
  const parsed = parsePkgBytes(bytes);
  if (!parsed.valid) {
    return {
      valid: false,
      trailerSha1Valid: false,
      revision: 'unknown',
      contentId: parsed.contentId,
      entries: [],
      error: parsed.error || 'PKG header invalid',
    };
  }

  const trailerOffset = bytes.length - 32;
  let trailerSha1Valid = false;
  if (trailerOffset >= parsed.dataOffsetBytes + parsed.dataSizeBytes) {
    const expected = computeSha1Raw(bytes.subarray(0, trailerOffset));
    const actual = bytes.subarray(trailerOffset, trailerOffset + 20);
    trailerSha1Valid = expected.every((v, idx) => v === actual[idx]);
  }

  const revision = parsed.revisionLabel.startsWith('Debug')
    ? 'debug'
    : parsed.revisionLabel.startsWith('Retail')
    ? 'retail'
    : 'unknown';

  const rawSlice = bytes.subarray(
    parsed.dataOffsetBytes,
    parsed.dataOffsetBytes + parsed.dataSizeBytes
  );
  const plainData =
    revision === 'debug'
      ? xorDebugPkgKeystream(rawSlice, bytes.subarray(0x60, 0x70), bytes.subarray(0x70, 0x80))
      : rawSlice;

  const dec = new TextDecoder();
  const entries: UnpackedPkgInspection['entries'] = [];
  for (let i = 0; i < parsed.itemCount; i++) {
    const row = i * 32;
    if (row + 32 > plainData.length) break;
    const nameOffset = readU32BE(plainData, row + 0x00);
    const nameSize = readU32BE(plainData, row + 0x04);
    const dataOffset = readU64BE(plainData, row + 0x08);
    const dataSize = readU64BE(plainData, row + 0x10);
    const flags = readU32BE(plainData, row + 0x18);

    const path = dec.decode(plainData.subarray(nameOffset, nameOffset + nameSize));
    const isDir = (flags & 0x0f) === 0x04;
    const isExec = (flags & 0x0f) === 0x01 || (flags & 0x0f) === 0x02;
    const data = isDir ? new Uint8Array(0) : plainData.slice(dataOffset, dataOffset + dataSize);

    entries.push({ path, data, flags, isDir, isExec });
  }

  return {
    valid: true,
    trailerSha1Valid,
    revision,
    contentId: parsed.contentId,
    entries,
  };
}

import { crc32 } from './zip';

function writeU32BE(buf: Uint8Array, offset: number, val: number): void {
  buf[offset] = (val >>> 24) & 0xff;
  buf[offset + 1] = (val >>> 16) & 0xff;
  buf[offset + 2] = (val >>> 8) & 0xff;
  buf[offset + 3] = val & 0xff;
}

function adler32(data: Uint8Array): number {
  let a = 1;
  let b = 0;
  const MOD = 65521;
  for (let i = 0; i < data.length; i++) {
    a = (a + data[i]) % MOD;
    b = (b + a) % MOD;
  }
  return ((b << 16) | a) >>> 0;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  writeU32BE(chunk, 0, data.length);
  chunk[4] = type.charCodeAt(0);
  chunk[5] = type.charCodeAt(1);
  chunk[6] = type.charCodeAt(2);
  chunk[7] = type.charCodeAt(3);
  chunk.set(data, 8);
  const crc = crc32(chunk.subarray(4, 8 + data.length));
  writeU32BE(chunk, 8 + data.length, crc);
  return chunk;
}

/**
 * Encodes an RGBA pixel buffer into a valid PNG byte stream using stored DEFLATE blocks.
 */
export function encodeRgbaPng(width: number, height: number, rgba: Uint8Array): Uint8Array {
  const rowBytes = width * 4 + 1; // +1 filter byte per scanline
  const rawScanlines = new Uint8Array(height * rowBytes);
  for (let y = 0; y < height; y++) {
    const dstStart = y * rowBytes;
    rawScanlines[dstStart] = 0; // Filter type 0 (None)
    rawScanlines.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), dstStart + 1);
  }

  // Split into max 65535-byte stored DEFLATE blocks
  const MAX_BLOCK = 65535;
  const blockCount = Math.max(1, Math.ceil(rawScanlines.length / MAX_BLOCK));
  const zlibParts: Uint8Array[] = [new Uint8Array([0x78, 0x01])]; // zlib header

  for (let i = 0; i < blockCount; i++) {
    const start = i * MAX_BLOCK;
    const end = Math.min(rawScanlines.length, start + MAX_BLOCK);
    const slice = rawScanlines.subarray(start, end);
    const len = slice.length;
    const nlen = (~len) & 0xffff;
    const isFinal = i === blockCount - 1 ? 1 : 0;

    const blockHeader = new Uint8Array(5 + len);
    blockHeader[0] = isFinal;
    blockHeader[1] = len & 0xff;
    blockHeader[2] = (len >>> 8) & 0xff;
    blockHeader[3] = nlen & 0xff;
    blockHeader[4] = (nlen >>> 8) & 0xff;
    blockHeader.set(slice, 5);
    zlibParts.push(blockHeader);
  }

  const adlerBuf = new Uint8Array(4);
  writeU32BE(adlerBuf, 0, adler32(rawScanlines));
  zlibParts.push(adlerBuf);

  const idatLen = zlibParts.reduce((s, p) => s + p.length, 0);
  const idatPayload = new Uint8Array(idatLen);
  let cursor = 0;
  for (const part of zlibParts) {
    idatPayload.set(part, cursor);
    cursor += part.length;
  }

  const ihdr = new Uint8Array(13);
  writeU32BE(ihdr, 0, width);
  writeU32BE(ihdr, 4, height);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const cIhdr = makePngChunk('IHDR', ihdr);
  const cIdat = makePngChunk('IDAT', idatPayload);
  const cIend = makePngChunk('IEND', new Uint8Array(0));

  const out = new Uint8Array(sig.length + cIhdr.length + cIdat.length + cIend.length);
  let p = 0;
  out.set(sig, p);
  p += sig.length;
  out.set(cIhdr, p);
  p += cIhdr.length;
  out.set(cIdat, p);
  p += cIdat.length;
  out.set(cIend, p);
  return out;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [37, 99, 235];
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return [37, 99, 235];
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

/**
 * Generates an official PS3 XMB ICON0.PNG (320x176) or PIC1.PNG (640x360)
 * featuring obsidian dark slate gradients, harmonic accent waves, and a clean emblem.
 */
export function generatePs3ArtworkPng(
  width: number,
  height: number,
  accentHex: string
): Uint8Array {
  const rgba = new Uint8Array(width * height * 4);
  const [ar, ag, ab] = hexToRgb(accentHex);

  const cx = width * 0.5;
  const cy = height * 0.5;

  for (let y = 0; y < height; y++) {
    const ny = y / height;
    const wave1 = Math.sin((ny * 2 + 0.15) * Math.PI);
    for (let x = 0; x < width; x++) {
      const nx = x / width;
      const idx = (y * width + x) * 4;

      // Obsidian gradient base (#090D16 -> #111827)
      let r = 9 + nx * 8;
      let g = 13 + ny * 11;
      let b = 22 + (1 - ny) * 16;

      // XMB flowing ribbon highlight
      const ribbonCenter = 0.56 + 0.14 * Math.sin(nx * 5.2) + 0.04 * wave1;
      const distRibbon = Math.abs(ny - ribbonCenter);
      if (distRibbon < 0.12) {
        const intensity = Math.pow(1 - distRibbon / 0.12, 2) * 0.65;
        r += ar * intensity;
        g += ag * intensity;
        b += ab * intensity;
      }

      // Subtle architectural frame border (2px)
      if (x < 2 || x >= width - 2 || y < 2 || y >= height - 2) {
        r = r * 0.5 + ar * 0.5;
        g = g * 0.5 + ag * 0.5;
        b = b * 0.5 + ab * 0.5;
      }

      // Center diamond/cell emblem on ICON0
      const dx = Math.abs(x - cx) / (width * 0.14);
      const dy = Math.abs(y - cy) / (height * 0.28);
      const manhattan = dx + dy;
      if (manhattan < 1.0 && manhattan > 0.72) {
        r = r * 0.25 + ar * 0.75;
        g = g * 0.25 + ag * 0.75;
        b = b * 0.25 + ab * 0.75;
      } else if (manhattan <= 0.35) {
        r = 241;
        g = 245;
        b = 249;
      }

      rgba[idx] = Math.min(255, Math.round(r));
      rgba[idx + 1] = Math.min(255, Math.round(g));
      rgba[idx + 2] = Math.min(255, Math.round(b));
      rgba[idx + 3] = 255;
    }
  }

  return encodeRgbaPng(width, height, rgba);
}

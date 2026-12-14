import type { SfoConfig } from '../types/ps3';

interface RawSfoEntry {
  key: string;
  format: 0x0204 | 0x0404; // 0x0204 = UTF-8 null-terminated, 0x0404 = uint32
  value: string | number;
  maxLen: number;
}

function align4(n: number): number {
  return (n + 3) & ~3;
}

function writeUint16LE(buf: Uint8Array, offset: number, value: number): void {
  buf[offset] = value & 0xff;
  buf[offset + 1] = (value >>> 8) & 0xff;
}

function writeUint32LE(buf: Uint8Array, offset: number, value: number): void {
  buf[offset] = value & 0xff;
  buf[offset + 1] = (value >>> 8) & 0xff;
  buf[offset + 2] = (value >>> 16) & 0xff;
  buf[offset + 3] = (value >>> 24) & 0xff;
}

/**
 * Generates a real PlayStation 3 PARAM.SFO binary buffer ("\x00PSF" v1.1).
 * Entries are sorted lexicographically by key as required by PS3 LV2/XMB.
 */
export function buildParamSfoBytes(config: SfoConfig): Uint8Array {
  const encoder = new TextEncoder();

  const entries: RawSfoEntry[] = [
    { key: 'APP_VER', format: 0x0204, value: config.appVer.trim() || '01.00', maxLen: 8 },
    { key: 'ATTRIBUTE', format: 0x0404, value: config.remotePlay ? 0x01 : 0x00, maxLen: 4 },
    { key: 'BOOTABLE', format: 0x0404, value: config.bootable ? 1 : 0, maxLen: 4 },
    { key: 'CATEGORY', format: 0x0204, value: config.category, maxLen: 4 },
    { key: 'PS3_SYSTEM_VER', format: 0x0204, value: config.ps3SystemVer.trim() || '04.9000', maxLen: 8 },
    { key: 'RESOLUTION', format: 0x0404, value: config.resolutionFlags >>> 0, maxLen: 4 },
    { key: 'SOUND_FORMAT', format: 0x0404, value: config.soundFormat >>> 0, maxLen: 4 },
    { key: 'TITLE', format: 0x0204, value: config.title.trim() || 'CellXMB Homebrew', maxLen: 128 },
    { key: 'TITLE_ID', format: 0x0204, value: config.titleId.trim().toUpperCase().slice(0, 9) || 'CELLXMB01', maxLen: 16 },
  ];

  entries.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

  const headerSize = 20;
  const indexTableSize = entries.length * 16;

  const keyBytesList = entries.map((e) => encoder.encode(`${e.key}\0`));
  let rawKeyTableLen = 0;
  const keyOffsets: number[] = [];
  for (const kb of keyBytesList) {
    keyOffsets.push(rawKeyTableLen);
    rawKeyTableLen += kb.length;
  }
  const keyTableOffset = headerSize + indexTableSize;
  const keyTablePaddedLen = align4(rawKeyTableLen);
  const dataTableOffset = keyTableOffset + keyTablePaddedLen;

  const dataPayloads: Uint8Array[] = [];
  const dataLengths: number[] = [];
  const dataOffsets: number[] = [];
  let currentDataOffset = 0;

  for (const entry of entries) {
    dataOffsets.push(currentDataOffset);
    if (entry.format === 0x0404) {
      const valBuf = new Uint8Array(4);
      writeUint32LE(valBuf, 0, Number(entry.value) >>> 0);
      dataPayloads.push(valBuf);
      dataLengths.push(4);
      currentDataOffset += 4;
    } else {
      const encoded = encoder.encode(String(entry.value));
      const usedLen = Math.min(encoded.length + 1, entry.maxLen);
      const valBuf = new Uint8Array(entry.maxLen);
      valBuf.set(encoded.subarray(0, Math.max(0, usedLen - 1)), 0);
      dataPayloads.push(valBuf);
      dataLengths.push(usedLen);
      currentDataOffset += align4(entry.maxLen);
    }
  }

  const totalSize = dataTableOffset + currentDataOffset;
  const out = new Uint8Array(totalSize);

  // Magic: "\x00PSF"
  out[0] = 0x00;
  out[1] = 0x50;
  out[2] = 0x53;
  out[3] = 0x46;
  // Version 1.1 (0x00000101 LE)
  writeUint32LE(out, 4, 0x00000101);
  writeUint32LE(out, 8, keyTableOffset);
  writeUint32LE(out, 12, dataTableOffset);
  writeUint32LE(out, 16, entries.length);

  for (let i = 0; i < entries.length; i++) {
    const idxOffset = headerSize + i * 16;
    const e = entries[i];
    writeUint16LE(out, idxOffset, keyOffsets[i]);
    writeUint16LE(out, idxOffset + 2, e.format);
    writeUint32LE(out, idxOffset + 4, dataLengths[i]);
    writeUint32LE(out, idxOffset + 8, e.maxLen);
    writeUint32LE(out, idxOffset + 12, dataOffsets[i]);

    out.set(keyBytesList[i], keyTableOffset + keyOffsets[i]);
    out.set(dataPayloads[i], dataTableOffset + dataOffsets[i]);
  }

  return out;
}

export function formatHexPreview(bytes: Uint8Array, maxBytes = 128): string {
  const slice = bytes.subarray(0, maxBytes);
  const lines: string[] = [];
  for (let i = 0; i < slice.length; i += 16) {
    const row = slice.subarray(i, i + 16);
    const addr = i.toString(16).padStart(4, '0').toUpperCase();
    const hex = Array.from(row)
      .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
      .join(' ');
    const ascii = Array.from(row)
      .map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : '.'))
      .join('');
    lines.push(`${addr}  ${hex.padEnd(47, ' ')}  ${ascii}`);
  }
  return lines.join('\n');
}

function readUint16LE(buf: Uint8Array, offset: number): number {
  return (buf[offset] | (buf[offset + 1] << 8)) >>> 0;
}

function readUint32LE(buf: Uint8Array, offset: number): number {
  return (
    (buf[offset] |
      (buf[offset + 1] << 8) |
      (buf[offset + 2] << 16) |
      (buf[offset + 3] << 24)) >>>
    0
  );
}

/**
 * Parses an existing PlayStation 3 PARAM.SFO binary buffer ("\x00PSF") into SfoConfig.
 */
export function parseParamSfoBytes(
  bytes: Uint8Array
):
  | { ok: true; config: SfoConfig; entryCount: number }
  | { ok: false; error: string } {
  if (bytes.length < 20) {
    return { ok: false, error: 'الملف أصغر من ترويسة PARAM.SFO (20 بايت).' };
  }
  if (bytes[0] !== 0x00 || bytes[1] !== 0x50 || bytes[2] !== 0x53 || bytes[3] !== 0x46) {
    return { ok: false, error: 'ترويسة الملف لا تطابق صيغة \\x00PSF الرسمية.' };
  }

  const keyTableOffset = readUint32LE(bytes, 8);
  const dataTableOffset = readUint32LE(bytes, 12);
  const entryCount = readUint32LE(bytes, 16);

  if (
    entryCount > 256 ||
    keyTableOffset > bytes.length ||
    dataTableOffset > bytes.length ||
    20 + entryCount * 16 > bytes.length
  ) {
    return { ok: false, error: 'جدول فهارس PARAM.SFO تالف أو غير مكتمل.' };
  }

  const decoder = new TextDecoder();
  const strValues: Record<string, string> = {};
  const numValues: Record<string, number> = {};

  for (let i = 0; i < entryCount; i++) {
    const idxOff = 20 + i * 16;
    const keyRelOff = readUint16LE(bytes, idxOff);
    const dataFmt = readUint16LE(bytes, idxOff + 2);
    const dataLen = readUint32LE(bytes, idxOff + 4);
    const dataRelOff = readUint32LE(bytes, idxOff + 12);

    const keyStart = keyTableOffset + keyRelOff;
    let keyEnd = keyStart;
    while (keyEnd < dataTableOffset && keyEnd < bytes.length && bytes[keyEnd] !== 0) {
      keyEnd++;
    }
    const key = decoder.decode(bytes.subarray(keyStart, keyEnd));

    const dataStart = dataTableOffset + dataRelOff;
    if (dataStart >= bytes.length) continue;

    if (dataFmt === 0x0404 && dataStart + 4 <= bytes.length) {
      numValues[key] = readUint32LE(bytes, dataStart);
    } else {
      const slice = bytes.subarray(dataStart, Math.min(bytes.length, dataStart + dataLen));
      const zero = slice.indexOf(0);
      strValues[key] = decoder.decode(zero >= 0 ? slice.subarray(0, zero) : slice);
    }
  }

  const rawCat = (strValues.CATEGORY || 'HG').slice(0, 2);
  const category: SfoConfig['category'] =
    rawCat === 'DG' || rawCat === 'HM' || rawCat === 'AP' ? rawCat : 'HG';

  return {
    ok: true,
    entryCount,
    config: {
      title: strValues.TITLE || 'CellXMB Homebrew',
      titleId: (strValues.TITLE_ID || 'CELLXMB01').toUpperCase().slice(0, 9),
      appVer: strValues.APP_VER || '01.00',
      ps3SystemVer: strValues.PS3_SYSTEM_VER || '04.9000',
      category,
      resolutionFlags: numValues.RESOLUTION ?? 0x3f,
      soundFormat: numValues.SOUND_FORMAT ?? 0x17,
      remotePlay: ((numValues.ATTRIBUTE ?? 0) & 0x01) !== 0,
      bootable: (numValues.BOOTABLE ?? 1) !== 0,
    },
  };
}

/**
 * Generates an Artemis PS3 NetCheat (.ncl) / patch manifest from enabled mods.
 */
export function buildArtemisNclScript(
  title: string,
  titleId: string,
  mods: Array<{ label: string; type: string; enabled: boolean }>
): string {
  const enabledMods = mods.filter((m) => m.enabled);
  const lines = [
    `# CellXMB Studio — Artemis / Patch Script`,
    `# Title: ${title}`,
    `# TitleID: ${titleId}`,
    ``,
  ];
  if (enabledMods.length === 0) {
    lines.push('# No active patches enabled.');
  } else {
    enabledMods.forEach((mod, idx) => {
      lines.push(`[${mod.label}]`);
      lines.push(`// Mode: ${mod.type} | Slot #${idx + 1}`);
      lines.push(`0 00000000 00000000`);
      lines.push('');
    });
  }
  return lines.join('\n');
}


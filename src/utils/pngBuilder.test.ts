import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeRgbaPng, generatePs3ArtworkPng } from './pngBuilder';

test('encodeRgbaPng outputs valid PNG signature, IHDR dimensions, and IEND chunk', () => {
  const rgba = new Uint8Array(4 * 2 * 4).fill(255);
  const png = encodeRgbaPng(4, 2, rgba);

  // PNG magic signature
  assert.deepEqual(Array.from(png.subarray(0, 8)), [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  // IHDR chunk at offset 12..15
  assert.equal(new TextDecoder().decode(png.subarray(12, 16)), 'IHDR');
  // Width = 4 (big-endian at offset 16..19), Height = 2 (offset 20..23)
  assert.equal(png[19], 4);
  assert.equal(png[23], 2);
  // IEND near end
  assert.equal(new TextDecoder().decode(png.subarray(png.length - 8, png.length - 4)), 'IEND');
});

test('generatePs3ArtworkPng produces standard 320x176 ICON0 PNG buffer', () => {
  const icon = generatePs3ArtworkPng(320, 176, '#2563EB');
  assert.equal(icon[0], 0x89);
  assert.equal(icon[1], 0x50);
  // 320 = 0x0140, 176 = 0x00B0
  assert.equal(icon[18], 0x01);
  assert.equal(icon[19], 0x40);
  assert.equal(icon[22], 0x00);
  assert.equal(icon[23], 0xb0);
});

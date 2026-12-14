import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSamplePkgBytes, computeSha1Hex, parsePkgBytes } from './pkgParser';

test('computeSha1Hex matches RFC 3174 standard vector for "abc"', () => {
  const bytes = new TextEncoder().encode('abc');
  assert.equal(computeSha1Hex(bytes), 'a9993e364706816aba3e25717850c26c9cd0d89d');
});

test('parsePkgBytes extracts PS3 Retail PKG metadata and Content ID', () => {
  const sample = buildSamplePkgBytes('UP0001-CELLXMB01_00-0000000000000001', 6);
  const parsed = parsePkgBytes(sample);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.magic, '7F PKG');
  assert.equal(parsed.revisionLabel, 'Retail (0x8000)');
  assert.equal(parsed.pkgTypeLabel, 'PS3');
  assert.equal(parsed.itemCount, 6);
  assert.equal(parsed.contentId, 'UP0001-CELLXMB01_00-0000000000000001');
  assert.equal(parsed.sha1Hex.length, 40);
});

test('parsePkgBytes rejects non-PKG binary payloads cleanly', () => {
  const bad = new Uint8Array(256).fill(0x41);
  const parsed = parsePkgBytes(bad);
  assert.equal(parsed.valid, false);
  assert.ok(parsed.error);
});

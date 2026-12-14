import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildArtemisNclScript,
  buildParamSfoBytes,
  formatHexPreview,
  parseParamSfoBytes,
} from './sfoBuilder';

test('buildParamSfoBytes outputs valid PSF header and version 1.1', () => {
  const bytes = buildParamSfoBytes({
    title: 'CellXMB Studio',
    titleId: 'CELLXMB01',
    appVer: '01.00',
    ps3SystemVer: '04.9000',
    category: 'HG',
    resolutionFlags: 0x3f,
    soundFormat: 0x17,
    remotePlay: true,
    bootable: true,
  });

  assert.equal(bytes[0], 0x00);
  assert.equal(bytes[1], 0x50);
  assert.equal(bytes[2], 0x53);
  assert.equal(bytes[3], 0x46);

  const count = bytes[16] | (bytes[17] << 8) | (bytes[18] << 16) | (bytes[19] << 24);
  assert.equal(count, 9);

  const parsed = parseParamSfoBytes(bytes);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.entryCount, 9);
    assert.equal(parsed.config.title, 'CellXMB Studio');
    assert.equal(parsed.config.titleId, 'CELLXMB01');
    assert.equal(parsed.config.ps3SystemVer, '04.9000');
    assert.equal(parsed.config.remotePlay, true);
    assert.equal(parsed.config.bootable, true);
  }
});

test('parseParamSfoBytes rejects invalid buffers cleanly', () => {
  const res = parseParamSfoBytes(new Uint8Array([1, 2, 3, 4]));
  assert.equal(res.ok, false);
});

test('formatHexPreview formats readable hex dump rows and Artemis script builds cleanly', () => {
  const sample = new Uint8Array([0x00, 0x50, 0x53, 0x46, 0x01, 0x01, 0x00, 0x00]);
  const dump = formatHexPreview(sample, 16);
  assert.equal(dump.startsWith('0000  00 50 53 46'), true);
  assert.equal(dump.includes('.PSF'), true);

  const ncl = buildArtemisNclScript('Stellar Drift', 'STLR00401', [
    { label: '60 FPS Unlock', type: 'EBOOT', enabled: true },
    { label: 'Disabled Patch', type: 'CONFIG', enabled: false },
  ]);
  assert.equal(ncl.includes('STLR00401'), true);
  assert.equal(ncl.includes('[60 FPS Unlock]'), true);
  assert.equal(ncl.includes('Disabled Patch'), false);
});

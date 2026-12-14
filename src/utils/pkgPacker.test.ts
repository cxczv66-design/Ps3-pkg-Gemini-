import test from 'node:test';
import assert from 'node:assert/strict';
import { buildParamSfoBytes } from './sfoBuilder';
import { generatePs3ArtworkPng } from './pngBuilder';
import { buildAutoPs3Pkg, inspectAutoPkgEntries } from './pkgPacker';

test('buildAutoPs3Pkg packs PARAM.SFO, ICON0.PNG, USRDIR/repo_cache.json and round-trips cleanly', () => {
  const sfo = buildParamSfoBytes({
    title: 'CellXMB Auto Store',
    titleId: 'CELLXMB01',
    appVer: '01.00',
    ps3SystemVer: '04.9000',
    category: 'HG',
    resolutionFlags: 0x3f,
    soundFormat: 0x17,
    remotePlay: true,
    bootable: true,
  });
  const icon = generatePs3ArtworkPng(320, 176, '#2563EB');
  const repoJson = JSON.stringify({ totalItems: 10035, items: [{ title: 'Stellar Drift' }] });

  const built = buildAutoPs3Pkg({
    titleId: 'CELLXMB01',
    revision: 'debug',
    filename: 'cellxmb_autobuild.pkg',
    files: [
      { path: 'PARAM.SFO', data: sfo },
      { path: 'ICON0.PNG', data: icon },
      { path: 'USRDIR/repo_cache.json', data: repoJson },
    ],
  });

  assert.equal(built.filename, 'cellxmb_autobuild.pkg');
  assert.equal(built.parsedHeader.valid, true);
  assert.equal(built.parsedHeader.revisionLabel, 'Debug (0x0000)');
  assert.equal(built.parsedHeader.pkgTypeLabel, 'PS3');
  assert.equal(built.hasEboot, false);
  // Expect USRDIR directory + 3 files = 4 entries
  assert.equal(built.itemCount, 4);
  assert.equal(built.sha1Hex.length, 40);

  const inspected = inspectAutoPkgEntries(built.bytes);
  assert.equal(inspected.valid, true);
  assert.equal(inspected.trailerSha1Valid, true);
  assert.equal(inspected.entries.length, 4);

  const extractedJson = inspected.entries.find((e) => e.path === 'USRDIR/repo_cache.json');
  assert.ok(extractedJson);
  assert.equal(new TextDecoder().decode(extractedJson.data), repoJson);

  const extractedSfo = inspected.entries.find((e) => e.path === 'PARAM.SFO');
  assert.ok(extractedSfo);
  assert.equal(extractedSfo.data[0], 0x00);
  assert.equal(extractedSfo.data[1], 0x50); // 'P'
});

test('buildAutoPs3Pkg marks package executable when USRDIR/EBOOT.BIN is bundled', () => {
  const fakeElf = new Uint8Array([0x53, 0x43, 0x45, 0x00, 1, 2, 3, 4]); // SCE\0
  const built = buildAutoPs3Pkg({
    titleId: 'AUTOXMB99',
    revision: 'debug',
    files: [
      { path: 'PARAM.SFO', data: new Uint8Array([0, 0x50, 0x53, 0x46]) },
      { path: 'USRDIR/EBOOT.BIN', data: fakeElf, isExec: true },
    ],
  });

  assert.equal(built.hasEboot, true);
  const inspected = inspectAutoPkgEntries(built.bytes);
  assert.equal(inspected.valid, true);
  assert.equal(inspected.trailerSha1Valid, true);
  const eboot = inspected.entries.find((e) => e.path === 'USRDIR/EBOOT.BIN');
  assert.ok(eboot);
  assert.equal(eboot.isExec, true);
  assert.deepEqual(eboot.data, fakeElf);
});

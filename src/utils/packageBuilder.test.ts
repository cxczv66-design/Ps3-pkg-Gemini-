import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_CATALOG } from '../data/catalog';
import { parsePkgBytes } from './pkgParser';
import { inspectAutoPkgEntries } from './pkgPacker';
import {
  buildAutoBuildPkgFromCatalog,
  buildDownloadArtifactForItem,
  buildUsbStarterPack,
} from './packageBuilder';

test('buildDownloadArtifactForItem builds valid PKG header with matching SHA-1', () => {
  const item = INITIAL_CATALOG[0];
  const pkg = buildDownloadArtifactForItem(item, 'PKG');
  assert.ok(pkg.filename.endsWith('.pkg'));
  const parsed = parsePkgBytes(pkg.bytes);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.sha1Hex, pkg.sha1Hex);
});

test('buildDownloadArtifactForItem builds valid ZIP ps3netsrv kit for ISO/ROM formats', () => {
  const item = INITIAL_CATALOG[0];
  const zip = buildDownloadArtifactForItem(item, 'ISO');
  assert.ok(zip.filename.endsWith('_ISO.zip'));
  assert.equal(zip.bytes[0], 0x50); // 'P'
  assert.equal(zip.bytes[1], 0x4b); // 'K'
  assert.equal(zip.sha1Hex.length, 40);
});

test('buildUsbStarterPack packs PARAM.SFO, covers, PKG manifest, and custom items in repo_cache.json', () => {
  const customItem = {
    ...INITIAL_CATALOG[0],
    id: 'user-custom-1',
    title: 'My Custom Backup',
    titleId: 'BLES99999',
  };
  const pack = buildUsbStarterPack(
    [customItem, ...INITIAL_CATALOG.slice(0, 5)],
    {
      repoName: 'cellxmb-store',
      appName: 'CellXMB Store',
      titleId: 'CELLXMB01',
      version: '01.00',
      firmwareTarget: 'CFW & HEN Universal',
      defaultRepoUrl: 'https://example.com/repo.json',
      includeNetsrvClient: true,
      includeWebmanBridge: true,
      includeSfoPatcher: true,
      includeRetroLauncher: true,
      includeThemeEngine: true,
    }
  );
  assert.equal(pack.filename, 'cellxmb-store_USB_Starter_Pack.zip');
  assert.equal(pack.itemCount, 6);
  assert.equal(pack.sha1Hex.length, 40);
  const decoded = new TextDecoder().decode(pack.bytes);
  assert.equal(decoded.includes('repo_cache.json'), true);
  assert.equal(decoded.includes('BLES99999'), true);
  assert.equal(decoded.includes('USB_INSTALL_GUIDE_AR.txt'), true);
});

test('buildAutoBuildPkgFromCatalog builds verifiable multi-file PS3 PKG with catalog items', () => {
  const result = buildAutoBuildPkgFromCatalog(
    INITIAL_CATALOG.slice(0, 8),
    {
      repoName: 'cellxmb-auto',
      appName: 'CellXMB Auto',
      titleId: 'CELLXMB01',
      version: '01.20',
      firmwareTarget: 'CFW & HEN Universal',
      defaultRepoUrl: 'https://example.com/repo.json',
      includeNetsrvClient: true,
      includeWebmanBridge: true,
      includeSfoPatcher: true,
      includeRetroLauncher: true,
      includeThemeEngine: true,
    },
    '#2563EB'
  );

  assert.equal(result.filename, 'cellxmb-auto_v01.20_debug.pkg');
  assert.equal(result.catalogCount, 8);
  assert.equal(result.parsedHeader.valid, true);

  const inspected = inspectAutoPkgEntries(result.bytes);
  assert.equal(inspected.valid, true);
  assert.equal(inspected.trailerSha1Valid, true);
  assert.ok(inspected.entries.some((e) => e.path === 'PARAM.SFO'));
  assert.ok(inspected.entries.some((e) => e.path === 'ICON0.PNG'));
  assert.ok(inspected.entries.some((e) => e.path === 'USRDIR/repo_cache.json'));
});

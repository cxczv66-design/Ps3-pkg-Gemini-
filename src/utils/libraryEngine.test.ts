import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_CATALOG } from '../data/catalog';
import {
  buildWebmanCommandUrl,
  filterCatalogItems,
  generateGitHubRepoFiles,
  parseCustomRepoJson,
} from './libraryEngine';
import type { ConsoleState } from '../types/ps3';

test('filterCatalogItems filters by category, format, and streamable flag', () => {
  const result = filterCatalogItems(INITIAL_CATALOG, {
    query: '',
    category: 'retro',
    region: 'ALL_REGIONS',
    format: 'ROM',
    streamableOnly: true,
  });
  assert.equal(result.length, 3);
  assert.ok(result.some((r) => r.id === 'retroarch-ce-ps3'));
});

test('parseCustomRepoJson parses valid repo items and rejects invalid payloads', () => {
  const valid = parseCustomRepoJson(
    JSON.stringify({
      items: [
        {
          title: 'OpenLara PS3',
          titleId: 'LARA00001',
          region: 'EUR',
          formats: ['PKG', 'ISO'],
        },
      ],
    })
  );
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.items[0].titleId, 'LARA00001');
    assert.equal(valid.items[0].region, 'EUR');
  }

  const invalid = parseCustomRepoJson('{bad json');
  assert.equal(invalid.ok, false);
});

test('buildWebmanCommandUrl constructs valid webMAN MOD HTTP command URLs', () => {
  const state: ConsoleState = {
    ps3Ip: '192.168.1.77',
    netsrvPort: 38008,
    firmwareMode: 'CFW Evilnat 4.91',
    cobraEnabled: true,
    syscallsDisabled: false,
    fanMode: 'auto-temp',
    targetTempC: 65,
    manualFanPercent: 35,
    cpuTempC: 58,
    rsxTempC: 61,
    ledColor: 'green',
    mountedItemId: null,
    mountedFormat: null,
    tmpCacheMb: 340,
    packagesFolderMb: 1200,
    freeStorageGb: 184.5,
  };
  assert.equal(buildWebmanCommandUrl(state, 'fan'), 'http://192.168.1.77/cpursx.ps3?max=65');
  assert.equal(
    buildWebmanCommandUrl(state, 'mount', '/net0/PS3ISO/stellar.iso'),
    'http://192.168.1.77/mount.ps3/net0/PS3ISO/stellar.iso'
  );
  assert.equal(buildWebmanCommandUrl(state, 'pad', 'cross'), 'http://192.168.1.77/pad.ps3?cross');
  assert.equal(buildWebmanCommandUrl(state, 'popup', 'Hello'), 'http://192.168.1.77/popup.ps3?Hello');
});

test('generateGitHubRepoFiles injects custom Title ID, RSX UI, net_client, and workflow config', () => {
  const files = generateGitHubRepoFiles(
    {
      repoName: 'my-ps3-hub',
      appName: 'My PS3 Hub',
      titleId: 'myhub0099',
      version: '02.10',
      firmwareTarget: 'CFW & HEN Universal',
      defaultRepoUrl: 'https://example.com/repo.json',
      includeNetsrvClient: true,
      includeWebmanBridge: true,
      includeSfoPatcher: true,
      includeRetroLauncher: true,
      includeThemeEngine: true,
    },
    '#DC2626'
  );

  const workflow = files.find((f) => f.path === '.github/workflows/build-pkg.yml');
  const mainC = files.find((f) => f.path === 'source/main.c');
  const uiRsxH = files.find((f) => f.path === 'include/ui_rsx.h');
  const netClientC = files.find((f) => f.path === 'source/net_client.c');
  const netClientH = files.find((f) => f.path === 'include/net_client.h');
  const audioFxC = files.find((f) => f.path === 'source/audio_fx.c');
  const sfoPatchC = files.find((f) => f.path === 'source/sfo_patch.c');
  const makefile = files.find((f) => f.path === 'Makefile');
  const autoBuildSh = files.find((f) => f.path === 'auto-build-pkg.sh');
  assert.ok(workflow);
  assert.ok(mainC);
  assert.ok(uiRsxH);
  assert.ok(netClientC);
  assert.ok(netClientH);
  assert.ok(audioFxC);
  assert.ok(sfoPatchC);
  assert.ok(makefile);
  assert.ok(autoBuildSh);
  assert.equal(workflow.content.includes('bucanero/ps3toolchain:latest'), true);
  assert.equal(workflow.content.includes('tag_name: latest-build'), true);
  assert.equal(makefile.content.includes('pkg/USRDIR'), true);
  assert.equal(autoBuildSh.content.includes('make pkg'), true);
  assert.equal(mainC.content.includes('MYHUB0099'), true);
  assert.equal(mainC.content.includes('MAX_PS3_CATALOG'), true);
  assert.equal(mainC.content.includes('BTN_TRIANGLE'), true);
  assert.equal(mainC.content.includes('ANA_L_V'), true);
  assert.equal(mainC.content.includes('rsx_ui_draw_cover_card'), true);
  assert.equal(uiRsxH.content.includes('0xFFDC2626U'), true);
  assert.equal(netClientH.content.includes('16384'), true);
  assert.equal(netClientH.content.includes('CAT_THEMES'), true);
  assert.equal(netClientC.content.includes('sort_repo_entries'), true);
  assert.equal(netClientC.content.includes('start_bg_pkg_download'), true);
  assert.equal(netClientC.content.includes('sha1_file_hex'), true);
  assert.equal(audioFxC.content.includes('audioPortStart'), true);
  assert.equal(sfoPatchC.content.includes('sysProcessExitSpawn2'), true);
});

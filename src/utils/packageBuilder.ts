import type { CatalogItem, GitHubProjectConfig, PackageFormat } from '../types/ps3';
import { computeSha1Hex } from './pkgParser';
import { buildAutoPs3Pkg, type AutoPkgBuildResult } from './pkgPacker';
import { buildParamSfoBytes } from './sfoBuilder';
import { generatePs3ArtworkPng } from './pngBuilder';
import { buildZipArchive } from './zip';

export interface BuiltDownloadArtifact {
  filename: string;
  bytes: Uint8Array;
  sha1Hex: string;
  mimeType: string;
}

export function buildCatalogRepoCachePayload(
  items: CatalogItem[],
  config: Pick<GitHubProjectConfig, 'appName' | 'titleId'>
) {
  const safeTitleId =
    (config.titleId || 'CELLXMB01')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .padEnd(9, '0')
      .slice(0, 9);
  const safeAppName = (config.appName || 'CellXMB Studio').trim();
  const slice = items.slice(0, 16384);

  return {
    repoName: safeAppName,
    titleId: safeTitleId,
    generatedAt: new Date().toISOString(),
    totalItems: slice.length,
    items: slice.map((it) => {
      const slug = it.title.replace(/[^A-Za-z0-9_.-]+/g, '_').slice(0, 48) || it.titleId;
      const ps3Path = it.sourceNote.startsWith('/')
        ? it.sourceNote
        : it.category === 'retro'
        ? `/dev_hdd0/ROMS/${slug}.zip`
        : it.category === 'classics'
        ? `/net0/PS2ISO/${slug}.iso`
        : it.category === 'apps'
        ? `/packages/${slug}.pkg`
        : `/net0/PS3ISO/${slug}.iso`;
      return {
        title: it.title,
        titleId: it.titleId,
        category:
          it.category === 'retro'
            ? 'retro'
            : it.category === 'classics'
            ? 'classics'
            : it.category === 'apps'
            ? 'apps'
            : it.category === 'themes'
            ? 'themes'
            : 'games',
        region: it.region,
        format: it.formats[0] ?? 'ISO',
        sizeMb: it.sizeMb,
        coverAccent: it.coverAccent,
        path: ps3Path,
        downloadUrl: it.downloadUrl ?? '',
      };
    }),
  };
}

export interface AutoBuildPkgParams {
  revision?: 'debug' | 'retail';
  ebootBytes?: Uint8Array;
  includeFullCatalog?: boolean;
}

/**
 * Automatically builds a full multi-entry .PKG file containing:
 * PARAM.SFO, ICON0.PNG, PIC1.PNG, USRDIR/repo_cache.json, USRDIR/covers/*.png,
 * and optionally USRDIR/EBOOT.BIN if supplied.
 */
export function buildAutoBuildPkgFromCatalog(
  items: CatalogItem[],
  config: GitHubProjectConfig,
  accentHex = '#2563EB',
  options: AutoBuildPkgParams = {}
): AutoPkgBuildResult & { repoCacheJson: string; catalogCount: number } {
  const safeTitleId =
    (config.titleId || 'CELLXMB01')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .padEnd(9, '0')
      .slice(0, 9);
  const safeRepo =
    (config.repoName || 'cellxmb-ps3-pkg')
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_') || 'cellxmb_ps3_pkg';
  const safeVer = (config.version || '01.00').trim();
  const safeAppName = (config.appName || 'CellXMB Studio').trim();
  const revision = options.revision ?? 'debug';

  const sfoBytes = buildParamSfoBytes({
    title: safeAppName,
    titleId: safeTitleId,
    appVer: safeVer,
    ps3SystemVer: '04.9000',
    category: 'HG',
    resolutionFlags: 0x3f,
    soundFormat: 0x17,
    remotePlay: true,
    bootable: true,
  });

  const iconBytes = generatePs3ArtworkPng(320, 176, accentHex);
  const pic1Bytes = generatePs3ArtworkPng(640, 360, accentHex);

  const selectedItems = options.includeFullCatalog === false ? items.slice(0, 250) : items;
  const repoPayload = buildCatalogRepoCachePayload(selectedItems, config);
  const repoCacheJson = JSON.stringify(repoPayload);

  const files: Array<{ path: string; data: Uint8Array | string; isExec?: boolean }> = [
    { path: 'PARAM.SFO', data: sfoBytes },
    { path: 'ICON0.PNG', data: iconBytes },
    { path: 'PIC1.PNG', data: pic1Bytes },
    { path: 'USRDIR/repo_cache.json', data: repoCacheJson },
    { path: 'USRDIR/covers/games.png', data: generatePs3ArtworkPng(160, 120, '#2563EB') },
    { path: 'USRDIR/covers/retro.png', data: generatePs3ArtworkPng(160, 120, '#10B981') },
    { path: 'USRDIR/covers/classics.png', data: generatePs3ArtworkPng(160, 120, '#F59E0B') },
    { path: 'USRDIR/covers/apps.png', data: generatePs3ArtworkPng(160, 120, '#8B5CF6') },
    { path: 'USRDIR/covers/themes.png', data: generatePs3ArtworkPng(160, 120, '#EC4899') },
  ];

  if (options.ebootBytes && options.ebootBytes.length > 0) {
    files.push({
      path: 'USRDIR/EBOOT.BIN',
      data: options.ebootBytes,
      isExec: true,
    });
  }

  const built = buildAutoPs3Pkg({
    titleId: safeTitleId,
    contentId: `UP0001-${safeTitleId}_00-0000000000000001`,
    revision,
    filename: `${safeRepo}_v${safeVer}_${revision}.pkg`,
    files,
  });

  return {
    ...built,
    repoCacheJson,
    catalogCount: repoPayload.totalItems,
  };
}

/**
 * Builds a real downloadable binary artifact (.pkg or .zip ps3netsrv starter kit)
 * with genuine RFC 3174 SHA-1 verification for any catalog item.
 */
export function buildDownloadArtifactForItem(
  item: CatalogItem,
  format: PackageFormat,
  accentHex = '#2563EB'
): BuiltDownloadArtifact {
  const cleanId =
    (item.titleId || 'CELLXMB01')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .padEnd(9, '0')
      .slice(0, 9);
  const slug =
    item.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || cleanId.toLowerCase();

  const sfoBytes = buildParamSfoBytes({
    title: item.title.slice(0, 64),
    titleId: cleanId,
    appVer: item.version || '01.00',
    ps3SystemVer: '04.9000',
    category: item.category === 'themes' ? 'HM' : item.category === 'apps' ? 'AP' : 'HG',
    resolutionFlags: 0x3f,
    soundFormat: 0x17,
    remotePlay: true,
    bootable: true,
  });

  const iconBytes = generatePs3ArtworkPng(320, 176, accentHex);

  const netsrvFolder =
    item.category === 'classics'
      ? 'PS2ISO'
      : item.category === 'retro'
      ? 'ROMS'
      : 'PS3ISO';

  const manifestJson = JSON.stringify(
    {
      title: item.title,
      titleId: cleanId,
      format,
      region: item.region,
      systemLabel: item.systemLabel,
      ps3netsrvPath: item.sourceNote.startsWith('/')
        ? item.sourceNote
        : `/net0/${netsrvFolder}/${slug}.${format === 'PS2BIN' ? 'bin' : format === 'ROM' ? 'zip' : 'iso'}`,
      savedataPath: `/dev_hdd0/home/00000001/savedata/${cleanId}`,
    },
    null,
    2
  );

  if (format === 'PKG') {
    const contentId = `UP0001-${cleanId}_00-CELLXMB000000001`;
    const builtPkg = buildAutoPs3Pkg({
      titleId: cleanId,
      contentId,
      revision: 'debug',
      filename: `${slug}_${cleanId}.pkg`,
      files: [
        { path: 'PARAM.SFO', data: sfoBytes },
        { path: 'ICON0.PNG', data: iconBytes },
        { path: 'USRDIR/item_manifest.json', data: manifestJson },
      ],
    });
    return {
      filename: builtPkg.filename,
      bytes: builtPkg.bytes,
      sha1Hex: builtPkg.sha1Hex,
      mimeType: 'application/octet-stream',
    };
  }

  const readmeTxt = [
    `${item.title} (${cleanId})`,
    `Format: ${format} | System: ${item.systemLabel}`,
    '',
    '1. Place your personal ISO / ROM / BIN file inside your ps3netsrv folder according to ps3netsrv_mount.json.',
    '2. Or mount directly via webMAN MOD (/mount.ps3) from CellXMB Studio.',
    '3. Copy PARAM.SFO and ICON0.PNG if creating a custom XMB shortcut or PKG wrapper.',
  ].join('\n');

  const zipBytes = buildZipArchive([
    { path: 'PARAM.SFO', data: sfoBytes },
    { path: 'ICON0.PNG', data: iconBytes },
    { path: 'ps3netsrv_mount.json', data: manifestJson },
    { path: 'README.txt', data: readmeTxt },
  ]);

  return {
    filename: `${slug}_${cleanId}_${format}.zip`,
    bytes: zipBytes,
    sha1Hex: computeSha1Hex(zipBytes),
    mimeType: 'application/zip',
  };
}

/**
 * Builds a complete FAT32 USB Starter Pack (.zip) containing:
 * - packages/<repo>_v<ver>_autobuild.pkg (Multi-entry Debug PKG container with SFO, icons, repo_cache.json)
 * - dev_hdd0/game/<TITLE_ID>/USRDIR/repo_cache.json (all up to 16,384 items + custom user titles)
 * - dev_hdd0/game/<TITLE_ID>/PARAM.SFO, ICON0.PNG, PIC1.PNG & category cover PNGs
 * - USB_INSTALL_GUIDE_AR.txt
 */
export function buildUsbStarterPack(
  items: CatalogItem[],
  config: GitHubProjectConfig,
  accentHex = '#2563EB'
): BuiltDownloadArtifact & { itemCount: number } {
  const safeTitleId =
    (config.titleId || 'CELLXMB01')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .padEnd(9, '0')
      .slice(0, 9);
  const safeRepo =
    (config.repoName || 'cellxmb-ps3-pkg')
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_') || 'cellxmb_ps3_pkg';
  const safeVer = (config.version || '01.00').trim();
  const safeAppName = (config.appName || 'CellXMB Studio').trim();

  const autoPkg = buildAutoBuildPkgFromCatalog(items, config, accentHex, {
    revision: 'debug',
    includeFullCatalog: true,
  });

  const sfoBytes = buildParamSfoBytes({
    title: safeAppName,
    titleId: safeTitleId,
    appVer: safeVer,
    ps3SystemVer: '04.9000',
    category: 'HG',
    resolutionFlags: 0x3f,
    soundFormat: 0x17,
    remotePlay: true,
    bootable: true,
  });

  const iconBytes = generatePs3ArtworkPng(320, 176, accentHex);
  const pic1Bytes = generatePs3ArtworkPng(640, 360, accentHex);

  const guideAr = [
    `=== ${safeAppName} (${safeTitleId}) — دليل التثبيت عبر فلاشة USB على PS3 ===`,
    '',
    '1. قم بتهيئة الفلاشة بصيغة FAT32 (MBR).',
    `2. ضع ملف ${autoPkg.filename} داخل مجلد USB:/packages/ للتثبيت عبر Package Manager.`,
    '3. لملف EBOOT.BIN مجمّع بالمعالج PowerPC64:',
    '   - ارفع كود GitHub الجاهز ليبني GitHub Actions ملف .pkg التنفيذي تلقائياً عبر ps3toolchain.',
    '   - أو ارفع ملف EBOOT.BIN في محرك البناء التلقائي داخل CellXMB Studio لإنتاج حزمة .pkg موحدة.',
    `4. انسخ المجلد dev_hdd0/game/${safeTitleId}/USRDIR/ إذا أردت تحديث قاعدة البيانات (${autoPkg.catalogCount.toLocaleString('en-US')} سجل) مع أغلفة الفئات.`,
  ].join('\n');

  const zipBytes = buildZipArchive([
    { path: `packages/${safeRepo}_v${safeVer}_autobuild.pkg`, data: autoPkg.bytes },
    { path: `dev_hdd0/game/${safeTitleId}/PARAM.SFO`, data: sfoBytes },
    { path: `dev_hdd0/game/${safeTitleId}/ICON0.PNG`, data: iconBytes },
    { path: `dev_hdd0/game/${safeTitleId}/PIC1.PNG`, data: pic1Bytes },
    {
      path: `dev_hdd0/game/${safeTitleId}/USRDIR/repo_cache.json`,
      data: autoPkg.repoCacheJson,
    },
    {
      path: `dev_hdd0/game/${safeTitleId}/USRDIR/covers/games.png`,
      data: generatePs3ArtworkPng(160, 120, '#2563EB'),
    },
    {
      path: `dev_hdd0/game/${safeTitleId}/USRDIR/covers/retro.png`,
      data: generatePs3ArtworkPng(160, 120, '#10B981'),
    },
    {
      path: `dev_hdd0/game/${safeTitleId}/USRDIR/covers/classics.png`,
      data: generatePs3ArtworkPng(160, 120, '#F59E0B'),
    },
    {
      path: `dev_hdd0/game/${safeTitleId}/USRDIR/covers/apps.png`,
      data: generatePs3ArtworkPng(160, 120, '#8B5CF6'),
    },
    {
      path: `dev_hdd0/game/${safeTitleId}/USRDIR/covers/themes.png`,
      data: generatePs3ArtworkPng(160, 120, '#EC4899'),
    },
    { path: 'USB_INSTALL_GUIDE_AR.txt', data: guideAr },
  ]);

  return {
    filename: `${safeRepo}_USB_Starter_Pack.zip`,
    bytes: zipBytes,
    sha1Hex: computeSha1Hex(zipBytes),
    mimeType: 'application/zip',
    itemCount: autoPkg.catalogCount,
  };
}

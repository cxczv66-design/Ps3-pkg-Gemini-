import type {
  CatalogItem,
  CatalogSortBy,
  ItemCategory,
  PackageFormat,
  RegionCode,
} from '../types/ps3';

interface SystemTemplate {
  category: ItemCategory;
  systemLabel: string;
  idPrefix: string;
  formats: PackageFormat[];
  streamable: boolean;
  accent: string;
  minMb: number;
  maxMb: number;
  enTitles: string[];
  arTopics: string[];
}

const SYSTEM_TEMPLATES: SystemTemplate[] = [
  {
    category: 'homebrew-games',
    systemLabel: 'PS3 Homebrew & Open Engines',
    idPrefix: 'HB3D',
    formats: ['PKG', 'ISO', 'JB'],
    streamable: true,
    accent: '#2563EB',
    minMb: 48,
    maxMb: 920,
    enTitles: [
      'Orbital Vanguard',
      'Cell Vector Strike',
      'Nebula Drifter',
      'Iron Bastion',
      'Void Horizon',
      'Apex Photon',
      'Zero Gravity Quest',
      'Solaris Tactics',
    ],
    arTopics: ['قتال فضائي', 'بقاء وتكتيك', 'سباقات ليلية', 'مغامرة ثلاثية الأبعاد', 'أركيد حديث'],
  },
  {
    category: 'retro',
    systemLabel: 'NES · Famicom (RetroArch)',
    idPrefix: 'NESR',
    formats: ['ROM', 'PKG'],
    streamable: true,
    accent: '#D97706',
    minMb: 1,
    maxMb: 4,
    enTitles: [
      'Pixel Odyssey',
      'Castle Falcon',
      'Metro Blade',
      'Starlight Runner',
      'Dragon Knight',
      'Cyber Ninja',
      'Thunder Quest',
      'Crystal Maze',
    ],
    arTopics: ['منصات 8-بت', 'أكشن كلاسيكي', 'مغامرة قديمة', 'ألغاز ريترو', 'تصويب كلاسيكي'],
  },
  {
    category: 'retro',
    systemLabel: 'SNES · Super Famicom',
    idPrefix: 'SNES',
    formats: ['ROM', 'PKG'],
    streamable: true,
    accent: '#7C3AED',
    minMb: 2,
    maxMb: 8,
    enTitles: [
      'Chrono Beacon',
      'Skyline Wing',
      'Aether Blade',
      'Emerald Kingdom',
      'Valiant Gear',
      'Prism Force',
      'Sonic Tempest',
      'Lunar Crest',
    ],
    arTopics: ['أر بي جي 16-بت', 'قتال منصات', 'مغامرات خيالية', 'تصويب جانبي', 'سباق 16-بت'],
  },
  {
    category: 'retro',
    systemLabel: 'Arcade · FBNeo / MAME',
    idPrefix: 'ARCD',
    formats: ['ROM', 'PKG'],
    streamable: true,
    accent: '#EA580C',
    minMb: 6,
    maxMb: 64,
    enTitles: [
      'Metal Striker EX',
      'Dragon Fist Turbo',
      'Galactic Raiden',
      'Shadow Arena',
      'Bullet Storm Zero',
      'Samurai Edge',
      'Twin Cobra Neo',
      'Hyper Beat',
    ],
    arTopics: ['أركيد قتالي', 'تصويب طائرات', 'ضرب وقتال شوارع', 'سباق أركيد', 'تحدي الآلات'],
  },
  {
    category: 'retro',
    systemLabel: 'GBA · Mega Drive · DOS',
    idPrefix: 'PORT',
    formats: ['ROM', 'PKG'],
    streamable: true,
    accent: '#0D9488',
    minMb: 4,
    maxMb: 32,
    enTitles: [
      'Tactics Emblem',
      'Pocket Dungeon',
      'Genesis Rush',
      'Starfleet DOS',
      'Terra Quest',
      'Pixel Legends',
      'Shadow Core',
      'Quest For Gold',
    ],
    arTopics: ['ألعاب محمول', 'استراتيجية تكتيكية', 'ميجا درايف', 'مغامرة DOS', 'أركيد سريع'],
  },
  {
    category: 'classics',
    systemLabel: 'PS2 Classics (ISO / PS2BIN)',
    idPrefix: 'PS2U',
    formats: ['ISO', 'PS2BIN', 'PKG'],
    streamable: true,
    accent: '#4F46E5',
    minMb: 450,
    maxMb: 4200,
    enTitles: [
      'Obsidian Sanctuary',
      'Drift Syndicate',
      'Titans of Aethel',
      'Blackwater Ops',
      'Valkyrie Drive',
      'Crimson Dawn',
      'Shadow Protocol',
      'Colossus Horizon',
    ],
    arTopics: ['كلاسيكيات PS2', 'أكشن ومغامرة', 'سباقات PS2', 'بقاء وتسلل', 'قتال حلبات'],
  },
  {
    category: 'classics',
    systemLabel: 'PS1 BIN/CUE & PSP ISO',
    idPrefix: 'PS1P',
    formats: ['ISO', 'ROM', 'PKG'],
    streamable: true,
    accent: '#0EA5E9',
    minMb: 180,
    maxMb: 1400,
    enTitles: [
      'Silent Harbour',
      'Chronicle Zero',
      'Mecha Vanguard',
      'Ridge Velocity',
      'Phantom Blade',
      'Starlight Tactics',
      'Legacy Gate',
      'Vortex Runner',
    ],
    arTopics: ['كلاسيكيات PS1', 'ألعاب PSP محمولة', 'رعب وبقاء قديم', 'أر بي جي تكتيكي', 'سباقات كلاسيكية'],
  },
  {
    category: 'apps',
    systemLabel: 'PS3 Homebrew Tools & Plugins',
    idPrefix: 'TOOL',
    formats: ['PKG'],
    streamable: false,
    accent: '#0284C7',
    minMb: 3,
    maxMb: 48,
    enTitles: [
      'SPRX Loader Module',
      'XMB Shortcut Builder',
      'Save Backup Sync',
      'Syscon Fan Profile',
      'ISO Splitter Utility',
      'PKG Hash Checker',
      'SFO Region Patcher',
      'NetSrv Watchdog',
    ],
    arTopics: ['أداة نظام PS3', 'إضافة SPRX', 'إدارة ملفات الحفظ', 'ضبط المروحة', 'تعديل ISO/PKG'],
  },
  {
    category: 'themes',
    systemLabel: 'XMB Dynamic & Wave Themes',
    idPrefix: 'THMX',
    formats: ['PKG'],
    streamable: false,
    accent: '#16A34A',
    minMb: 4,
    maxMb: 36,
    enTitles: [
      'Sapphire Ribbon',
      'Obsidian Pulse',
      'Midnight Minimal',
      'Amber Retro Wave',
      'Emerald Matrix',
      'Crimson Silk',
      'Arctic Glass',
      'Carbon Fiber XMB',
    ],
    arTopics: ['ثيم XMB ديناميكي', 'حزمة أيقونات HD', 'خلفية موجية متحركة', 'ثيم داكن متناسق', 'واجهة احترافية'],
  },
];

const REGIONS: RegionCode[] = ['ALL', 'EUR', 'USA', 'JAP'];

/**
 * Deterministically generates structured ps3netsrv / archive index slots
 * so 10,000+ item libraries can be sorted, filtered, paginated, and benchmarked at 60fps.
 */
export function generateExpandedCatalog(count = 10000, repoId = 'builtin-scale-10k'): CatalogItem[] {
  const items: CatalogItem[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const tpl = SYSTEM_TEMPLATES[i % SYSTEM_TEMPLATES.length];
    const num = i + 1;
    const seriesIdx = Math.floor(i / SYSTEM_TEMPLATES.length);
    const baseEn = tpl.enTitles[seriesIdx % tpl.enTitles.length];
    const arTopic = tpl.arTopics[(seriesIdx + i) % tpl.arTopics.length];
    const edition = Math.floor(seriesIdx / tpl.enTitles.length) + 1;
    const region = REGIONS[i % REGIONS.length];
    const titleId = `${tpl.idPrefix}${String(num).padStart(5, '0')}`;
    const sizeSpan = tpl.maxMb - tpl.minMb;
    const sizeMb = tpl.minMb + ((i * 37 + seriesIdx * 13) % (sizeSpan + 1));

    items[i] = {
      id: `scale-${repoId}-${num}`,
      repoId,
      title: `${baseEn} Vol.${edition} [${titleId}]`,
      titleAr: `${baseEn} — ${arTopic} #${String(num).padStart(4, '0')}`,
      titleId,
      category: tpl.category,
      systemLabel: tpl.systemLabel,
      region,
      formats: tpl.formats,
      firmware: 'CFW & HEN',
      sizeMb,
      version: `01.${String(edition % 99).padStart(2, '0')}`,
      streamable: tpl.streamable,
      coverAccent: tpl.accent,
      summaryAr: `فهرس منظم (${tpl.systemLabel}) قابل للربط بمسار ps3netsrv أو التثبيت بصيغ ${tpl.formats.join(' / ')}.`,
      sourceNote: 'فهرس التوسعة المنظم (10,000 سجل قابل للربط بـ ps3netsrv)',
      defaultMods: [],
    };
  }
  return items;
}

function normalizeCategory(raw: string | undefined): ItemCategory {
  const v = (raw || '').trim().toLowerCase();
  if (v === 'retro' || v.includes('nes') || v.includes('snes') || v.includes('arcade') || v.includes('rom')) {
    return 'retro';
  }
  if (v === 'classics' || v.includes('ps2') || v.includes('ps1') || v.includes('psp')) {
    return 'classics';
  }
  if (v === 'apps' || v.includes('tool') || v.includes('util')) {
    return 'apps';
  }
  if (v === 'themes' || v.includes('theme')) {
    return 'themes';
  }
  return 'homebrew-games';
}

function normalizeFormats(raw: unknown): PackageFormat[] {
  const valid: PackageFormat[] = ['PKG', 'ISO', 'JB', 'ROM', 'PS2BIN'];
  if (Array.isArray(raw)) {
    const filtered = raw
      .map((f) => String(f).trim().toUpperCase())
      .filter((f): f is PackageFormat => valid.includes(f as PackageFormat));
    return filtered.length > 0 ? filtered : ['PKG'];
  }
  if (typeof raw === 'string' && raw.trim()) {
    const parts = raw
      .split(/[|,;/\s]+/)
      .map((f) => f.trim().toUpperCase())
      .filter((f): f is PackageFormat => valid.includes(f as PackageFormat));
    return parts.length > 0 ? parts : ['PKG'];
  }
  return ['PKG'];
}

export function parseBulkCatalogText(
  rawText: string,
  repoId = 'custom-import'
):
  | { ok: true; items: CatalogItem[]; detectedFormat: 'json' | 'tsv' | 'csv' }
  | { ok: false; error: string } {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, error: 'المحتوى فارغ. الصق ملف JSON أو CSV أو TSV أولاً.' };
  }

  // 1. JSON detection
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      const list = Array.isArray(parsed) ? parsed : parsed?.items;
      if (!Array.isArray(list) || list.length === 0) {
        return {
          ok: false,
          error: 'يجب أن يحتوي ملف JSON على مصفوفة عناصر غير فارغة باسم items أو في الجذر.',
        };
      }
      const items: CatalogItem[] = [];
      for (let i = 0; i < list.length; i++) {
        const row = list[i];
        if (!row || typeof row.title !== 'string' || typeof row.titleId !== 'string') {
          return {
            ok: false,
            error: `العنصر رقم ${i + 1} يفتقد الحقول الأساسية (title و titleId).`,
          };
        }
        const formats = normalizeFormats(row.formats);
        const rawLink =
          typeof row.downloadUrl === 'string'
            ? row.downloadUrl.trim()
            : typeof row.link === 'string'
            ? row.link.trim()
            : typeof row.url === 'string'
            ? row.url.trim()
            : '';
        const downloadUrl =
          rawLink.startsWith('http://') || rawLink.startsWith('https://') ? rawLink : undefined;
        items.push({
          id: String(row.id || `${repoId}-${row.titleId}-${i}`),
          repoId,
          title: row.title.trim(),
          titleAr: String(row.titleAr || row.title).trim(),
          titleId: row.titleId.trim().toUpperCase().slice(0, 9),
          category: normalizeCategory(row.category || row.systemLabel),
          systemLabel: String(row.systemLabel || 'PS3 Homebrew'),
          region: (['ALL', 'EUR', 'USA', 'JAP'].includes(String(row.region).toUpperCase())
            ? String(row.region).toUpperCase()
            : 'ALL') as RegionCode,
          formats,
          firmware: row.firmware || 'CFW & HEN',
          sizeMb: Number(row.sizeMb) > 0 ? Number(row.sizeMb) : 64,
          version: String(row.version || '01.00'),
          streamable: Boolean(row.streamable ?? formats.some((f) => f === 'ISO' || f === 'ROM' || f === 'JB')),
          coverAccent: String(row.coverAccent || '#2563EB'),
          summaryAr: String(row.summaryAr || 'عنصر مستورد من مستودع المستخدم المخصص.'),
          sourceNote: String(row.path || row.sourceNote || 'مستودع JSON مخصص'),
          downloadUrl,
          defaultMods: Array.isArray(row.defaultMods) ? row.defaultMods : [],
        });
      }
      return { ok: true, items, detectedFormat: 'json' };
    } catch {
      return { ok: false, error: 'تنسيق JSON غير صالح. تأكد من صحة الأقواس وعلامات التنصيص.' };
    }
  }

  // 2. TSV or CSV table parsing (supports 10,000+ rows cleanly)
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0 && !l.trim().startsWith('#'));
  if (lines.length === 0) {
    return { ok: false, error: 'لم يتم العثور على أسطر صالحة في الجدول.' };
  }

  const isTsv = lines[0].includes('\t');
  const sep = isTsv ? '\t' : ',';
  const detectedFormat = isTsv ? 'tsv' : 'csv';

  const firstCols = lines[0].split(sep).map((c) => c.trim().toLowerCase());
  const hasHeader =
    firstCols.some((c) => c === 'title' || c === 'name' || c === 'title id' || c === 'titleid');
  const startIdx = hasHeader ? 1 : 0;

  const items: CatalogItem[] = [];
  for (let i = startIdx; i < lines.length; i++) {
    const cols = lines[i].split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));
    if (cols.length < 2) continue;

    // Support both community TSV (TitleID, Region, Name, Link, RAP, ContentID, Date, SizeBytes)
    // and simple CSV (title, titleId, category, region, formats, sizeMb)
    let title = cols[0];
    let titleId = cols[1];
    let regionRaw = cols[3] || cols[2] || 'ALL';
    let categoryRaw = cols[2] || 'homebrew-games';
    let formatsRaw = cols[4] || 'PKG';
    let sizeRaw = Number(cols[5] || cols[7] || 64);
    let rawLink = cols[6] || '';

    if (/^[A-Z]{4}[0-9]{5}$/i.test(cols[0])) {
      titleId = cols[0].toUpperCase();
      regionRaw = cols[1] || 'ALL';
      title = cols[2] || titleId;
      rawLink = cols[3] || '';
      categoryRaw = 'homebrew-games';
      formatsRaw = 'PKG';
      const bytesVal = Number(cols[7] || cols[4] || 0);
      sizeRaw = bytesVal > 100000 ? Math.max(1, Math.round(bytesVal / (1024 * 1024))) : bytesVal || 64;
    }

    if (!title || !titleId) continue;

    const cleanLink = rawLink.trim();
    const downloadUrl =
      cleanLink.startsWith('http://') || cleanLink.startsWith('https://') ? cleanLink : undefined;

    const regionUpper = regionRaw.toUpperCase().slice(0, 3);
    const region: RegionCode =
      regionUpper === 'EU' || regionUpper === 'EUR'
        ? 'EUR'
        : regionUpper === 'US' || regionUpper === 'USA'
        ? 'USA'
        : regionUpper === 'JP' || regionUpper === 'JAP'
        ? 'JAP'
        : 'ALL';

    const formats = normalizeFormats(formatsRaw);
    items.push({
      id: `${repoId}-${titleId}-${i}`,
      repoId,
      title,
      titleAr: title,
      titleId: titleId.toUpperCase().slice(0, 9),
      category: normalizeCategory(categoryRaw),
      systemLabel: isTsv ? 'Imported TSV Package' : 'Imported CSV Entry',
      region,
      formats,
      firmware: 'CFW & HEN',
      sizeMb: Number.isFinite(sizeRaw) && sizeRaw > 0 ? sizeRaw : 64,
      version: '01.00',
      streamable: formats.some((f) => f === 'ISO' || f === 'ROM' || f === 'JB'),
      coverAccent: '#2563EB',
      summaryAr: `عنصر مستورد من ملف ${detectedFormat.toUpperCase()} (${titleId}).`,
      sourceNote: downloadUrl ? downloadUrl : `مستورد من ${detectedFormat.toUpperCase()}`,
      downloadUrl,
      defaultMods: [],
    });
  }

  if (items.length === 0) {
    return {
      ok: false,
      error: 'تعذر استخراج عناصر صالحة. استخدم الأعمدة: title,titleId,category,region,formats,sizeMb أو TSV.',
    };
  }

  return { ok: true, items, detectedFormat };
}

export function computeCategoryCounts(
  items: CatalogItem[]
): Record<ItemCategory | 'all', number> {
  const counts: Record<ItemCategory | 'all', number> = {
    all: items.length,
    'homebrew-games': 0,
    retro: 0,
    classics: 0,
    apps: 0,
    themes: 0,
  };
  for (let i = 0; i < items.length; i++) {
    counts[items[i].category] += 1;
  }
  return counts;
}

export function sortCatalogItems(items: CatalogItem[], sortBy: CatalogSortBy): CatalogItem[] {
  if (sortBy === 'default') return items;
  const copy = items.slice();
  switch (sortBy) {
    case 'title-asc':
      copy.sort((a, b) => a.title.localeCompare(b.title));
      break;
    case 'title-desc':
      copy.sort((a, b) => b.title.localeCompare(a.title));
      break;
    case 'size-asc':
      copy.sort((a, b) => a.sizeMb - b.sizeMb);
      break;
    case 'size-desc':
      copy.sort((a, b) => b.sizeMb - a.sizeMb);
      break;
    case 'streamable-first':
      copy.sort((a, b) => Number(b.streamable) - Number(a.streamable));
      break;
    case 'system-asc':
      copy.sort((a, b) => a.systemLabel.localeCompare(b.systemLabel));
      break;
  }
  return copy;
}

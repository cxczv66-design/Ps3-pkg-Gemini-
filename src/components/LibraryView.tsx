import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileJson,
  FolderPlus,
  FolderSearch,
  Gamepad2,
  Globe,
  ImagePlus,
  Package,
  Pause,
  Play,
  PlusCircle,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Star,
  Trash2,
  Upload,
  Wifi,
  X,
} from 'lucide-react';
import type {
  CatalogItem,
  CatalogSortBy,
  DownloadJob,
  ItemCategory,
  PackageFormat,
  RegionCode,
  RepoSource,
  SaveProgressSlot,
} from '../types/ps3';
import { formatStorageMb } from '../utils/libraryEngine';
import {
  computeCategoryCounts,
  parseBulkCatalogText,
  sortCatalogItems,
} from '../utils/bulkCatalog';
import {
  formatGamepadShortName,
  pollConnectedGamepad,
  stepGamepadRepeat,
} from '../utils/gamepadController';
import { CoverArt } from './CoverArt';

interface LibraryViewProps {
  items: CatalogItem[];
  repos: RepoSource[];
  saveSlots: Record<string, SaveProgressSlot>;
  favoriteIds: string[];
  mountedItemId: string | null;
  mountedFormat: PackageFormat | null;
  downloads: DownloadJob[];
  accentBtnClass: string;
  accentTextClass: string;
  ps3Ip: string;
  onMountInstantPlay: (item: CatalogItem, format: PackageFormat) => void;
  onUnmount: () => void;
  onAdvanceSaveProgress: (item: CatalogItem) => void;
  onQueueDownload: (item: CatalogItem, format: PackageFormat) => void;
  onToggleDownloadPause: (jobId: string) => void;
  onRemoveDownload: (jobId: string) => void;
  onOpenInModder: (item: CatalogItem) => void;
  onToggleFavorite: (itemId: string) => void;
  onQuickAddGame: (item: CatalogItem, autoPlay: boolean) => void;
  onOpenPlayStage: () => void;
  onOpenPkgFactory?: () => void;
  onImportCustomRepo: (name: string, url: string, items: CatalogItem[]) => void;
  onToggleRepo: (repoId: string) => void;
  onRemoveRepo: (repoId: string) => void;
}

const CATEGORY_TABS: { id: ItemCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'الكل' },
  { id: 'homebrew-games', label: 'ألعاب Homebrew' },
  { id: 'retro', label: 'الأنظمة القديمة' },
  { id: 'classics', label: 'PS1 / PS2 / PSP' },
  { id: 'apps', label: 'التطبيقات والأدوات' },
  { id: 'themes', label: 'الخلفيات والثيمات' },
];

function getVisiblePageNumbers(current: number, total: number): (number | 'dots')[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, idx) => idx + 1);
  }
  const pages: (number | 'dots')[] = [1];
  if (current > 3) pages.push('dots');
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  for (let p = start; p <= end; p++) {
    pages.push(p);
  }
  if (current < total - 2) pages.push('dots');
  pages.push(total);
  return pages;
}

export function LibraryView({
  items,
  repos,
  saveSlots,
  favoriteIds,
  mountedItemId,
  mountedFormat,
  downloads,
  accentBtnClass,
  accentTextClass,
  ps3Ip,
  onMountInstantPlay,
  onUnmount,
  onAdvanceSaveProgress,
  onQueueDownload,
  onToggleDownloadPause,
  onRemoveDownload,
  onOpenInModder,
  onToggleFavorite,
  onQuickAddGame,
  onOpenPlayStage,
  onOpenPkgFactory,
  onImportCustomRepo,
  onToggleRepo,
  onRemoveRepo,
}: LibraryViewProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<ItemCategory | 'all'>('all');
  const [region, setRegion] = useState<RegionCode | 'ALL_REGIONS'>('ALL_REGIONS');
  const [formatFilter, setFormatFilter] = useState<PackageFormat | 'ALL_FORMATS'>('ALL_FORMATS');
  const [sortBy, setSortBy] = useState<CatalogSortBy>('default');
  const [streamableOnly, setStreamableOnly] = useState(false);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(24);
  const [selectedFormats, setSelectedFormats] = useState<Record<string, PackageFormat>>({});
  const [gamepadFocusIdx, setGamepadFocusIdx] = useState<number | null>(null);
  const [connectedGamepad, setConnectedGamepad] = useState<string | null>(() => {
    const pad = pollConnectedGamepad();
    return pad ? formatGamepadShortName(pad.id) : null;
  });

  // Quick-Add Custom Game Modal
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [quickTitle, setQuickTitle] = useState('');
  const [quickTitleId, setQuickTitleId] = useState('USER00001');
  const [quickCategory, setQuickCategory] = useState<ItemCategory>('homebrew-games');
  const [quickFormat, setQuickFormat] = useState<PackageFormat>('ISO');
  const [quickPath, setQuickPath] = useState('/net0/PS3ISO/MyGame.iso');
  const [quickUrl, setQuickUrl] = useState('');
  const [quickCoverUrl, setQuickCoverUrl] = useState('');

  // Custom repo importer drawer state
  const [showRepoImporter, setShowRepoImporter] = useState(false);
  const [importerTab, setImporterTab] = useState<'feed' | 'url' | 'folder'>('feed');
  const [repoName, setRepoName] = useState('');
  const [repoUrl, setRepoUrl] = useState('https://example.invalid/custom-ps3-repo.json');
  const [repoJsonText, setRepoJsonText] = useState('');
  const [remoteFeedName, setRemoteFeedName] = useState('');
  const [remoteFeedUrl, setRemoteFeedUrl] = useState('');
  const [fetchingRemoteFeed, setFetchingRemoteFeed] = useState(false);
  const [folderPathInput, setFolderPathInput] = useState('D:\\PS3_ps3netsrv');
  const [scanningFolder, setScanningFolder] = useState(false);
  const [repoError, setRepoError] = useState<string | null>(null);
  const [repoSuccess, setRepoSuccess] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const mountedItem = useMemo(
    () => (mountedItemId ? items.find((i) => i.id === mountedItemId) ?? null : null),
    [items, mountedItemId]
  );
  const mountedSave = mountedItem ? saveSlots[mountedItem.id] : undefined;

  const categoryCounts = useMemo(() => computeCategoryCounts(items), [items]);
  const streamableCount = useMemo(
    () => items.reduce((acc, item) => acc + (item.streamable ? 1 : 0), 0),
    [items]
  );

  const sortedFiltered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = items.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (region !== 'ALL_REGIONS' && item.region !== region && item.region !== 'ALL') return false;
      if (formatFilter !== 'ALL_FORMATS' && !item.formats.includes(formatFilter)) return false;
      if (streamableOnly && !item.streamable) return false;
      if (favoritesOnly && !favoriteSet.has(item.id)) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.titleAr.toLowerCase().includes(q) ||
        item.titleId.toLowerCase().includes(q) ||
        item.systemLabel.toLowerCase().includes(q)
      );
    });
    return sortCatalogItems(filtered, sortBy);
  }, [items, category, region, formatFilter, streamableOnly, favoritesOnly, favoriteSet, query, sortBy]);

  const totalPages = Math.max(1, Math.ceil(sortedFiltered.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pageStartIdx = (safePage - 1) * pageSize;
  const pagedItems = useMemo(
    () => sortedFiltered.slice(pageStartIdx, pageStartIdx + pageSize),
    [sortedFiltered, pageStartIdx, pageSize]
  );

  const visiblePageNumbers = useMemo(
    () => getVisiblePageNumbers(safePage, totalPages),
    [safePage, totalPages]
  );

  // Smooth DualShock / Gamepad XMB navigation across cards and tabs
  const navRefs = useRef({
    pagedItems,
    selectedFormats,
    gamepadFocusIdx,
    category,
    showQuickAdd,
    onMountInstantPlay,
    onQueueDownload,
  });
  navRefs.current = {
    pagedItems,
    selectedFormats,
    gamepadFocusIdx,
    category,
    showQuickAdd,
    onMountInstantPlay,
    onQueueDownload,
  };

  useEffect(() => {
    const syncPad = () => {
      const p = pollConnectedGamepad();
      setConnectedGamepad(p ? formatGamepadShortName(p.id) : null);
    };
    window.addEventListener('gamepadconnected', syncPad);
    window.addEventListener('gamepaddisconnected', syncPad);

    let raf = 0;
    let horizState = { dir: 0, nextAtMs: 0 };
    let vertState = { dir: 0, nextAtMs: 0 };
    let prevCross = false;
    let prevSquare = false;
    let prevL1 = false;
    let prevR1 = false;

    const tickPad = (nowMs: number) => {
      const gp = pollConnectedGamepad();
      if (gp && !navRefs.current.showQuickAdd) {
        const list = navRefs.current.pagedItems;
        const count = list.length;
        const hDir = gp.moveX < -0.4 ? -1 : gp.moveX > 0.4 ? 1 : 0;
        const vDir = gp.moveY < -0.4 ? -1 : gp.moveY > 0.4 ? 1 : 0;

        const hStep = stepGamepadRepeat(hDir, horizState, nowMs, 240, 110);
        horizState = hStep.nextState;
        const vStep = stepGamepadRepeat(vDir, vertState, nowMs, 240, 110);
        vertState = vStep.nextState;

        if (count > 0 && (hStep.triggered || vStep.triggered)) {
          const delta = hStep.triggered ? hDir : vDir * 3;
          setGamepadFocusIdx((prev) => {
            const base = prev === null ? 0 : prev + delta;
            return Math.max(0, Math.min(count - 1, base));
          });
        }

        if (gp.l1 && !prevL1) {
          const idx = CATEGORY_TABS.findIndex((t) => t.id === navRefs.current.category);
          const nextTab = CATEGORY_TABS[(idx - 1 + CATEGORY_TABS.length) % CATEGORY_TABS.length];
          setCategory(nextTab.id);
          setCurrentPage(1);
          setGamepadFocusIdx(0);
        }
        if (gp.r1 && !prevR1) {
          const idx = CATEGORY_TABS.findIndex((t) => t.id === navRefs.current.category);
          const nextTab = CATEGORY_TABS[(idx + 1) % CATEGORY_TABS.length];
          setCategory(nextTab.id);
          setCurrentPage(1);
          setGamepadFocusIdx(0);
        }

        const focused =
          navRefs.current.gamepadFocusIdx !== null
            ? list[navRefs.current.gamepadFocusIdx]
            : undefined;
        if (focused) {
          const fmt = navRefs.current.selectedFormats[focused.id] ?? focused.formats[0];
          if (gp.cross && !prevCross && focused.streamable) {
            navRefs.current.onMountInstantPlay(focused, fmt);
          }
          if (gp.square && !prevSquare) {
            navRefs.current.onQueueDownload(focused, fmt);
          }
        }

        prevCross = gp.cross;
        prevSquare = gp.square;
        prevL1 = gp.l1;
        prevR1 = gp.r1;
      }
      raf = requestAnimationFrame(tickPad);
    };

    raf = requestAnimationFrame(tickPad);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('gamepadconnected', syncPad);
      window.removeEventListener('gamepaddisconnected', syncPad);
    };
  }, []);

  const resetFilters = () => {
    setQuery('');
    setCategory('all');
    setRegion('ALL_REGIONS');
    setFormatFilter('ALL_FORMATS');
    setSortBy('default');
    setStreamableOnly(false);
    setFavoritesOnly(false);
    setCurrentPage(1);
  };

  const handleLoadSampleFeed = () => {
    setRepoName('مستودع الألعاب المفتوحة');
    setRepoJsonText(
      [
        'title,titleId,category,region,formats,sizeMb',
        'OpenLara Tomb Engine,LARA00001,homebrew-games,EUR,PKG|ISO,92',
        'Freedoom Phase 1 & 2,DOOM00093,homebrew-games,ALL,PKG|ISO,34',
        'ScummVM Freeware Pack,SCUMM0002,retro,ALL,PKG|ROM,120',
      ].join('\n')
    );
    setRepoError(null);
  };

  const handleImportFileUpload = async (file: File | null | undefined) => {
    if (!file) return;
    const text = await file.text();
    if (!repoName.trim()) {
      setRepoName(file.name.replace(/\.[^.]+$/, ''));
    }
    setRepoJsonText(text);
    setRepoError(null);
  };

  const handleSubmitRepo = (e: React.FormEvent) => {
    e.preventDefault();
    setRepoError(null);
    setRepoSuccess(null);

    if (!repoName.trim()) {
      setRepoError('يرجى إدخال اسم للمستودع.');
      return;
    }
    const parsed = parseBulkCatalogText(repoJsonText);
    if (!parsed.ok) {
      setRepoError(parsed.error);
      return;
    }
    onImportCustomRepo(repoName.trim(), repoUrl.trim(), parsed.items);
    setRepoSuccess(
      `تمت إضافة ${parsed.items.length.toLocaleString('en-US')} عنصر (${parsed.detectedFormat.toUpperCase()}) إلى المكتبة وحفظها في IndexedDB.`
    );
    setRepoName('');
    setRepoJsonText('');
    setCurrentPage(1);
  };

  const handleScanLocalFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    setRepoError(null);
    setRepoSuccess(null);
    if (!folderPathInput.trim()) {
      setRepoError('أدخل مسار المجلد المحلي المطلوب فحصه.');
      return;
    }
    setScanningFolder(true);
    try {
      const res = await fetch('/api/library/scan-folder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folderPath: folderPathInput.trim(), maxItems: 15000 }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setRepoError(data.error || 'تعذر فحص المجلد المحدد.');
        return;
      }
      if (!data.items || data.items.length === 0) {
        setRepoError('المجلد موجود لكنه لا يحتوي على ملفات ISO / PKG / BIN / ROM مدعومة.');
        return;
      }
      onImportCustomRepo(
        `مجلد محلي: ${folderPathInput.trim()}`,
        `file://${folderPathInput.trim()}`,
        data.items
      );
      setRepoSuccess(`تم مسح وإضافة ${data.items.length.toLocaleString('en-US')} ملف فعلي من القرص.`);
      setCurrentPage(1);
    } catch {
      setRepoError('تعذر التواصل مع الخادم المحلي (/api/library/scan-folder).');
    } finally {
      setScanningFolder(false);
    }
  };

  const handleFetchRemoteFeed = async (e: React.FormEvent) => {
    e.preventDefault();
    setRepoError(null);
    setRepoSuccess(null);
    if (!remoteFeedUrl.trim()) {
      setRepoError('يرجى إدخال رابط HTTP/HTTPS صالح لملف JSON أو CSV أو TSV.');
      return;
    }
    setFetchingRemoteFeed(true);
    try {
      const res = await fetch('/api/library/fetch-feed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: remoteFeedUrl.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setRepoError(data.error || 'تعذر جلب القائمة من الرابط المحدد.');
        return;
      }
      const parsed = parseBulkCatalogText(data.content || '');
      if (!parsed.ok) {
        setRepoError(parsed.error);
        return;
      }
      const chosenName =
        remoteFeedName.trim() ||
        new URL(remoteFeedUrl.trim()).hostname ||
        'مستودع خارجي';
      onImportCustomRepo(chosenName, remoteFeedUrl.trim(), parsed.items);
      setRepoSuccess(
        `تم جلب ${parsed.items.length.toLocaleString('en-US')} عنصر (${parsed.detectedFormat.toUpperCase()}) من الرابط وحفظها في IndexedDB.`
      );
      setRemoteFeedName('');
      setRemoteFeedUrl('');
      setCurrentPage(1);
    } catch {
      setRepoError('تعذر التواصل مع خادم الجلب المحلي (/api/library/fetch-feed).');
    } finally {
      setFetchingRemoteFeed(false);
    }
  };

  const handleExportRepoCache = () => {
    const slice = sortedFiltered.slice(0, 16384);
    const payload = {
      repoName: 'CellXMB Studio PS3 Sync',
      generatedAt: new Date().toISOString(),
      totalItems: slice.length,
      items: slice.map((it) => {
        const cleanTitle = it.title.replace(/[^A-Za-z0-9_.-]+/g, '_').slice(0, 48) || it.titleId;
        const ps3Path = it.sourceNote.startsWith('/')
          ? it.sourceNote
          : it.category === 'retro'
          ? `/dev_hdd0/ROMS/${cleanTitle}.zip`
          : it.category === 'apps'
          ? `/packages/${cleanTitle}.pkg`
          : `/net0/PS3ISO/${cleanTitle}.iso`;
        return {
          title: it.title,
          titleId: it.titleId,
          category:
            it.category === 'retro' ? 'retro' : it.category === 'apps' ? 'apps' : 'games',
          region: it.region,
          sizeMb: it.sizeMb,
          path: ps3Path,
        };
      }),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'repo_cache.json';
    a.click();
    URL.revokeObjectURL(url);
    setExportNotice(`تم تصدير repo_cache.json بعدد ${slice.length.toLocaleString('en-US')} عنصر لمزامنة تطبيق PS3.`);
  };

  const openQuickAddWithTitle = (seedTitle = '') => {
    const clean = seedTitle.trim();
    const cleanId =
      clean
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 5)
        .padEnd(4, 'U') + String(Math.floor(10000 + Math.random() * 89999));
    setQuickTitle(clean);
    setQuickTitleId(cleanId.slice(0, 9));
    setQuickPath(
      clean
        ? `/net0/PS3ISO/${clean.replace(/[^A-Za-z0-9_.-]+/g, '_')}.iso`
        : '/net0/PS3ISO/MyGame.iso'
    );
    setQuickUrl('');
    setQuickCoverUrl('');
    setShowQuickAdd(true);
  };

  const handleQuickCoverFile = (file: File | null | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setQuickCoverUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitQuickAdd = (autoPlay: boolean) => {
    const cleanTitle = quickTitle.trim();
    if (!cleanTitle) return;
    const cleanId =
      (quickTitleId.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') || 'USER00001').slice(0, 9);
    const cleanUrl = quickUrl.trim();
    const validUrl =
      cleanUrl.startsWith('http://') || cleanUrl.startsWith('https://') ? cleanUrl : undefined;
    const cleanCover = quickCoverUrl.trim();
    const validCover =
      cleanCover.startsWith('http://') ||
      cleanCover.startsWith('https://') ||
      cleanCover.startsWith('data:image/')
        ? cleanCover
        : undefined;
    const newItem: CatalogItem = {
      id: `user-${cleanId}-${Date.now()}`,
      title: cleanTitle,
      titleAr: cleanTitle,
      titleId: cleanId,
      category: quickCategory,
      systemLabel:
        quickCategory === 'retro'
          ? 'Retro / ROM Core'
          : quickCategory === 'classics'
          ? 'PS1 / PS2 / PSP Classics'
          : quickCategory === 'apps'
          ? 'PS3 Utility'
          : 'PS3 Custom Library',
      region: 'ALL',
      formats: [quickFormat],
      firmware: 'CFW & HEN',
      sizeMb: quickFormat === 'ROM' ? 16 : 640,
      version: '01.00',
      streamable: quickFormat !== 'PKG' || quickCategory !== 'apps',
      coverImage: validCover,
      coverAccent: '#2563EB',
      summaryAr: `عنوان مضاف من قِبل المستخدم (${quickFormat}) جاهز للتشغيل عبر الشبكة أو التحميل.`,
      sourceNote: quickPath.trim() || `/net0/PS3ISO/${cleanId}.iso`,
      downloadUrl: validUrl,
      defaultMods: [],
    };
    onQuickAddGame(newItem, autoPlay);
    setShowQuickAdd(false);
    setQuery('');
    setCurrentPage(1);
  };

  const rangeStart = sortedFiltered.length === 0 ? 0 : pageStartIdx + 1;
  const rangeEnd = Math.min(pageStartIdx + pageSize, sortedFiltered.length);

  return (
    <div className="space-y-8">
      {/* Hero / Instant-Play Mount Status Banner */}
      <section className="overflow-hidden rounded-2xl border border-slate-800/80 bg-[#111827]/85">
        <div className="grid grid-cols-1 items-stretch lg:grid-cols-12">
          <div className="flex flex-col justify-between p-6 lg:col-span-7 lg:p-8">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span>CFW &amp; PS3HEN 4.91</span>
                <span aria-hidden="true">·</span>
                <span dir="ltr" className="font-mono-tabular">
                  ps3netsrv://{ps3Ip}:38008
                </span>
                <span aria-hidden="true">·</span>
                <span>اللعب الفوري وحفظ التقدم</span>
              </div>
              <h1 className="text-xl font-bold tracking-tight text-white text-balance sm:text-3xl">
                {mountedItem
                  ? `مثبّت في الذاكرة الآن: ${mountedItem.titleAr}`
                  : 'مكتبة PS3 الشاملة والتشغيل المباشر بدون تثبيت'}
              </h1>
              <p className="max-w-2xl text-sm leading-relaxed text-slate-300">
                {mountedItem ? (
                  <>
                    يتم بث الحزمة بصيغة <span className="font-mono-tabular">{mountedFormat}</span> عبر خادم الشبكة المحلي وحفظ التقدم تلقائياً في{' '}
                    <span dir="ltr" className="inline-block font-mono-tabular text-slate-200">
                      /dev_hdd0/home/00000001/savedata/{mountedItem.titleId}
                    </span>
                    .
                  </>
                ) : (
                  'استعرض آلاف العناوين المنظمة ومشاريع Homebrew والأنظمة الكلاسيكية والثيمات بسرعة عالية، أو استورد ملفات JSON/CSV/TSV وامسح مجلدات ps3netsrv المحلية مع ترتيب وتصفح فوري.'
                )}
              </p>
            </div>

            {mountedItem ? (
              <div className="mt-6 space-y-4 border-t border-slate-800/80 pt-5">
                <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-slate-300">
                  <div className="flex items-center gap-2">
                    <Save className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                    <span>
                      التقدم المحفوظ:{' '}
                      <strong className="font-mono-tabular text-white">
                        {mountedSave?.progressPercent ?? 0}%
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-400">
                      {mountedSave?.checkpointLabel ?? 'نقطة البداية جاهزة'}
                    </span>
                  </div>
                  <span className="font-mono-tabular text-slate-400">
                    {mountedSave ? `${mountedSave.playMinutes} دقيقة لعب` : 'جلسة جديدة'}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${mountedSave?.progressPercent ?? 5}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    data-testid="reopen-play-stage-btn"
                    onClick={onOpenPlayStage}
                    className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${accentBtnClass}`}
                  >
                    <Gamepad2 className="h-4 w-4" aria-hidden="true" />
                    <span>فتح شاشة اللعب الفوري</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onAdvanceSaveProgress(mountedItem)}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <Save className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                    <span>حفظ نقطة تقدم (+15%)</span>
                  </button>
                  <button
                    type="button"
                    onClick={onUnmount}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <span>إلغاء التركيب (Unmount)</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-6 grid grid-cols-2 gap-4 border-t border-slate-800/80 pt-5 sm:grid-cols-4">
                <div>
                  <div className="text-xs text-slate-400">إجمالي العناصر</div>
                  <div data-testid="hero-total-items" className="mt-1 text-lg font-semibold text-white font-mono-tabular">
                    {items.length.toLocaleString('en-US')}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">تشغيل بدون تثبيت</div>
                  <div className="mt-1 text-lg font-semibold text-white font-mono-tabular">
                    {streamableCount.toLocaleString('en-US')}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">الصيغ المدعومة</div>
                  <div dir="ltr" className="mt-1 text-xs font-semibold text-white font-mono-tabular whitespace-nowrap sm:text-sm">
                    PKG · ISO · JB · ROM
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">المستودعات النشطة</div>
                  <div className="mt-1 text-lg font-semibold text-white font-mono-tabular">
                    {repos.filter((r) => r.enabled).length}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="relative min-h-[220px] border-t border-slate-800/80 lg:col-span-5 lg:border-t-0 lg:border-r">
            {mountedItem ? (
              <CoverArt item={mountedItem} className="h-full min-h-[220px]" />
            ) : (
              <img
                src="/src/assets/images/cover_stellar_drift_1797268085884.jpg"
                alt="عرض بصري لواجهة الألعاب في CellXMB Studio"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            )}
          </div>
        </div>
      </section>

      {/* Filter, Sort & Search Toolbar */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-800 bg-[#111827] p-1">
            {CATEGORY_TABS.map((tab) => {
              const active = category === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setCategory(tab.id);
                    setCurrentPage(1);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active ? accentBtnClass : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    dir="ltr"
                    className={`font-mono-tabular text-[11px] ${
                      active ? 'text-white/90' : 'text-slate-400'
                    }`}
                  >
                    ({categoryCounts[tab.id].toLocaleString('en-US')})
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span
              data-testid="library-gamepad-status"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap ${
                connectedGamepad
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-slate-800 bg-slate-900/90 text-slate-400'
              }`}
            >
              <Gamepad2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{connectedGamepad ? `متصل: ${connectedGamepad}` : 'دعم يد التحكم (DualShock)'}</span>
            </span>
            {onOpenPkgFactory && (
              <button
                type="button"
                data-testid="open-usb-pkg-factory-btn"
                onClick={onOpenPkgFactory}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-blue-500/40 bg-blue-500/10 px-3.5 py-2 text-xs font-semibold text-blue-200 transition-colors hover:bg-blue-500/20 whitespace-nowrap shrink-0"
              >
                <Package className="h-4 w-4" aria-hidden="true" />
                <span>بناء تلقائي لـ .PKG والفلاشة</span>
              </button>
            )}
            <button
              type="button"
              data-testid="open-quick-add-btn"
              onClick={() => openQuickAddWithTitle(query)}
              className={`inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${accentBtnClass}`}
            >
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              <span>إضافة أي لعبة / ربط ملف</span>
            </button>
            <button
              type="button"
              data-testid="export-repo-cache-btn"
              onClick={handleExportRepoCache}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <FileJson className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              <span>تصدير repo_cache.json</span>
            </button>
            <button
              type="button"
              data-testid="toggle-repo-importer-btn"
              onClick={() => setShowRepoImporter((prev) => !prev)}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <FolderPlus className="h-4 w-4" aria-hidden="true" />
              <span>{showRepoImporter ? 'إخفاء المستورد' : 'استيراد JSON/URL'}</span>
            </button>
          </div>
        </div>

        {exportNotice && (
          <div
            role="status"
            data-testid="export-repo-cache-status"
            className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200"
          >
            <span>{exportNotice}</span>
            <button
              type="button"
              onClick={() => setExportNotice(null)}
              className="text-emerald-300 underline hover:text-white"
            >
              إخفاء
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="relative lg:col-span-3">
            <label htmlFor="library-search" className="sr-only">
              ابحث بالاسم أو Title ID أو النظام
            </label>
            <Search
              className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="library-search"
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="ابحث بالاسم، Title ID، أو النظام..."
              className="w-full rounded-lg border border-slate-800 bg-[#111827] py-2.5 pr-9 pl-3 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="region-filter" className="sr-only">
              المنطقة
            </label>
            <select
              id="region-filter"
              value={region}
              onChange={(e) => {
                setRegion(e.target.value as RegionCode | 'ALL_REGIONS');
                setCurrentPage(1);
              }}
              className="w-full rounded-lg border border-slate-800 bg-[#111827] px-3 py-2.5 text-sm text-slate-200 focus:border-blue-500 focus:outline-none"
            >
              <option value="ALL_REGIONS">كل المناطق</option>
              <option value="ALL">عالمي (ALL)</option>
              <option value="EUR">أوروبي (EUR)</option>
              <option value="USA">أمريكي (USA)</option>
              <option value="JAP">ياباني (JAP)</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="format-filter" className="sr-only">
              الصيغة
            </label>
            <select
              id="format-filter"
              value={formatFilter}
              onChange={(e) => {
                setFormatFilter(e.target.value as PackageFormat | 'ALL_FORMATS');
                setCurrentPage(1);
              }}
              className="w-full rounded-lg border border-slate-800 bg-[#111827] px-3 py-2.5 text-sm text-slate-200 focus:border-blue-500 focus:outline-none"
            >
              <option value="ALL_FORMATS">كل الصيغ</option>
              <option value="PKG">PKG (XMB)</option>
              <option value="ISO">ISO (مباشر)</option>
              <option value="JB">JB Folder</option>
              <option value="PS2BIN">PS2BIN</option>
              <option value="ROM">Retro ROM</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="sort-filter" className="sr-only">
              ترتيب المكتبة
            </label>
            <select
              id="sort-filter"
              data-testid="library-sort-select"
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as CatalogSortBy);
                setCurrentPage(1);
              }}
              className="w-full rounded-lg border border-slate-800 bg-[#111827] px-3 py-2.5 text-sm text-slate-200 focus:border-blue-500 focus:outline-none"
            >
              <option value="default">الترتيب: الافتراضي</option>
              <option value="title-asc">الاسم (A - Z)</option>
              <option value="title-desc">الاسم (Z - A)</option>
              <option value="size-asc">الحجم: الأصغر أولاً</option>
              <option value="size-desc">الحجم: الأكبر أولاً</option>
              <option value="streamable-first">التشغيل الفوري أولاً</option>
              <option value="system-asc">حسب النظام</option>
            </select>
          </div>

          <div className="flex items-center gap-2 lg:col-span-3">
            <label className="flex flex-1 cursor-pointer items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#111827] px-2.5 py-2.5 text-xs font-medium text-slate-200">
              <span className="flex items-center gap-1.5 truncate">
                <Wifi className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                <span className="truncate">بث مباشر</span>
              </span>
              <input
                type="checkbox"
                checked={streamableOnly}
                onChange={(e) => {
                  setStreamableOnly(e.target.checked);
                  setCurrentPage(1);
                }}
                className="h-4 w-4 shrink-0 accent-blue-600"
              />
            </label>
            <label className="flex flex-1 cursor-pointer items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#111827] px-2.5 py-2.5 text-xs font-medium text-slate-200">
              <span className="flex items-center gap-1.5 truncate">
                <Star className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
                <span className="truncate">المفضلة ({favoriteIds.length})</span>
              </span>
              <input
                type="checkbox"
                data-testid="favorites-only-toggle"
                checked={favoritesOnly}
                onChange={(e) => {
                  setFavoritesOnly(e.target.checked);
                  setCurrentPage(1);
                }}
                className="h-4 w-4 shrink-0 accent-blue-600"
              />
            </label>
          </div>
        </div>

        {/* Custom Repository / Remote URL / Local Folder Scanner Drawer */}
        {showRepoImporter && (
          <div className="space-y-4 rounded-xl border border-slate-800 bg-[#111827] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setImporterTab('feed');
                    setRepoError(null);
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    importerTab === 'feed'
                      ? accentBtnClass
                      : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  استيراد ملف JSON / CSV / TSV
                </button>
                <button
                  type="button"
                  data-testid="importer-tab-url"
                  onClick={() => {
                    setImporterTab('url');
                    setRepoError(null);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    importerTab === 'url'
                      ? accentBtnClass
                      : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>جلب من رابط URL (JSON/CSV/TSV)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImporterTab('folder');
                    setRepoError(null);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    importerTab === 'folder'
                      ? accentBtnClass
                      : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <FolderSearch className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>مسح مجلد محلي (ps3netsrv)</span>
                </button>
              </div>

              {importerTab === 'feed' && (
                <button
                  type="button"
                  onClick={handleLoadSampleFeed}
                  className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
                >
                  تعبئة نموذج CSV جاهز
                </button>
              )}
            </div>

            {importerTab === 'feed' ? (
              <form onSubmit={handleSubmitRepo} className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="repo-name-input" className="mb-1 block text-xs text-slate-300">
                      اسم المستودع
                    </label>
                    <input
                      id="repo-name-input"
                      type="text"
                      value={repoName}
                      onChange={(e) => setRepoName(e.target.value)}
                      placeholder="مثال: مكتبتي الضخمة"
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="repo-url-input" className="mb-1 block text-xs text-slate-300">
                      رابط المصدر (مرجعي)
                    </label>
                    <input
                      id="repo-url-input"
                      dir="ltr"
                      type="url"
                      value={repoUrl}
                      onChange={(e) => setRepoUrl(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200 font-mono-tabular focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="repo-json-input" className="text-xs text-slate-300">
                    محتوى JSON أو CSV أو TSV (يدعم استيراد +10,000 سطر وحفظها في IndexedDB)
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800">
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>اختيار ملف من جهازك</span>
                    <input
                      type="file"
                      accept=".json,.csv,.tsv,.txt"
                      onChange={(e) => void handleImportFileUpload(e.target.files?.[0])}
                      className="sr-only"
                    />
                  </label>
                </div>

                <textarea
                  id="repo-json-input"
                  dir="ltr"
                  rows={4}
                  value={repoJsonText}
                  onChange={(e) => setRepoJsonText(e.target.value)}
                  placeholder='{"items": [...]} أو title,titleId,category,region,formats,sizeMb'
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-xs text-slate-200 font-mono-tabular focus:border-blue-500 focus:outline-none"
                />

                <div className="flex items-center justify-end">
                  <button
                    type="submit"
                    className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${accentBtnClass}`}
                  >
                    حفظ واستيراد المستودع
                  </button>
                </div>
              </form>
            ) : importerTab === 'url' ? (
              <form onSubmit={handleFetchRemoteFeed} className="space-y-4">
                <p className="text-xs leading-relaxed text-slate-400">
                  أدخل رابطاً عاماً (<span dir="ltr" className="font-mono-tabular text-slate-200">HTTPS/HTTP</span>) لملف{' '}
                  <span dir="ltr" className="font-mono-tabular text-slate-200">JSON</span> أو{' '}
                  <span dir="ltr" className="font-mono-tabular text-slate-200">CSV</span> أو{' '}
                  <span dir="ltr" className="font-mono-tabular text-slate-200">TSV</span> (مثل قوائم GitHub Raw أو أرشيفات المشاريع الحرة) لجلبه عبر الخادم دون قيود المتصفح.
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label htmlFor="remote-feed-name" className="mb-1 block text-xs text-slate-300">
                      اسم المستودع (اختياري)
                    </label>
                    <input
                      id="remote-feed-name"
                      type="text"
                      value={remoteFeedName}
                      onChange={(e) => setRemoteFeedName(e.target.value)}
                      placeholder="مثال: أرشيف Homebrew"
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="remote-feed-url" className="mb-1 block text-xs text-slate-300">
                      رابط القائمة الخارجية
                    </label>
                    <input
                      id="remote-feed-url"
                      data-testid="remote-feed-url-input"
                      dir="ltr"
                      type="url"
                      value={remoteFeedUrl}
                      onChange={(e) => setRemoteFeedUrl(e.target.value)}
                      placeholder="https://raw.githubusercontent.com/.../catalog.json"
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white font-mono-tabular focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-end">
                  <button
                    type="submit"
                    data-testid="remote-feed-submit-btn"
                    disabled={fetchingRemoteFeed}
                    className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors disabled:opacity-60 ${accentBtnClass}`}
                  >
                    <Globe className="h-4 w-4" aria-hidden="true" />
                    <span>{fetchingRemoteFeed ? 'جاري الجلب...' : 'جلب واستيراد القائمة الآن'}</span>
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleScanLocalFolder} className="space-y-4">
                <p className="text-xs leading-relaxed text-slate-400">
                  عند تشغيل الخادم محلياً على جهازك، أدخل مسار مجلد مكتبتك (مثل{' '}
                  <span dir="ltr" className="font-mono-tabular text-slate-200">
                    D:\PS3_ps3netsrv
                  </span>{' '}
                  أو{' '}
                  <span dir="ltr" className="font-mono-tabular text-slate-200">
                    /media/ps3
                  </span>
                  ) ليقوم بمسح ملفات <span dir="ltr" className="font-mono-tabular">.iso / .pkg / .bin / .rom</span> ومجلدات JB تلقائياً.
                </p>
                <div className="flex flex-col gap-3 sm:flex-row">
                  <input
                    dir="ltr"
                    type="text"
                    value={folderPathInput}
                    onChange={(e) => setFolderPathInput(e.target.value)}
                    placeholder="D:\PS3_ps3netsrv"
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white font-mono-tabular focus:border-blue-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={scanningFolder}
                    className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60 ${accentBtnClass}`}
                  >
                    <FolderSearch className="h-4 w-4" aria-hidden="true" />
                    <span>{scanningFolder ? 'جاري المسح...' : 'مسح المجلد وإضافة الملفات'}</span>
                  </button>
                </div>
              </form>
            )}

            {repoError && (
              <p role="alert" className="text-xs font-medium text-red-400">
                {repoError}
              </p>
            )}
            {repoSuccess && <p className="text-xs font-medium text-emerald-400">{repoSuccess}</p>}
          </div>
        )}
      </section>

      {/* Catalog Grid + Pagination */}
      {sortedFiltered.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-10 text-center">
          <p className="text-base font-medium text-white">لا توجد عناصر تطابق الفلاتر الحالية</p>
          <p className="mt-1 text-xs text-slate-400">
            يمكنك إضافة أي لعبة مخصصة يدوياً وربطها بمسار <span dir="ltr" className="font-mono-tabular">ps3netsrv</span> أو رابط تحميل مباشر، أو إعادة ضبط الفلاتر.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              data-testid="quick-add-from-search-btn"
              onClick={() => openQuickAddWithTitle(query)}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold ${accentBtnClass}`}
            >
              <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{query.trim() ? `إضافة «${query.trim()}» وتشغيلها الآن` : 'إضافة لعبة جديدة الآن'}</span>
            </button>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>إعادة ضبط الفلاتر</span>
            </button>
          </div>
        </div>
      ) : (
        <section aria-label="قائمة المكتبة" className="space-y-5">
          {/* Top Compact Status & Page Size Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-[#111827]/90 px-4 py-3 text-xs">
            <div className="text-slate-300">
              عرض{' '}
              <span dir="ltr" className="font-semibold text-white font-mono-tabular">
                {rangeStart.toLocaleString('en-US')}–{rangeEnd.toLocaleString('en-US')}
              </span>{' '}
              من أصل{' '}
              <span dir="ltr" className="font-semibold text-white font-mono-tabular">
                {sortedFiltered.length.toLocaleString('en-US')}
              </span>{' '}
              عنصر
            </div>

            <div className="flex items-center gap-3">
              <label htmlFor="page-size-select" className="text-slate-400">
                في كل صفحة:
              </label>
              <select
                id="page-size-select"
                dir="ltr"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-white font-mono-tabular focus:border-blue-500 focus:outline-none"
              >
                <option value={24}>24</option>
                <option value={48}>48</option>
                <option value={96}>96</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {pagedItems.map((item, idx) => {
              const chosenFormat = selectedFormats[item.id] ?? item.formats[0];
              const isMounted = mountedItemId === item.id;
              const save = saveSlots[item.id];
              const inQueue = downloads.some((d) => d.itemId === item.id && d.format === chosenFormat);
              const isPadFocused = gamepadFocusIdx === idx;

              return (
                <article
                  key={item.id}
                  data-gamepad-focused={isPadFocused ? 'true' : undefined}
                  className={`group flex flex-col overflow-hidden rounded-xl border bg-[#111827] transition-colors ${
                    isPadFocused
                      ? 'border-blue-400 ring-2 ring-blue-500/60'
                      : 'border-slate-800/80 hover:border-slate-700'
                  }`}
                >
                  <CoverArt item={item} className="aspect-[4/3] w-full shrink-0" />

                  <div className="flex flex-1 flex-col justify-between p-5">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-semibold text-white">{item.titleAr}</h3>
                        <button
                          type="button"
                          data-testid={`fav-btn-${item.id}`}
                          aria-pressed={favoriteSet.has(item.id)}
                          aria-label={
                            favoriteSet.has(item.id)
                              ? `إزالة ${item.titleAr} من المفضلة`
                              : `إضافة ${item.titleAr} إلى المفضلة`
                          }
                          onClick={() => onToggleFavorite(item.id)}
                          className={`rounded-lg border p-1.5 transition-colors shrink-0 ${
                            favoriteSet.has(item.id)
                              ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                              : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-amber-300'
                          }`}
                        >
                          <Star
                            className={`h-3.5 w-3.5 ${favoriteSet.has(item.id) ? 'fill-amber-400' : ''}`}
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                      <div
                        dir="ltr"
                        className="mt-1 flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-xs text-slate-400 font-mono-tabular"
                      >
                        <span>{item.titleId}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.region}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatStorageMb(item.sizeMb)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.firmware}</span>
                      </div>
                      <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-slate-300">
                        {item.summaryAr}
                      </p>
                      {save && (
                        <p className={`mt-2 text-xs font-mono-tabular ${accentTextClass}`}>
                          تقدم محفوظ: {save.progressPercent}% ({save.checkpointLabel})
                        </p>
                      )}
                    </div>

                    <div className="mt-5 space-y-3 border-t border-slate-800/80 pt-4">
                      <div className="flex items-center justify-between gap-3">
                        <label htmlFor={`fmt-${item.id}`} className="text-xs text-slate-400">
                          صيغة الملف
                        </label>
                        <select
                          id={`fmt-${item.id}`}
                          dir="ltr"
                          value={chosenFormat}
                          onChange={(e) =>
                            setSelectedFormats((prev) => ({
                              ...prev,
                              [item.id]: e.target.value as PackageFormat,
                            }))
                          }
                          className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-200 font-mono-tabular focus:border-blue-500 focus:outline-none"
                        >
                          {item.formats.map((fmt) => (
                            <option key={fmt} value={fmt}>
                              {fmt}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {item.streamable && (
                          <button
                            type="button"
                            onClick={() => onMountInstantPlay(item, chosenFormat)}
                            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                              isMounted
                                ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                                : accentBtnClass
                            }`}
                          >
                            {isMounted ? (
                              <>
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>مثبّت في الذاكرة</span>
                              </>
                            ) : (
                              <>
                                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>تشغيل فوري (بدون تثبيت)</span>
                              </>
                            )}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onQueueDownload(item, chosenFormat)}
                          disabled={inQueue}
                          aria-label={`تحميل ${item.titleAr} بصيغة ${chosenFormat}`}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{inQueue ? 'في الطابور' : `تحميل ${chosenFormat}`}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onOpenInModder(item)}
                          aria-label={`تعديل ${item.titleAr}`}
                          className="inline-flex items-center justify-center rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Smooth Pagination Bar */}
          {totalPages > 1 && (
            <nav
              aria-label="تصفح صفحات المكتبة"
              data-testid="library-pagination"
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800/80 bg-[#111827] px-4 py-3"
            >
              <div className="text-xs text-slate-400">
                صفحة{' '}
                <span dir="ltr" className="font-semibold text-white font-mono-tabular">
                  {safePage.toLocaleString('en-US')} / {totalPages.toLocaleString('en-US')}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => {
                    setCurrentPage((p) => Math.max(1, p - 1));
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
                >
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>السابق</span>
                </button>

                {visiblePageNumbers.map((p, idx) =>
                  p === 'dots' ? (
                    <span key={`dots-${idx}`} className="px-2 text-xs text-slate-500">
                      ...
                    </span>
                  ) : (
                    <button
                      key={p}
                      type="button"
                      onClick={() => {
                        setCurrentPage(p);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className={`min-w-[34px] rounded-lg px-2.5 py-1.5 text-xs font-mono-tabular transition-colors ${
                        p === safePage
                          ? accentBtnClass + ' font-semibold'
                          : 'border border-slate-800 bg-slate-950 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {p}
                    </button>
                  )
                )}

                <button
                  type="button"
                  data-testid="pagination-next-btn"
                  disabled={safePage >= totalPages}
                  onClick={() => {
                    setCurrentPage((p) => Math.min(totalPages, p + 1));
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
                >
                  <span>التالي</span>
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </nav>
          )}
        </section>
      )}

      {/* Download Queue & Repo Sources Split */}
      <section className="grid grid-cols-1 gap-6 border-t border-slate-800/80 pt-8 lg:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-slate-800 bg-[#111827] p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">طابور التحميل والتحقق (SHA-1)</h2>
            <span className="text-xs text-slate-400 font-mono-tabular">{downloads.length} ملف</span>
          </div>
          {downloads.length === 0 ? (
            <p className="py-4 text-xs text-slate-400">
              لم تضف أي حزمة للتحميل بعد. اختر صيغة من أي بطاقة واضغط تحميل.
            </p>
          ) : (
            <ul className="divide-y divide-slate-800/80">
              {downloads.map((job) => (
                <li key={job.id} className="py-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-white">
                      {job.title} ({job.format})
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono-tabular text-slate-300">
                        {job.status === 'verified' ? 'مكتمل ومفحوص' : `${job.progress}%`}
                      </span>
                      {(job.blobUrl || job.downloadUrl) && (
                        <a
                          href={job.blobUrl || job.downloadUrl}
                          download={job.fileName || `${job.titleId}.pkg`}
                          target={job.downloadUrl ? '_blank' : undefined}
                          rel={job.downloadUrl ? 'noopener noreferrer' : undefined}
                          className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/25"
                        >
                          <Download className="h-3 w-3" aria-hidden="true" />
                          <span>حفظ الملف</span>
                        </a>
                      )}
                      {job.status !== 'verified' && (
                        <button
                          type="button"
                          onClick={() => onToggleDownloadPause(job.id)}
                          aria-label={job.status === 'paused' ? `استئناف ${job.title}` : `إيقاف ${job.title}`}
                          className="rounded border border-slate-700 p-1 text-slate-300 hover:bg-slate-800"
                        >
                          {job.status === 'paused' ? (
                            <Play className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <Pause className="h-3 w-3" aria-hidden="true" />
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onRemoveDownload(job.id)}
                        aria-label={`حذف ${job.title} من الطابور`}
                        className="rounded border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-red-400"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        job.status === 'verified' ? 'bg-emerald-500' : 'bg-blue-500'
                      }`}
                      style={{ width: `${job.progress}%` }}
                    />
                  </div>
                  <div
                    dir="ltr"
                    className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 font-mono-tabular"
                  >
                    <span>SHA-1: {job.sha1}</span>
                    <span>{formatStorageMb(job.sizeMb)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-3 rounded-xl border border-slate-800 bg-[#111827] p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">المستودعات المتصلة</h2>
            <span className="text-xs text-slate-400 font-mono-tabular">{repos.length} مصدر</span>
          </div>
          <ul className="divide-y divide-slate-800/80">
            {repos.map((repo) => (
              <li key={repo.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium text-white">{repo.name}</div>
                  <div dir="ltr" className="mt-0.5 truncate text-right text-[11px] text-slate-400 font-mono-tabular">
                    {repo.url} · {repo.itemCount.toLocaleString('en-US')} items
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onToggleRepo(repo.id);
                      setCurrentPage(1);
                    }}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      repo.enabled
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                        : 'border-slate-700 bg-slate-900 text-slate-400'
                    }`}
                  >
                    {repo.enabled ? 'مفعّل' : 'معطّل'}
                  </button>
                  {repo.kind === 'custom' && (
                    <button
                      type="button"
                      onClick={() => onRemoveRepo(repo.id)}
                      aria-label={`حذف ${repo.name}`}
                      className="rounded-md border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Quick-Add Any Game Modal */}
      {showQuickAdd && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-add-title"
          data-testid="quick-add-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-700 bg-[#111827] p-6">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 id="quick-add-title" className="text-base font-bold text-white">
                إضافة أي لعبة أو ربط ملف خاص للعب والتحميل
              </h2>
              <button
                type="button"
                onClick={() => setShowQuickAdd(false)}
                aria-label="إغلاق نافذة إضافة لعبة"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="quick-game-title" className="mb-1 block text-xs text-slate-300">
                  اسم اللعبة أو الأداة
                </label>
                <input
                  id="quick-game-title"
                  data-testid="quick-add-title-input"
                  type="text"
                  value={quickTitle}
                  onChange={(e) => setQuickTitle(e.target.value)}
                  placeholder="مثال: My Homebrew Game / Retro Pack"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="quick-game-id" className="mb-1 block text-xs text-slate-300">
                  المعرف (Title ID)
                </label>
                <input
                  id="quick-game-id"
                  dir="ltr"
                  type="text"
                  maxLength={9}
                  value={quickTitleId}
                  onChange={(e) => setQuickTitleId(e.target.value.toUpperCase())}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white font-mono-tabular focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="quick-game-cat" className="mb-1 block text-xs text-slate-300">
                  القسم / النظام
                </label>
                <select
                  id="quick-game-cat"
                  value={quickCategory}
                  onChange={(e) => setQuickCategory(e.target.value as ItemCategory)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                >
                  <option value="homebrew-games">ألعاب PS3 / Homebrew</option>
                  <option value="classics">كلاسيكيات PS1 / PS2 / PSP</option>
                  <option value="retro">الأنظمة القديمة (NES/SNES/GBA)</option>
                  <option value="apps">أدوات وتطبيقات</option>
                </select>
              </div>

              <div>
                <label htmlFor="quick-game-fmt" className="mb-1 block text-xs text-slate-300">
                  صيغة التشغيل والتحميل
                </label>
                <select
                  id="quick-game-fmt"
                  dir="ltr"
                  value={quickFormat}
                  onChange={(e) => setQuickFormat(e.target.value as PackageFormat)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white font-mono-tabular focus:border-blue-500 focus:outline-none"
                >
                  <option value="ISO">ISO</option>
                  <option value="PKG">PKG</option>
                  <option value="JB">JB</option>
                  <option value="ROM">ROM</option>
                  <option value="PS2BIN">PS2BIN</option>
                </select>
              </div>

              <div>
                <label htmlFor="quick-game-path" className="mb-1 block text-xs text-slate-300">
                  مسار ps3netsrv أو القرص
                </label>
                <input
                  id="quick-game-path"
                  dir="ltr"
                  type="text"
                  value={quickPath}
                  onChange={(e) => setQuickPath(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white font-mono-tabular focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="quick-game-url" className="mb-1 block text-xs text-slate-300">
                  رابط تحميل مباشر (اختياري HTTPS/HTTP)
                </label>
                <input
                  id="quick-game-url"
                  dir="ltr"
                  type="url"
                  value={quickUrl}
                  onChange={(e) => setQuickUrl(e.target.value)}
                  placeholder="https://example.com/my-homebrew-game.pkg"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white font-mono-tabular focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label htmlFor="quick-game-cover" className="text-xs text-slate-300">
                    صورة غلاف اللعبة (رابط أو ملف من جهازك)
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-800">
                    <ImagePlus className="h-3 w-3" aria-hidden="true" />
                    <span>رفع صورة غلاف</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => handleQuickCoverFile(e.target.files?.[0])}
                      className="sr-only"
                    />
                  </label>
                </div>
                <input
                  id="quick-game-cover"
                  data-testid="quick-add-cover-input"
                  dir="ltr"
                  type="text"
                  value={quickCoverUrl}
                  onChange={(e) => setQuickCoverUrl(e.target.value)}
                  placeholder="https://... أو ارفع صورة من جهازك"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white font-mono-tabular focus:border-blue-500 focus:outline-none"
                />
              </div>

              <p className="sm:col-span-2 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
                ملاحظة قانونية: الألعاب التجارية المحمية (مثل GTA V) غير مضمّنة مسبقاً في التطبيق؛ يمكنك هنا ربط نسختك الاحتياطية الخاصة (مثل <span dir="ltr" className="font-mono-tabular text-slate-200">BLES01807</span> على <span dir="ltr" className="font-mono-tabular text-slate-200">/net0/PS3ISO</span>) مع صورتها لتظهر في المكتبة وتُصدَّر إلى حزمة الـ PS3.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-800 pt-4">
              <button
                type="button"
                onClick={() => handleSubmitQuickAdd(false)}
                disabled={!quickTitle.trim()}
                className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
              >
                إضافة إلى المكتبة فقط
              </button>
              <button
                type="button"
                data-testid="quick-add-play-submit-btn"
                onClick={() => handleSubmitQuickAdd(true)}
                disabled={!quickTitle.trim()}
                className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-50 ${accentBtnClass}`}
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>إضافة والبدء باللعب فوراً</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

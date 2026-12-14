import { useEffect, useMemo, useState } from 'react';
import {
  Cpu,
  GitBranch,
  Library,
  Menu,
  Palette,
  Sliders,
  X,
} from 'lucide-react';
import { INITIAL_CATALOG, INITIAL_REPOS, THEME_PRESETS, WALLPAPER_ART_PATH } from './data/catalog';
import { generateExpandedCatalog } from './utils/bulkCatalog';
import { loadCustomItemsFromDb, saveCustomItemsToDb } from './utils/libraryDb';
import { buildDownloadArtifactForItem } from './utils/packageBuilder';
import type {
  CatalogItem,
  ConsoleState,
  DownloadJob,
  ModPatch,
  PackageFormat,
  RepoSource,
  SaveProgressSlot,
  ThemeConfig,
} from './types/ps3';
import { LibraryView } from './components/LibraryView';
import { ModderStudioView } from './components/ModderStudioView';
import { ConsoleControlView } from './components/ConsoleControlView';
import { ThemesView } from './components/ThemesView';
import { GitHubPkgView } from './components/GitHubPkgView';
import { PlayStageModal } from './components/PlayStageModal';

type ActiveTab = 'library' | 'modder' | 'console' | 'themes' | 'github';

const STORAGE_KEYS = {
  saves: 'cellxmb_saves_v1',
  repos: 'cellxmb_repos_v1',
  console: 'cellxmb_console_v1',
  theme: 'cellxmb_theme_v1',
  mods: 'cellxmb_mods_v1',
  favorites: 'cellxmb_favorites_v1',
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function mergeInitialRepos(stored: RepoSource[]): RepoSource[] {
  const map = new Map(stored.map((r) => [r.id, r]));
  const mergedBuiltins = INITIAL_REPOS.map((base) => {
    const prev = map.get(base.id);
    return prev ? { ...base, enabled: prev.enabled } : base;
  });
  const customs = stored.filter((r) => r.kind === 'custom');
  return [...customs, ...mergedBuiltins];
}

const DEFAULT_CONSOLE: ConsoleState = {
  ps3Ip: '192.168.1.100',
  netsrvPort: 38008,
  firmwareMode: 'CFW Evilnat 4.91',
  cobraEnabled: true,
  syscallsDisabled: false,
  fanMode: 'auto-temp',
  targetTempC: 65,
  manualFanPercent: 38,
  cpuTempC: 61,
  rsxTempC: 64,
  ledColor: 'green',
  mountedItemId: null,
  mountedFormat: null,
  tmpCacheMb: 480,
  packagesFolderMb: 2150,
  freeStorageGb: 184.5,
};

const DEFAULT_THEME: ThemeConfig = {
  presetId: 'obsidian-sapphire',
  useArtWallpaper: true,
  waveMotion: true,
  highContrastText: false,
};

const NAV_ITEMS: { id: ActiveTab; label: string; icon: typeof Library }[] = [
  { id: 'library', label: 'المكتبة والتشغيل', icon: Library },
  { id: 'modder', label: 'التعديل و SFO', icon: Sliders },
  { id: 'console', label: 'التحكم بالجهاز', icon: Cpu },
  { id: 'themes', label: 'الخلفيات والثيمات', icon: Palette },
  { id: 'github', label: 'مصنع GitHub', icon: GitBranch },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('library');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [repos, setRepos] = useState<RepoSource[]>(() =>
    mergeInitialRepos(readStorage(STORAGE_KEYS.repos, INITIAL_REPOS))
  );
  const [customItems, setCustomItems] = useState<CatalogItem[]>([]);
  const [customDbReady, setCustomDbReady] = useState(false);
  const [saveSlots, setSaveSlots] = useState<Record<string, SaveProgressSlot>>(() =>
    readStorage(STORAGE_KEYS.saves, {})
  );
  const [consoleState, setConsoleState] = useState<ConsoleState>(() =>
    readStorage(STORAGE_KEYS.console, DEFAULT_CONSOLE)
  );
  const [theme, setTheme] = useState<ThemeConfig>(() => readStorage(STORAGE_KEYS.theme, DEFAULT_THEME));
  const [customMods, setCustomMods] = useState<Record<string, ModPatch[]>>(() =>
    readStorage(STORAGE_KEYS.mods, {})
  );
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() =>
    readStorage(STORAGE_KEYS.favorites, [])
  );

  const [downloads, setDownloads] = useState<DownloadJob[]>([]);
  const [modderItemId, setModderItemId] = useState<string>(INITIAL_CATALOG[0].id);
  const [activePlaySession, setActivePlaySession] = useState<{
    item: CatalogItem;
    format: PackageFormat;
  } | null>(null);

  // Load large user-imported catalogs from IndexedDB
  useEffect(() => {
    let active = true;
    loadCustomItemsFromDb().then((loaded) => {
      if (active) {
        if (loaded.length > 0) setCustomItems(loaded);
        setCustomDbReady(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!customDbReady) return;
    void saveCustomItemsToDb(customItems);
  }, [customItems, customDbReady]);

  // Persist user settings/repos locally
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.repos, JSON.stringify(repos));
      localStorage.setItem(STORAGE_KEYS.saves, JSON.stringify(saveSlots));
      localStorage.setItem(STORAGE_KEYS.console, JSON.stringify(consoleState));
      localStorage.setItem(STORAGE_KEYS.theme, JSON.stringify(theme));
      localStorage.setItem(STORAGE_KEYS.mods, JSON.stringify(customMods));
      localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(favoriteIds));
    } catch {
      // Ignore storage quota errors in restricted frames
    }
  }, [repos, saveSlots, consoleState, theme, customMods, favoriteIds]);

  // Simulate realistic download progress + SHA-1 verification for queued jobs
  useEffect(() => {
    const hasActive = downloads.some((d) => d.status === 'downloading' || d.status === 'queued');
    if (!hasActive) return;

    const timer = setInterval(() => {
      setDownloads((prev) =>
        prev.map((job) => {
          if (job.status === 'paused' || job.status === 'verified') return job;
          const nextProg = Math.min(100, job.progress + 20);
          return {
            ...job,
            progress: nextProg,
            status: nextProg >= 100 ? 'verified' : 'downloading',
          };
        })
      );
    }, 650);

    return () => clearInterval(timer);
  }, [downloads]);

  const scale10kItems = useMemo(() => generateExpandedCatalog(10000, 'builtin-scale-10k'), []);
  const enabledRepoIds = useMemo(
    () => new Set(repos.filter((r) => r.enabled).map((r) => r.id)),
    [repos]
  );

  const allItems = useMemo(() => {
    const activeCustom = customItems.filter((item) => !item.repoId || enabledRepoIds.has(item.repoId));
    const activeCurated = INITIAL_CATALOG.filter((item) => !item.repoId || enabledRepoIds.has(item.repoId));
    const activeScale = enabledRepoIds.has('builtin-scale-10k') ? scale10kItems : [];
    return [...activeCustom, ...activeCurated, ...activeScale];
  }, [customItems, enabledRepoIds, scale10kItems]);

  const activePreset = THEME_PRESETS[theme.presetId];

  const handleMountInstantPlay = (item: CatalogItem, format: PackageFormat) => {
    setConsoleState((prev) => ({
      ...prev,
      mountedItemId: item.id,
      mountedFormat: format,
    }));
    setSaveSlots((prev) => {
      if (prev[item.id]) return prev;
      return {
        ...prev,
        [item.id]: {
          itemId: item.id,
          titleId: item.titleId,
          progressPercent: 10,
          lastPlayedAt: new Date().toISOString(),
          playMinutes: 5,
          checkpointLabel: 'بداية الجلسة الفورية',
        },
      };
    });
    setActivePlaySession({ item, format });
  };

  const handleUnmount = () => {
    setConsoleState((prev) => ({
      ...prev,
      mountedItemId: null,
      mountedFormat: null,
    }));
    setActivePlaySession(null);
  };

  const handleSaveStageProgress = (
    item: CatalogItem,
    progressPercent: number,
    checkpointLabel: string
  ) => {
    setSaveSlots((prev) => {
      const current = prev[item.id];
      return {
        ...prev,
        [item.id]: {
          itemId: item.id,
          titleId: item.titleId,
          progressPercent: Math.max(current?.progressPercent ?? 0, Math.min(100, progressPercent)),
          lastPlayedAt: new Date().toISOString(),
          playMinutes: (current?.playMinutes ?? 0) + 5,
          checkpointLabel,
        },
      };
    });
  };

  const handleAdvanceSaveProgress = (item: CatalogItem) => {
    setSaveSlots((prev) => {
      const current = prev[item.id];
      const nextProgress = Math.min(100, (current?.progressPercent ?? 0) + 15);
      const nextMinutes = (current?.playMinutes ?? 0) + 12;
      return {
        ...prev,
        [item.id]: {
          itemId: item.id,
          titleId: item.titleId,
          progressPercent: nextProgress,
          lastPlayedAt: new Date().toISOString(),
          playMinutes: nextMinutes,
          checkpointLabel:
            nextProgress >= 100
              ? 'مكتمل 100% — محفوظ على dev_hdd0'
              : `نقطة حفظ #${Math.ceil(nextProgress / 15)}`,
        },
      };
    });
  };

  const handleQueueDownload = (item: CatalogItem, format: PackageFormat) => {
    if (item.downloadUrl) {
      const a = document.createElement('a');
      a.href = item.downloadUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.download = `${item.titleId}.${format === 'PKG' ? 'pkg' : 'bin'}`;
      a.click();

      setDownloads((prev) => [
        {
          id: `${item.id}-${format}-${Date.now()}`,
          itemId: item.id,
          title: item.titleAr,
          titleId: item.titleId,
          format,
          sizeMb: item.sizeMb,
          progress: 100,
          status: 'verified',
          sha1: 'EXTERNAL-HTTPS-SOURCE',
          downloadUrl: item.downloadUrl,
        },
        ...prev,
      ]);
      return;
    }

    const artifact = buildDownloadArtifactForItem(item, format, activePreset.accentHex);
    const copy = new Uint8Array(artifact.bytes.length);
    copy.set(artifact.bytes);
    const blobUrl = URL.createObjectURL(new Blob([copy.buffer], { type: artifact.mimeType }));

    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = artifact.filename;
    a.click();

    setDownloads((prev) => [
      {
        id: `${item.id}-${format}-${Date.now()}`,
        itemId: item.id,
        title: item.titleAr,
        titleId: item.titleId,
        format,
        sizeMb: item.sizeMb,
        progress: 100,
        status: 'verified',
        sha1: artifact.sha1Hex,
        fileName: artifact.filename,
        blobUrl,
      },
      ...prev,
    ]);
  };

  const handleToggleDownloadPause = (jobId: string) => {
    setDownloads((prev) =>
      prev.map((j) =>
        j.id === jobId
          ? { ...j, status: j.status === 'paused' ? 'downloading' : 'paused' }
          : j
      )
    );
  };

  const handleRemoveDownload = (jobId: string) => {
    setDownloads((prev) => {
      const target = prev.find((j) => j.id === jobId);
      if (target?.blobUrl) {
        URL.revokeObjectURL(target.blobUrl);
      }
      return prev.filter((j) => j.id !== jobId);
    });
  };

  const handleImportCustomRepo = (name: string, url: string, imported: CatalogItem[]) => {
    const repoId = `repo-${Date.now()}`;
    const tagged = imported.map((it) => ({ ...it, repoId }));
    const newRepo: RepoSource = {
      id: repoId,
      name,
      url,
      enabled: true,
      itemCount: tagged.length,
      kind: 'custom',
    };
    setRepos((prev) => [newRepo, ...prev]);
    setCustomItems((prev) => [...tagged, ...prev]);
  };

  const handleToggleRepo = (repoId: string) => {
    setRepos((prev) =>
      prev.map((r) => (r.id === repoId ? { ...r, enabled: !r.enabled } : r))
    );
  };

  const handleRemoveRepo = (repoId: string) => {
    setRepos((prev) => prev.filter((r) => r.id !== repoId || r.kind === 'builtin'));
    setCustomItems((prev) => prev.filter((item) => item.repoId !== repoId));
  };

  const handleToggleMod = (itemId: string, modId: string) => {
    const baseItem = allItems.find((i) => i.id === itemId);
    const currentList = customMods[itemId] ?? baseItem?.defaultMods ?? [];
    const updated = currentList.map((m) =>
      m.id === modId ? { ...m, enabled: !m.enabled } : m
    );
    setCustomMods((prev) => ({ ...prev, [itemId]: updated }));
  };

  const handleAddCustomMod = (itemId: string, mod: ModPatch) => {
    const baseItem = allItems.find((i) => i.id === itemId);
    const currentList = customMods[itemId] ?? baseItem?.defaultMods ?? [];
    setCustomMods((prev) => ({ ...prev, [itemId]: [mod, ...currentList] }));
  };

  const handleCleanTmpCache = () => {
    setConsoleState((prev) => ({
      ...prev,
      freeStorageGb: Number((prev.freeStorageGb + prev.tmpCacheMb / 1024).toFixed(1)),
      tmpCacheMb: 0,
    }));
  };

  const handleToggleFavorite = (itemId: string) => {
    setFavoriteIds((prev) =>
      prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [itemId, ...prev]
    );
  };

  const handleQuickAddGame = (item: CatalogItem, autoPlay: boolean) => {
    const quickRepoId = 'repo-user-quickadd';
    const taggedItem: CatalogItem = { ...item, repoId: quickRepoId };
    setCustomItems((prev) => [taggedItem, ...prev]);
    setRepos((prev) => {
      const exists = prev.find((r) => r.id === quickRepoId);
      if (exists) {
        return prev.map((r) =>
          r.id === quickRepoId ? { ...r, enabled: true, itemCount: r.itemCount + 1 } : r
        );
      }
      return [
        {
          id: quickRepoId,
          name: 'ألعاب المستخدم المضافة يدوياً',
          url: 'local://user-library',
          enabled: true,
          itemCount: 1,
          kind: 'custom',
        },
        ...prev,
      ];
    });
    if (autoPlay) {
      handleMountInstantPlay(taggedItem, taggedItem.formats[0]);
    }
  };

  return (
    <div
      data-theme-preset={theme.presetId}
      className="relative min-h-screen bg-[#090D16] text-slate-100"
    >
      {/* Ambient XMB Wallpaper Layer */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        {theme.useArtWallpaper && (
          <img
            src={WALLPAPER_ART_PATH}
            alt=""
            className={`h-full w-full object-cover opacity-25 ${theme.waveMotion ? 'xmb-wave-motion' : ''}`}
          />
        )}
        <div
          className={`absolute inset-0 bg-gradient-to-b ${activePreset.waveTint}`}
        />
        <div
          className={`absolute inset-0 ${
            theme.highContrastText ? 'bg-[#090D16]/85' : 'bg-[#090D16]/72'
          }`}
        />
      </div>

      {/* 3-Zone Top Bar Contract (<= 64px sticky height) */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#090D16]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('library')}
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
          >
            CellXMB Studio
          </button>

          {/* Zone 2: 5 Single-line Nav Links */}
          <nav aria-label="التنقل الرئيسي" className="hidden items-center gap-6 md:flex">
            {NAV_ITEMS.map((nav) => {
              const active = activeTab === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => setActiveTab(nav.id)}
                  className={`relative py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active ? 'text-white' : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  <span>{nav.label}</span>
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute right-0 bottom-0 left-0 h-0.5 rounded-full"
                      style={{ backgroundColor: activePreset.accentHex }}
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary CTA + Mobile Menu Toggle */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveTab('github');
                setMobileMenuOpen(false);
              }}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${activePreset.btnClass}`}
            >
              تصدير حزمة PKG
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'إغلاق القائمة' : 'فتح القائمة'}
              aria-expanded={mobileMenuOpen}
              className="inline-flex items-center justify-center rounded-lg border border-slate-800 p-2 text-slate-300 hover:bg-slate-800 md:hidden"
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Drawer Nav (only when toggled) */}
        {mobileMenuOpen && (
          <nav
            aria-label="قائمة الجوال"
            className="border-t border-slate-800 bg-[#090D16] px-4 py-3 md:hidden"
          >
            <div className="grid grid-cols-1 gap-1">
              {NAV_ITEMS.map((nav) => {
                const Icon = nav.icon;
                const active = activeTab === nav.id;
                return (
                  <button
                    key={nav.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(nav.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                      active ? activePreset.btnClass : 'text-slate-300 hover:bg-slate-800/70'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{nav.label}</span>
                  </button>
                );
              })}
            </div>
          </nav>
        )}
      </header>

      {/* Main Content */}
      <main className="relative z-10 mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {activeTab === 'library' && (
          <LibraryView
            items={allItems}
            repos={repos}
            saveSlots={saveSlots}
            favoriteIds={favoriteIds}
            mountedItemId={consoleState.mountedItemId}
            mountedFormat={consoleState.mountedFormat}
            downloads={downloads}
            accentBtnClass={activePreset.btnClass}
            accentTextClass={activePreset.textAccentClass}
            ps3Ip={consoleState.ps3Ip}
            onMountInstantPlay={handleMountInstantPlay}
            onUnmount={handleUnmount}
            onAdvanceSaveProgress={handleAdvanceSaveProgress}
            onQueueDownload={handleQueueDownload}
            onToggleDownloadPause={handleToggleDownloadPause}
            onRemoveDownload={handleRemoveDownload}
            onOpenInModder={(item) => {
              setModderItemId(item.id);
              setActiveTab('modder');
            }}
            onToggleFavorite={handleToggleFavorite}
            onQuickAddGame={handleQuickAddGame}
            onOpenPlayStage={() => {
              const found = allItems.find((i) => i.id === consoleState.mountedItemId);
              if (found) {
                setActivePlaySession({
                  item: found,
                  format: consoleState.mountedFormat ?? found.formats[0],
                });
              }
            }}
            onOpenPkgFactory={() => setActiveTab('github')}
            onImportCustomRepo={handleImportCustomRepo}
            onToggleRepo={handleToggleRepo}
            onRemoveRepo={handleRemoveRepo}
          />
        )}

        {activeTab === 'modder' && (
          <ModderStudioView
            items={
              allItems.slice(0, 100).some((i) => i.id === modderItemId)
                ? allItems.slice(0, 100)
                : [
                    ...allItems.filter((i) => i.id === modderItemId),
                    ...allItems.slice(0, 99),
                  ]
            }
            selectedItemId={modderItemId}
            customMods={customMods}
            accentBtnClass={activePreset.btnClass}
            onSelectItem={setModderItemId}
            onToggleMod={handleToggleMod}
            onAddCustomMod={handleAddCustomMod}
          />
        )}

        {activeTab === 'console' && (
          <ConsoleControlView
            consoleState={consoleState}
            accentBtnClass={activePreset.btnClass}
            onUpdateConsole={(patch) => setConsoleState((prev) => ({ ...prev, ...patch }))}
            onCleanTmpCache={handleCleanTmpCache}
          />
        )}

        {activeTab === 'themes' && (
          <ThemesView
            theme={theme}
            onUpdateTheme={(patch) => setTheme((prev) => ({ ...prev, ...patch }))}
          />
        )}

        {activeTab === 'github' && (
          <GitHubPkgView
            items={allItems}
            customItems={customItems}
            ps3Ip={consoleState.ps3Ip}
            accentBtnClass={activePreset.btnClass}
            accentHex={activePreset.accentHex}
          />
        )}
      </main>

      {/* Interactive Instant-Play Stage & PS3 Mount Bridge */}
      {activePlaySession && (
        <PlayStageModal
          item={activePlaySession.item}
          format={activePlaySession.format}
          consoleState={consoleState}
          saveSlot={saveSlots[activePlaySession.item.id]}
          accentBtnClass={activePreset.btnClass}
          accentHex={activePreset.accentHex}
          onClose={() => setActivePlaySession(null)}
          onSaveProgress={handleSaveStageProgress}
          onQueueDownload={handleQueueDownload}
        />
      )}

      {/* Clean Minimal Footer */}
      <footer className="relative z-10 border-t border-slate-800/70 bg-[#090D16]/80 py-6">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 text-xs text-slate-400 sm:flex-row sm:px-6 lg:px-8">
          <span>CellXMB Studio — منصة مفتوحة لأدوات PS3 Homebrew ومستودعات المستخدم الخاصة</span>
          <span>متوافق مع CFW و PS3HEN · بناء تلقائي عبر GitHub Actions</span>
        </div>
      </footer>
    </div>
  );
}

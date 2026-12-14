export type ItemCategory =
  | 'homebrew-games'
  | 'apps'
  | 'retro'
  | 'classics'
  | 'themes';

export type RegionCode = 'ALL' | 'EUR' | 'USA' | 'JAP';

export type PackageFormat = 'PKG' | 'ISO' | 'JB' | 'ROM' | 'PS2BIN';

export type FirmwareSupport = 'CFW & HEN' | 'CFW Only' | 'HEN Ready';

export interface ModPatch {
  id: string;
  label: string;
  description: string;
  type: 'EBOOT' | 'SPRX' | 'SAVE' | 'CONFIG';
  enabled: boolean;
}

export type CatalogSortBy =
  | 'default'
  | 'title-asc'
  | 'title-desc'
  | 'size-asc'
  | 'size-desc'
  | 'streamable-first'
  | 'system-asc';

export interface CatalogItem {
  id: string;
  repoId?: string;
  title: string;
  titleAr: string;
  titleId: string;
  category: ItemCategory;
  systemLabel: string;
  region: RegionCode;
  formats: PackageFormat[];
  firmware: FirmwareSupport;
  sizeMb: number;
  version: string;
  streamable: boolean;
  coverImage?: string;
  coverAccent: string;
  summaryAr: string;
  sourceNote: string;
  downloadUrl?: string;
  arcadeGameId?: 'shooter' | 'breaker' | 'snake';
  defaultMods: ModPatch[];
}

export interface RepoSource {
  id: string;
  name: string;
  url: string;
  enabled: boolean;
  itemCount: number;
  kind: 'builtin' | 'custom';
}

export interface SaveProgressSlot {
  itemId: string;
  titleId: string;
  progressPercent: number;
  lastPlayedAt: string;
  playMinutes: number;
  checkpointLabel: string;
}

export interface DownloadJob {
  id: string;
  itemId: string;
  title: string;
  titleId: string;
  format: PackageFormat;
  sizeMb: number;
  progress: number;
  status: 'queued' | 'downloading' | 'paused' | 'verified';
  sha1: string;
  fileName?: string;
  blobUrl?: string;
  downloadUrl?: string;
}

export interface SfoConfig {
  title: string;
  titleId: string;
  appVer: string;
  ps3SystemVer: string;
  category: 'HG' | 'DG' | 'HM' | 'AP';
  resolutionFlags: number;
  soundFormat: number;
  remotePlay: boolean;
  bootable: boolean;
}

export type FanMode = 'auto-temp' | 'manual' | 'syscon';
export type LedColor = 'green' | 'amber' | 'red' | 'cycle';

export interface ConsoleState {
  ps3Ip: string;
  netsrvPort: number;
  firmwareMode: 'CFW Evilnat 4.91' | 'PS3HEN 4.91';
  cobraEnabled: boolean;
  syscallsDisabled: boolean;
  fanMode: FanMode;
  targetTempC: number;
  manualFanPercent: number;
  cpuTempC: number;
  rsxTempC: number;
  ledColor: LedColor;
  mountedItemId: string | null;
  mountedFormat: PackageFormat | null;
  tmpCacheMb: number;
  packagesFolderMb: number;
  freeStorageGb: number;
}

export type ThemePresetId = 'obsidian-sapphire' | 'crimson-xmb' | 'emerald-cell' | 'amber-legacy';

export interface ThemeConfig {
  presetId: ThemePresetId;
  useArtWallpaper: boolean;
  waveMotion: boolean;
  highContrastText: boolean;
}

export interface GitHubProjectConfig {
  repoName: string;
  appName: string;
  titleId: string;
  version: string;
  firmwareTarget: 'CFW & HEN Universal' | 'CFW 4.91+' | 'PS3HEN 3.3+';
  defaultRepoUrl: string;
  includeNetsrvClient: boolean;
  includeWebmanBridge: boolean;
  includeSfoPatcher: boolean;
  includeRetroLauncher: boolean;
  includeThemeEngine: boolean;
}

export interface GeneratedRepoFile {
  path: string;
  language: 'yaml' | 'makefile' | 'c' | 'h' | 'json' | 'markdown' | 'bash';
  content: string;
  descriptionAr: string;
}

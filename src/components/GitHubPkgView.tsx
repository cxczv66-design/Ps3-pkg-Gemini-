import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  GitBranch,
  Hammer,
  HardDriveDownload,
  Loader2,
  PackageCheck,
  RefreshCw,
  Upload,
  Wifi,
} from 'lucide-react';
import type { CatalogItem, GitHubProjectConfig } from '../types/ps3';
import { generateGitHubRepoFiles } from '../utils/libraryEngine';
import {
  buildAutoBuildPkgFromCatalog,
  buildCatalogRepoCachePayload,
  buildUsbStarterPack,
} from '../utils/packageBuilder';
import { inspectAutoPkgEntries, type AutoPkgEntrySummary } from '../utils/pkgPacker';
import { generatePs3ArtworkPng } from '../utils/pngBuilder';
import { buildParamSfoBytes } from '../utils/sfoBuilder';
import { buildZipArchive } from '../utils/zip';

interface GitHubPkgViewProps {
  items: CatalogItem[];
  customItems: CatalogItem[];
  ps3Ip: string;
  accentBtnClass: string;
  accentHex: string;
}

interface AutoBuildReport {
  filename: string;
  sizeBytes: number;
  sha1Hex: string;
  trailerSha1Hex: string;
  catalogCount: number;
  itemCount: number;
  hasEboot: boolean;
  revision: 'debug' | 'retail';
  builtAt: string;
  durationMs: number;
  downloadUrl: string;
  repoCacheUrl: string;
  entries: AutoPkgEntrySummary[];
  blobUrl?: string;
}

interface GitHubStatusReport {
  repo: string;
  actionsUrl: string;
  releasesUrl: string;
  latestRun: {
    id: number;
    name: string;
    status: string;
    conclusion: string | null;
    htmlUrl: string;
    updatedAt: string;
  } | null;
  pkgAsset: {
    name: string;
    size: number;
    downloadUrl: string;
    tagName: string;
    publishedAt: string;
  } | null;
}

const BUILD_PIPELINE_STEPS = [
  'توليد ملف PARAM.SFO وضبط الصلاحيات و Title ID',
  'توليد أيقونات XMB (ICON0.PNG و PIC1.PNG) وأغلفة الفئات',
  'تعبئة قاعدة البيانات repo_cache.json بالكتالوج الكامل',
  'بناء جدول الملفات وتشفير حاوية .PKG النهائية',
  'التحقق الآلي من الترويسة (7F PKG) وبصمة SHA-1',
];

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function formatBytesLabel(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function GitHubPkgView({
  items,
  customItems,
  ps3Ip,
  accentBtnClass,
  accentHex,
}: GitHubPkgViewProps) {
  const [config, setConfig] = useState<GitHubProjectConfig>({
    repoName: 'cellxmb-ps3-pkg',
    appName: 'CellXMB Studio',
    titleId: 'CELLXMB01',
    version: '01.00',
    firmwareTarget: 'CFW & HEN Universal',
    defaultRepoUrl: 'https://raw.githubusercontent.com/your-user/your-repo/main/repos.example.json',
    includeNetsrvClient: true,
    includeWebmanBridge: true,
    includeSfoPatcher: true,
    includeRetroLauncher: true,
    includeThemeEngine: true,
  });

  const files = useMemo(() => generateGitHubRepoFiles(config, accentHex), [config, accentHex]);
  const [activeFilePath, setActiveFilePath] = useState<string>('.github/workflows/build-pkg.yml');
  const [copied, setCopied] = useState(false);
  const [downloadedNotice, setDownloadedNotice] = useState<string | null>(null);
  const [iconPreviewUrl, setIconPreviewUrl] = useState<string>('');

  // Auto PKG Builder state
  const [pkgRevision, setPkgRevision] = useState<'debug' | 'retail'>('debug');
  const [ebootFile, setEbootFile] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [isBuildingPkg, setIsBuildingPkg] = useState(false);
  const [buildStepIdx, setBuildStepIdx] = useState<number>(-1);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [buildReport, setBuildReport] = useState<AutoBuildReport | null>(null);
  const [webmanPushMsg, setWebmanPushMsg] = useState<string | null>(null);

  // GitHub Actions Watcher state
  const [githubRepoInput, setGithubRepoInput] = useState('');
  const [checkingGithub, setCheckingGithub] = useState(false);
  const [githubError, setGithubError] = useState<string | null>(null);
  const [githubReport, setGithubReport] = useState<GitHubStatusReport | null>(null);

  const iconPngBytes = useMemo(() => generatePs3ArtworkPng(320, 176, accentHex), [accentHex]);

  useEffect(() => {
    const copy = new Uint8Array(iconPngBytes.length);
    copy.set(iconPngBytes);
    const blob = new Blob([copy.buffer], { type: 'image/png' });
    const url = URL.createObjectURL(blob);
    setIconPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [iconPngBytes]);

  useEffect(() => {
    return () => {
      if (buildReport?.blobUrl) {
        URL.revokeObjectURL(buildReport.blobUrl);
      }
    };
  }, [buildReport?.blobUrl]);

  const activeFile = files.find((f) => f.path === activeFilePath) ?? files[0];

  const handleCopyFile = () => {
    if (!activeFile) return;
    navigator.clipboard?.writeText(activeFile.content).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleAttachEboot = async (file: File | null | undefined) => {
    if (!file) return;
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (bytes.length > 8 * 1024 * 1024) {
      setBuildError('حجم ملف EBOOT.BIN يتجاوز الحد المسموح به (8 ميجابايت).');
      return;
    }
    setBuildError(null);
    setEbootFile({ name: file.name, bytes });
  };

  const handleRunAutoBuildPkg = async () => {
    if (isBuildingPkg) return;
    setIsBuildingPkg(true);
    setBuildError(null);
    setWebmanPushMsg(null);
    setBuildStepIdx(0);

    const advanceStep = async (idx: number, delayMs = 110) => {
      setBuildStepIdx(idx);
      await new Promise((r) => setTimeout(r, delayMs));
    };

    try {
      await advanceStep(1, 90);
      await advanceStep(2, 90);
      await advanceStep(3, 90);

      let resolvedReport: AutoBuildReport | null = null;
      const ebootBase64 = ebootFile ? bytesToBase64(ebootFile.bytes) : undefined;

      try {
        const resp = await fetch('/api/pkg/auto-build', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            config,
            accentHex,
            revision: pkgRevision,
            includeBuiltins: true,
            customItems: customItems.slice(0, 1500),
            ebootBase64,
          }),
        });
        const data = await resp.json();
        if (resp.ok && data?.ok) {
          resolvedReport = {
            filename: data.filename,
            sizeBytes: data.sizeBytes,
            sha1Hex: data.sha1Hex,
            trailerSha1Hex: data.trailerSha1Hex,
            catalogCount: data.catalogCount,
            itemCount: data.itemCount,
            hasEboot: Boolean(data.hasEboot),
            revision: data.revision,
            builtAt: data.builtAt,
            durationMs: data.durationMs,
            downloadUrl: data.downloadUrl,
            repoCacheUrl: data.repoCacheUrl,
            entries: Array.isArray(data.entries) ? data.entries : [],
          };
        }
      } catch {
        // Fallback to pure in-browser auto-builder if server unreachable
      }

      if (!resolvedReport) {
        const t0 = performance.now();
        const built = buildAutoBuildPkgFromCatalog(items, config, accentHex, {
          revision: pkgRevision,
          ebootBytes: ebootFile?.bytes,
          includeFullCatalog: true,
        });
        const verified = inspectAutoPkgEntries(built.bytes);
        if (!verified.valid || !verified.trailerSha1Valid) {
          throw new Error('فشل التحقق التلقائي من سلامة حزمة .PKG المولدة.');
        }
        const copy = new Uint8Array(built.bytes.length);
        copy.set(built.bytes);
        const blobUrl = URL.createObjectURL(
          new Blob([copy.buffer], { type: 'application/octet-stream' })
        );
        resolvedReport = {
          filename: built.filename,
          sizeBytes: built.totalSizeBytes,
          sha1Hex: built.sha1Hex,
          trailerSha1Hex: built.trailerSha1Hex,
          catalogCount: built.catalogCount,
          itemCount: built.itemCount,
          hasEboot: built.hasEboot,
          revision: built.revision,
          builtAt: new Date().toISOString(),
          durationMs: Math.max(1, Math.round(performance.now() - t0)),
          downloadUrl: blobUrl,
          repoCacheUrl: '/api/pkg/repo_cache.json',
          entries: built.entries,
          blobUrl,
        };
      }

      await advanceStep(4, 90);
      setBuildStepIdx(BUILD_PIPELINE_STEPS.length);
      setBuildReport((prev) => {
        if (prev?.blobUrl) URL.revokeObjectURL(prev.blobUrl);
        return resolvedReport;
      });
      setDownloadedNotice(
        `اكتمل البناء التلقائي لملف ${resolvedReport.filename} (${formatBytesLabel(resolvedReport.sizeBytes)}) وتضمين ${resolvedReport.catalogCount.toLocaleString('en-US')} عنصراً بنجاح.`
      );
    } catch (err) {
      setBuildError(
        err instanceof Error ? err.message : 'حدث خطأ أثناء البناء التلقائي لملف .PKG.'
      );
      setBuildStepIdx(-1);
    } finally {
      setIsBuildingPkg(false);
    }
  };

  const handleDownloadAutoBuiltPkg = () => {
    if (!buildReport) return;
    const a = document.createElement('a');
    a.href = buildReport.downloadUrl;
    a.download = buildReport.filename;
    a.click();
  };

  const handlePushBuiltPkgToWebman = async () => {
    if (!buildReport) return;
    setWebmanPushMsg(null);
    const originUrl =
      typeof window !== 'undefined' ? `${window.location.origin}${buildReport.downloadUrl}` : buildReport.downloadUrl;
    try {
      const resp = await fetch('/api/ps3/webman', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ip: ps3Ip,
          path: `/install.ps3/dev_hdd0/packages/${buildReport.filename}`,
        }),
      });
      const data = await resp.json();
      if (data.reachable) {
        setWebmanPushMsg(
          `تم إرسال أمر التثبيت لجهاز PS3 (${ps3Ip}) لملف ${buildReport.filename}.`
        );
      } else {
        setWebmanPushMsg(
          `الجهاز (${ps3Ip}) غير متصل محلياً حالياً. حمّل ${buildReport.filename} من (${originUrl}) أو انسخه إلى USB:/packages/ ثم ثبّته من Package Manager.`
        );
      }
    } catch {
      setWebmanPushMsg(
        `تعذر الاتصال بالخادم الوسيط لـ webMAN. يمكنك تحميل ${buildReport.filename} يدوياً ونقله إلى USB:/packages/.`
      );
    }
  };

  const handleDownloadZip = () => {
    const sfoBytes = buildParamSfoBytes({
      title: config.appName,
      titleId: config.titleId,
      appVer: config.version,
      ps3SystemVer: '04.9000',
      category: 'HG',
      resolutionFlags: 0x3f,
      soundFormat: 0x17,
      remotePlay: true,
      bootable: true,
    });
    const pic1PngBytes = generatePs3ArtworkPng(640, 360, accentHex);
    const repoCacheJson = JSON.stringify(buildCatalogRepoCachePayload(items, config));

    const archive = buildZipArchive([
      ...files.map((f) => ({ path: f.path, data: f.content })),
      { path: 'pkg/PARAM.SFO', data: sfoBytes },
      { path: 'pkg/ICON0.PNG', data: iconPngBytes },
      { path: 'pkg/PIC1.PNG', data: pic1PngBytes },
      { path: 'pkg/USRDIR/repo_cache.json', data: repoCacheJson },
      { path: 'pkg/USRDIR/covers/games.png', data: generatePs3ArtworkPng(160, 120, '#2563EB') },
      { path: 'pkg/USRDIR/covers/retro.png', data: generatePs3ArtworkPng(160, 120, '#10B981') },
      { path: 'pkg/USRDIR/covers/classics.png', data: generatePs3ArtworkPng(160, 120, '#F59E0B') },
      { path: 'pkg/USRDIR/covers/apps.png', data: generatePs3ArtworkPng(160, 120, '#8B5CF6') },
      { path: 'pkg/USRDIR/covers/themes.png', data: generatePs3ArtworkPng(160, 120, '#EC4899') },
    ]);

    const copy = new Uint8Array(archive.length);
    copy.set(archive);
    const blob = new Blob([copy.buffer], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${config.repoName.trim() || 'cellxmb-ps3-pkg'}.zip`;
    a.click();
    URL.revokeObjectURL(url);

    setDownloadedNotice(
      `تم تجهيز وتحميل ${config.repoName}.zip مع GitHub Actions Auto-Release وملف auto-build-pkg.sh وقاعدة البيانات (${items.length.toLocaleString('en-US')} عنصراً).`
    );
  };

  const handleDownloadUsbStarterPack = () => {
    const pack = buildUsbStarterPack(items, config, accentHex);
    const copy = new Uint8Array(pack.bytes.length);
    copy.set(pack.bytes);
    const blob = new Blob([copy.buffer], { type: pack.mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = pack.filename;
    a.click();
    URL.revokeObjectURL(url);

    setDownloadedNotice(
      `تم تحميل حزمة الفلاشة الشاملة ${pack.filename} متضمنة ملف .pkg جاهز و ${pack.itemCount.toLocaleString('en-US')} عنصراً مع الأغلفة و PARAM.SFO.`
    );
  };

  const handleCheckGithubStatus = async () => {
    const cleanRepo = githubRepoInput.trim();
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(cleanRepo)) {
      setGithubError('أدخل اسم مستودع GitHub بصيغة owner/repo (مثل user/cellxmb-ps3-pkg).');
      setGithubReport(null);
      return;
    }
    setCheckingGithub(true);
    setGithubError(null);
    try {
      const resp = await fetch(`/api/github/status?repo=${encodeURIComponent(cleanRepo)}`);
      const data = await resp.json();
      if (!resp.ok || !data?.ok) {
        setGithubError(data?.error || 'تعذر قراءة حالة البناء من GitHub.');
        setGithubReport(null);
      } else {
        setGithubReport({
          repo: data.repo,
          actionsUrl: data.actionsUrl,
          releasesUrl: data.releasesUrl,
          latestRun: data.latestRun,
          pkgAsset: data.pkgAsset,
        });
      }
    } catch {
      setGithubError('تعذر الاتصال بخدمة متابعة GitHub Actions.');
      setGithubReport(null);
    } finally {
      setCheckingGithub(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-800/80 pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">البناء التلقائي وإنتاج ملفات PS3 .PKG</h1>
          <p className="mt-1 text-sm text-slate-400">
            شغّل خط البناء التلقائي لإنتاج حزمة <span dir="ltr" className="font-mono-tabular text-slate-200">.pkg</span> فورية تتضمن{' '}
            <span dir="ltr" className="font-mono-tabular text-slate-200">{items.length.toLocaleString('en-US')}</span> عنصر، أو صدّر مستودع GitHub Actions لبناء{' '}
            <span dir="ltr" className="font-mono-tabular text-slate-200">EBOOT.BIN</span> تلقائياً عند كل رفع.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            data-testid="auto-build-pkg-btn"
            disabled={isBuildingPkg}
            onClick={handleRunAutoBuildPkg}
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 ${accentBtnClass}`}
          >
            {isBuildingPkg ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Hammer className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{isBuildingPkg ? 'جارٍ البناء التلقائي...' : 'تشغيل البناء التلقائي وإنتاج .PKG'}</span>
          </button>

          <button
            type="button"
            data-testid="download-usb-starter-btn"
            onClick={handleDownloadUsbStarterPack}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <HardDriveDownload className="h-4 w-4" aria-hidden="true" />
            <span>حزمة الفلاشة الشاملة (.ZIP)</span>
          </button>

          <button
            type="button"
            data-testid="download-github-pkg-btn"
            onClick={handleDownloadZip}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>كود GitHub Actions + Docker</span>
          </button>
        </div>
      </div>

      {downloadedNotice && (
        <div
          role="status"
          data-testid="github-pkg-download-notice"
          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200"
        >
          <span>{downloadedNotice}</span>
          <button
            type="button"
            onClick={() => setDownloadedNotice(null)}
            className="text-emerald-300 underline hover:text-white shrink-0"
          >
            إخفاء
          </button>
        </div>
      )}

      {/* Automated PKG Build Pipeline Section */}
      <section
        data-testid="auto-pkg-builder-panel"
        className="rounded-2xl border border-slate-800 bg-[#111827]/95 p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <PackageCheck className="h-5 w-5 text-blue-400" aria-hidden="true" />
              <span>محرك البناء التلقائي لحزم .PKG (Auto-Builder Pipeline)</span>
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              يجمّع ملفات <span dir="ltr" className="font-mono-tabular text-slate-300">PARAM.SFO</span> و{' '}
              <span dir="ltr" className="font-mono-tabular text-slate-300">ICON0.PNG</span> و{' '}
              <span dir="ltr" className="font-mono-tabular text-slate-300">USRDIR/repo_cache.json</span> والأغلفة في ملف{' '}
              <span dir="ltr" className="font-mono-tabular text-slate-300">.pkg</span> حقيقي الترويسة مع التحقق التلقائي بـ SHA-1.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="نوع تشفير حزمة PKG"
              data-testid="auto-build-revision-select"
              value={pkgRevision}
              onChange={(e) => setPkgRevision(e.target.value === 'retail' ? 'retail' : 'debug')}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
            >
              <option value="debug">Debug PKG (0x0000) — لتثبيت CFW / HEN</option>
              <option value="retail">Retail Container (0x8000)</option>
            </select>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 hover:border-slate-500">
              <Upload className="h-3.5 w-3.5 text-blue-400" aria-hidden="true" />
              <span>
                {ebootFile ? `مرفق: ${ebootFile.name}` : 'إرفاق EBOOT.BIN مجمّع (اختياري)'}
              </span>
              <input
                type="file"
                data-testid="attach-eboot-input"
                accept=".bin,.self,.BIN,.SELF"
                onChange={(e) => void handleAttachEboot(e.target.files?.[0])}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        {/* 5-Stage Progress Pipeline */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {BUILD_PIPELINE_STEPS.map((label, idx) => {
            const done = buildStepIdx > idx;
            const active = isBuildingPkg && buildStepIdx === idx;
            return (
              <div
                key={label}
                className={`rounded-xl border p-3 text-xs transition-colors ${
                  done
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-100'
                    : active
                    ? 'border-blue-500/60 bg-blue-500/15 text-blue-100'
                    : 'border-slate-800 bg-slate-950/70 text-slate-400'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span dir="ltr" className="font-mono-tabular text-[11px] font-bold">
                    0{idx + 1}
                  </span>
                  {done ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
                  ) : active ? (
                    <Loader2 className="h-4 w-4 animate-spin text-blue-400 shrink-0" aria-hidden="true" />
                  ) : null}
                </div>
                <p className="leading-relaxed">{label}</p>
              </div>
            );
          })}
        </div>

        {buildError && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            {buildError}
          </div>
        )}

        {/* Built PKG Output Result */}
        {buildReport && (
          <div
            data-testid="auto-build-pkg-result"
            className="rounded-xl border border-emerald-500/30 bg-slate-950/85 p-4 space-y-4"
          >
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span dir="ltr" className="text-sm font-bold text-white font-mono-tabular">
                    {buildReport.filename}
                  </span>
                  <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                    {buildReport.hasEboot ? 'GameExec (يتضمن EBOOT.BIN)' : 'حزمة كتالوج وبيانات جاهزة (.PKG)'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
                  <span>
                    الحجم:{' '}
                    <strong dir="ltr" className="text-slate-200 font-mono-tabular">
                      {formatBytesLabel(buildReport.sizeBytes)}
                    </strong>
                  </span>
                  <span>
                    العناصر المعبأة:{' '}
                    <strong dir="ltr" className="text-slate-200 font-mono-tabular">
                      {buildReport.catalogCount.toLocaleString('en-US')}
                    </strong>
                  </span>
                  <span>
                    الزمن:{' '}
                    <strong dir="ltr" className="text-slate-200 font-mono-tabular">
                      {buildReport.durationMs}ms
                    </strong>
                  </span>
                  <span>
                    SHA-1:{' '}
                    <strong dir="ltr" className="text-emerald-300 font-mono-tabular">
                      {buildReport.sha1Hex.slice(0, 18)}...
                    </strong>
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="download-autobuild-pkg-btn"
                  onClick={handleDownloadAutoBuiltPkg}
                  className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${accentBtnClass}`}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>تحميل ملف .PKG الآن</span>
                </button>
                <button
                  type="button"
                  data-testid="push-autobuild-webman-btn"
                  onClick={handlePushBuiltPkgToWebman}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                >
                  <Wifi className="h-4 w-4 text-blue-400" aria-hidden="true" />
                  <span>إرسال إلى PS3 عبر webMAN</span>
                </button>
              </div>
            </div>

            {webmanPushMsg && (
              <div className="rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 py-2 text-xs text-blue-200">
                {webmanPushMsg}
              </div>
            )}

            {/* Packed Entries Manifest */}
            <div className="overflow-x-auto rounded-lg border border-slate-800">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-900 text-[11px] text-slate-400">
                  <tr>
                    <th className="px-3 py-2 font-medium">المسار داخل حزمة .PKG</th>
                    <th className="px-3 py-2 font-medium">النوع</th>
                    <th className="px-3 py-2 font-medium">الحجم</th>
                    <th className="px-3 py-2 font-medium">Flags</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {buildReport.entries.map((entry) => (
                    <tr key={entry.path} className="bg-slate-950/60 text-slate-300">
                      <td dir="ltr" className="px-3 py-1.5 text-left font-mono-tabular text-slate-200">
                        {entry.path}
                      </td>
                      <td className="px-3 py-1.5">
                        {entry.isDir ? 'مجلد' : entry.isExec ? 'تنفيذي SELF/EBOOT' : 'ملف بيانات'}
                      </td>
                      <td dir="ltr" className="px-3 py-1.5 text-left font-mono-tabular">
                        {entry.isDir ? '—' : formatBytesLabel(entry.sizeBytes)}
                      </td>
                      <td dir="ltr" className="px-3 py-1.5 text-left font-mono-tabular text-slate-400">
                        {entry.flagsHex}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* GitHub Cloud Auto-Build Watcher */}
      <section className="rounded-xl border border-slate-800 bg-[#111827]/90 p-5 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-sm font-bold text-white">متابعة البناء التلقائي السحابي على GitHub Actions</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              عند رفع كود المشروع إلى GitHub، يقوم <span dir="ltr" className="font-mono-tabular text-slate-200">bucanero/ps3toolchain</span> بتجميع{' '}
              <span dir="ltr" className="font-mono-tabular text-slate-200">EBOOT.BIN</span> وإصدار ملف <span dir="ltr" className="font-mono-tabular text-slate-200">.pkg</span> تلقائياً في Releases.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              dir="ltr"
              data-testid="github-repo-lookup-input"
              value={githubRepoInput}
              onChange={(e) => setGithubRepoInput(e.target.value)}
              placeholder="owner/cellxmb-ps3-pkg"
              className="w-56 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white font-mono-tabular focus:border-blue-500 focus:outline-none"
            />
            <button
              type="button"
              data-testid="github-repo-lookup-btn"
              disabled={checkingGithub}
              onClick={handleCheckGithubStatus}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingGithub ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>فحص آخر بناء .PKG</span>
            </button>
          </div>
        </div>

        {githubError && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            {githubError}
          </div>
        )}

        {githubReport && (
          <div className="flex flex-col gap-3 rounded-lg border border-slate-800 bg-slate-950/70 p-4 sm:flex-row sm:items-center sm:justify-between text-xs">
            <div className="space-y-1">
              <div className="font-semibold text-white">
                المستودع: <span dir="ltr" className="font-mono-tabular text-blue-300">{githubReport.repo}</span>
              </div>
              <div className="text-slate-400">
                حالة Actions:{' '}
                <span dir="ltr" className="font-mono-tabular text-slate-200">
                  {githubReport.latestRun
                    ? `${githubReport.latestRun.status} (${githubReport.latestRun.conclusion || 'running'})`
                    : 'لا توجد تشغيلات مسجلة بعد'}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {githubReport.pkgAsset && (
                <a
                  href={githubReport.pkgAsset.downloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold ${accentBtnClass}`}
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span dir="ltr" className="font-mono-tabular">
                    {githubReport.pkgAsset.name}
                  </span>
                </a>
              )}
              <a
                href={githubReport.actionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                <span>فتح Actions</span>
              </a>
            </div>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Project Configuration */}
        <section className="space-y-5 rounded-xl border border-slate-800 bg-[#111827] p-6 lg:col-span-5">
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-blue-400" aria-hidden="true" />
            <h2 className="text-base font-semibold text-white">إعدادات حزمة .PKG والمستودع</h2>
          </div>

          {iconPreviewUrl && (
            <div className="flex items-center justify-between gap-4 rounded-lg border border-slate-800 bg-slate-950 p-3">
              <img
                src={iconPreviewUrl}
                alt="معاينة أيقونة XMB المولدة ICON0.PNG"
                className="h-14 w-24 rounded border border-slate-700 object-cover shrink-0"
              />
              <div className="min-w-0 flex-1 text-xs">
                <div className="font-semibold text-white">أيقونة XMB الرسمية (ICON0.PNG)</div>
                <div dir="ltr" className="mt-0.5 text-right text-[11px] text-slate-400 font-mono-tabular">
                  320×176 PNG · {iconPngBytes.length} bytes
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="gh-repo-name" className="mb-1 block text-xs text-slate-300">
                اسم المستودع (Repo)
              </label>
              <input
                id="gh-repo-name"
                dir="ltr"
                type="text"
                value={config.repoName}
                onChange={(e) => setConfig((prev) => ({ ...prev, repoName: e.target.value }))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white font-mono-tabular focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="gh-title-id" className="mb-1 block text-xs text-slate-300">
                معرف التطبيق (Title ID)
              </label>
              <input
                id="gh-title-id"
                dir="ltr"
                type="text"
                maxLength={9}
                value={config.titleId}
                onChange={(e) => setConfig((prev) => ({ ...prev, titleId: e.target.value.toUpperCase() }))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white font-mono-tabular focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="gh-app-name" className="mb-1 block text-xs text-slate-300">
                اسم التطبيق على XMB
              </label>
              <input
                id="gh-app-name"
                type="text"
                value={config.appName}
                onChange={(e) => setConfig((prev) => ({ ...prev, appName: e.target.value }))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="gh-app-ver" className="mb-1 block text-xs text-slate-300">
                الإصدار (Version)
              </label>
              <input
                id="gh-app-ver"
                dir="ltr"
                type="text"
                maxLength={5}
                value={config.version}
                onChange={(e) => setConfig((prev) => ({ ...prev, version: e.target.value }))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white font-mono-tabular focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="gh-fw-target" className="mb-1 block text-xs text-slate-300">
              التوافق المستهدف
            </label>
            <select
              id="gh-fw-target"
              value={config.firmwareTarget}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  firmwareTarget: e.target.value as GitHubProjectConfig['firmwareTarget'],
                }))
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
            >
              <option value="CFW & HEN Universal">CFW &amp; HEN Universal (شامل لكل الأنظمة)</option>
              <option value="CFW 4.91+">CFW 4.91+ (Cobra)</option>
              <option value="PS3HEN 3.3+">PS3HEN 3.3+ (SuperSlim)</option>
            </select>
          </div>

          <div>
            <label htmlFor="gh-feed-url" className="mb-1 block text-xs text-slate-300">
              رابط تغذية المستودع الافتراضي (Repo JSON URL)
            </label>
            <input
              id="gh-feed-url"
              dir="ltr"
              type="url"
              value={config.defaultRepoUrl}
              onChange={(e) => setConfig((prev) => ({ ...prev, defaultRepoUrl: e.target.value }))}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 font-mono-tabular focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="space-y-2.5 border-t border-slate-800/80 pt-4 text-xs text-slate-200">
            <span className="block font-semibold text-slate-300">الوحدات البرمجية المدمجة في الـ PKG:</span>
            {[
              { key: 'includeNetsrvClient', label: 'تضمين عميل ps3netsrv (تشغيل بدون تثبيت)' },
              { key: 'includeWebmanBridge', label: 'تضمين جسر webMAN MOD (حرارة، مروحة، LED)' },
              { key: 'includeSfoPatcher', label: 'تضمين وحدة تعديل PARAM.SFO' },
              { key: 'includeRetroLauncher', label: 'تضمين جسر تشغيل الأنظمة الكلاسيكية' },
              { key: 'includeThemeEngine', label: 'تضمين محرك الألوان والثيمات' },
            ].map((mod) => {
              const k = mod.key as keyof GitHubProjectConfig;
              return (
                <label key={mod.key} className="flex cursor-pointer items-center justify-between gap-3">
                  <span>{mod.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(config[k])}
                    onChange={(e) => setConfig((prev) => ({ ...prev, [k]: e.target.checked }))}
                    className="h-4 w-4 accent-blue-600"
                  />
                </label>
              );
            })}
          </div>
        </section>

        {/* Live File Inspector */}
        <section className="flex flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#111827] lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/60 p-3">
            <div dir="ltr" className="flex flex-wrap items-center gap-1">
              {files.map((file) => {
                const active = file.path === activeFile?.path;
                return (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => setActiveFilePath(file.path)}
                    className={`rounded-md px-2.5 py-1.5 text-[11px] font-mono-tabular whitespace-nowrap ${
                      active
                        ? accentBtnClass
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {file.path}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleCopyFile}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  <span>تم النسخ</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>نسخ الملف</span>
                </>
              )}
            </button>
          </div>

          {activeFile && (
            <>
              <div className="flex items-center gap-2 border-b border-slate-800/80 px-4 py-2.5 text-xs text-slate-400">
                <FileCode2 className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <span>{activeFile.descriptionAr}</span>
              </div>
              <pre
                dir="ltr"
                data-testid="github-file-preview"
                className="flex-1 overflow-auto bg-[#0B101B] p-4 text-left text-xs leading-relaxed text-slate-200 font-mono-tabular max-h-[540px]"
              >
                {activeFile.content}
              </pre>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

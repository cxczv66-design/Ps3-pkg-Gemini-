import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, GitBranch, HardDriveDownload } from 'lucide-react';
import type { CatalogItem, GitHubProjectConfig } from '../types/ps3';
import { generateGitHubRepoFiles } from '../utils/libraryEngine';
import { buildUsbStarterPack } from '../utils/packageBuilder';
import { generatePs3ArtworkPng } from '../utils/pngBuilder';
import { buildParamSfoBytes } from '../utils/sfoBuilder';
import { buildZipArchive } from '../utils/zip';

interface GitHubPkgViewProps {
  items: CatalogItem[];
  accentBtnClass: string;
  accentHex: string;
}

export function GitHubPkgView({ items, accentBtnClass, accentHex }: GitHubPkgViewProps) {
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
  const [activeFilePath, setActiveFilePath] = useState<string>('source/main.c');
  const [copied, setCopied] = useState(false);
  const [downloadedNotice, setDownloadedNotice] = useState<string | null>(null);
  const [iconPreviewUrl, setIconPreviewUrl] = useState<string>('');

  const iconPngBytes = useMemo(() => generatePs3ArtworkPng(320, 176, accentHex), [accentHex]);

  useEffect(() => {
    const copy = new Uint8Array(iconPngBytes.length);
    copy.set(iconPngBytes);
    const blob = new Blob([copy.buffer], { type: 'image/png' });
    const url = URL.createObjectURL(blob);
    setIconPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [iconPngBytes]);

  const activeFile = files.find((f) => f.path === activeFilePath) ?? files[0];

  const handleCopyFile = () => {
    if (!activeFile) return;
    navigator.clipboard?.writeText(activeFile.content).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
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

    const archive = buildZipArchive([
      ...files.map((f) => ({ path: f.path, data: f.content })),
      { path: 'pkg/PARAM.SFO', data: sfoBytes },
      { path: 'pkg/ICON0.PNG', data: iconPngBytes },
      { path: 'pkg/PIC1.PNG', data: pic1PngBytes },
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
      `تم تجهيز وتحميل ${config.repoName}.zip متضمناً محرك RSX 720p، عميل sys_net، ملف PARAM.SFO، وأيقونات ICON0.PNG و PIC1.PNG.`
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
      `تم تحميل حزمة الفلاشة الشاملة ${pack.filename} متضمنة ${pack.itemCount.toLocaleString('en-US')} عنصراً في repo_cache.json مع الأغلفة و PARAM.SFO و PKG (SHA-1: ${pack.sha1Hex.slice(0, 14)}...).`
    );
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-slate-800/80 pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">تجهيز فلاشة PS3 ومصنع حزم .PKG عبر GitHub</h1>
          <p className="mt-1 text-sm text-slate-400">
            حمّل حزمة الفلاشة الشاملة (<span dir="ltr" className="font-mono-tabular text-slate-200">{items.length.toLocaleString('en-US')}</span> عنصر بالصور والأغلفة) أو صدّر كود PSL1GHT الجاهز لبناء ملف <span dir="ltr" className="font-mono-tabular text-slate-200">.pkg</span> التنفيذي على GitHub Actions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            data-testid="download-usb-starter-btn"
            onClick={handleDownloadUsbStarterPack}
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${accentBtnClass}`}
          >
            <HardDriveDownload className="h-4 w-4" aria-hidden="true" />
            <span>تحميل حزمة الفلاشة الشاملة (USB + الألعاب والصور)</span>
          </button>

          <button
            type="button"
            data-testid="download-github-pkg-btn"
            onClick={handleDownloadZip}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>تحميل كود GitHub لبناء EBOOT/PKG</span>
          </button>
        </div>
      </div>

      {/* 4-Step USB-to-PS3 Clear Flow */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-[#111827]/90 p-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            step: '1',
            title: 'بناء ملف الـ PKG التنفيذي',
            desc: 'ارفع مشروع GitHub لتوليد ملف .pkg يحتوي EBOOT.BIN مجمّع بـ ps3toolchain.',
          },
          {
            step: '2',
            title: 'نسخ الحزمة إلى فلاشة FAT32',
            desc: 'ضع ملف .pkg في USB:/packages/ وملفات repo_cache.json والصور في USRDIR.',
          },
          {
            step: '3',
            title: 'التثبيت داخل PS3',
            desc: 'من قائمة XMB افتح Package Manager -> Install Package Files ثم شغّل التطبيق.',
          },
          {
            step: '4',
            title: 'التحكم بيد DualShock 3',
            desc: 'تصفح كل الألعاب والأقسام والأنظمة بعصا الأنالوج بسلاسة واضغط X للتشغيل.',
          },
        ].map((item) => (
          <div key={item.step} className="rounded-lg border border-slate-800/90 bg-slate-950/70 p-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-blue-600/20 text-[11px] font-bold text-blue-300 font-mono-tabular">
                {item.step}
              </span>
              <span>{item.title}</span>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">{item.desc}</p>
          </div>
        ))}
      </div>

      {downloadedNotice && (
        <div
          role="status"
          data-testid="github-pkg-download-notice"
          className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200"
        >
          <span>{downloadedNotice}</span>
          <button
            type="button"
            onClick={() => setDownloadedNotice(null)}
            className="text-emerald-300 underline hover:text-white"
          >
            إخفاء
          </button>
        </div>
      )}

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

import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileCheck2, FileCode2, Plus, Sliders, Upload } from 'lucide-react';
import type { CatalogItem, ModPatch, SfoConfig } from '../types/ps3';
import {
  buildArtemisNclScript,
  buildParamSfoBytes,
  formatHexPreview,
  parseParamSfoBytes,
} from '../utils/sfoBuilder';
import { buildSamplePkgBytes, parsePkgBytes, type ParsedPkgInfo } from '../utils/pkgParser';

interface ModderStudioViewProps {
  items: CatalogItem[];
  selectedItemId: string;
  customMods: Record<string, ModPatch[]>;
  accentBtnClass: string;
  onSelectItem: (itemId: string) => void;
  onToggleMod: (itemId: string, modId: string) => void;
  onAddCustomMod: (itemId: string, mod: ModPatch) => void;
}

const RES_FLAGS = [
  { bit: 0x01, label: '480p' },
  { bit: 0x02, label: '576p' },
  { bit: 0x04, label: '720p HD' },
  { bit: 0x08, label: '1080i' },
  { bit: 0x10, label: '1080p Full HD' },
];

export function ModderStudioView({
  items,
  selectedItemId,
  customMods,
  accentBtnClass,
  onSelectItem,
  onToggleMod,
  onAddCustomMod,
}: ModderStudioViewProps) {
  const activeItem = items.find((i) => i.id === selectedItemId) ?? items[0];

  const [sfo, setSfo] = useState<SfoConfig>(() => ({
    title: activeItem?.title || 'CellXMB Studio',
    titleId: activeItem?.titleId || 'CELLXMB01',
    appVer: activeItem?.version || '01.00',
    ps3SystemVer: '04.9000',
    category: activeItem?.category === 'themes' ? 'HM' : 'HG',
    resolutionFlags: 0x3f,
    soundFormat: 0x17,
    remotePlay: true,
    bootable: true,
  }));

  const [newPatchName, setNewPatchName] = useState('');
  const [newPatchType, setNewPatchType] = useState<ModPatch['type']>('EBOOT');
  const [patchError, setPatchError] = useState<string | null>(null);
  const [pkgFileName, setPkgFileName] = useState<string | null>(null);
  const [pkgInfo, setPkgInfo] = useState<ParsedPkgInfo | null>(null);
  const [isDraggingPkg, setIsDraggingPkg] = useState(false);
  const [sfoImportStatus, setSfoImportStatus] = useState<{ ok: boolean; message: string } | null>(null);

  const inspectPkgBuffer = (fileName: string, buffer: ArrayBuffer) => {
    const bytes = new Uint8Array(buffer);
    setPkgFileName(fileName);
    setPkgInfo(parsePkgBytes(bytes));
  };

  const handlePkgFileSelected = async (file: File | null | undefined) => {
    if (!file) return;
    const buffer = await file.arrayBuffer();
    inspectPkgBuffer(file.name, buffer);
  };

  const handleInspectSamplePkg = () => {
    const cleanId = (sfo.titleId || 'CELLXMB01').replace(/[^A-Z0-9]/gi, '').padEnd(9, '0').slice(0, 9);
    const contentId = `UP0001-${cleanId}_00-CELLXMBTESTPKG00`;
    const sample = buildSamplePkgBytes(contentId, 6);
    setPkgFileName(`${cleanId}_sample_retail.pkg`);
    setPkgInfo(parsePkgBytes(sample));
  };

  const handleItemChange = (itemId: string) => {
    onSelectItem(itemId);
    const next = items.find((i) => i.id === itemId);
    if (next) {
      setSfo((prev) => ({
        ...prev,
        title: next.title,
        titleId: next.titleId,
        appVer: next.version,
        category: next.category === 'themes' ? 'HM' : 'HG',
      }));
    }
  };

  const sfoBytes = useMemo(() => buildParamSfoBytes(sfo), [sfo]);
  const hexDump = useMemo(() => formatHexPreview(sfoBytes, 144), [sfoBytes]);

  const activeMods = customMods[activeItem?.id ?? ''] ?? activeItem?.defaultMods ?? [];

  const handleDownloadSfo = () => {
    const copy = new Uint8Array(sfoBytes.length);
    copy.set(sfoBytes);
    const blob = new Blob([copy.buffer], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'PARAM.SFO';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSfoFileUpload = async (file: File | null | undefined) => {
    if (!file) return;
    const buffer = await file.arrayBuffer();
    const parsed = parseParamSfoBytes(new Uint8Array(buffer));
    if (!parsed.ok) {
      setSfoImportStatus({ ok: false, message: parsed.error });
      return;
    }
    setSfo(parsed.config);
    setSfoImportStatus({
      ok: true,
      message: `تم استيراد ${file.name} بنجاح (${parsed.entryCount} حقل ثنائي).`,
    });
  };

  const handleDownloadArtemisNcl = () => {
    const script = buildArtemisNclScript(activeItem?.title || sfo.title, sfo.titleId, activeMods);
    const blob = new Blob([script], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(sfo.titleId || 'CELLXMB01').replace(/[^A-Z0-9_-]/gi, '')}.ncl`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleResolutionBit = (bit: number) => {
    setSfo((prev) => ({
      ...prev,
      resolutionFlags: (prev.resolutionFlags ^ bit) || 0x04,
    }));
  };

  const handleAddPatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPatchName.trim()) {
      setPatchError('أدخل اسم التعديل أولاً.');
      return;
    }
    setPatchError(null);
    onAddCustomMod(activeItem.id, {
      id: `mod-${Date.now()}`,
      label: newPatchName.trim(),
      description: `تعديل مخصص بصيغة ${newPatchType} مرتبط بمعرف ${activeItem.titleId}.`,
      type: newPatchType,
      enabled: true,
    });
    setNewPatchName('');
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-slate-800/80 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">استوديو تعديل الألعاب و PARAM.SFO</h1>
          <p className="mt-1 text-sm text-slate-400">
            توليد ملف PARAM.SFO ثنائي حقيقي لـ PS3 وإدارة تعديلات EBOOT و SPRX وحزم الذاكرة لكل عنوان.
          </p>
        </div>

        <div className="sm:w-72">
          <label htmlFor="modder-target-select" className="mb-1 block text-xs text-slate-400">
            العنصر المستهدف للتعديل
          </label>
          <select
            id="modder-target-select"
            value={activeItem?.id ?? ''}
            onChange={(e) => handleItemChange(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-[#111827] px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
          >
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title} ({item.titleId})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Binary PARAM.SFO Editor */}
        <section className="space-y-5 rounded-xl border border-slate-800 bg-[#111827] p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-white">محرر بيانات PARAM.SFO الثنائي</h2>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>استيراد PARAM.SFO موجود</span>
                <input
                  type="file"
                  accept=".sfo,.SFO"
                  data-testid="sfo-file-input"
                  onChange={(e) => void handleSfoFileUpload(e.target.files?.[0])}
                  className="sr-only"
                />
              </label>
              <button
                type="button"
                onClick={handleDownloadSfo}
                data-testid="download-sfo-btn"
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${accentBtnClass}`}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>تحميل PARAM.SFO ({sfoBytes.length} بايت)</span>
              </button>
            </div>
          </div>

          {sfoImportStatus && (
            <div
              role="status"
              data-testid="sfo-import-status"
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                sfoImportStatus.ok
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                  : 'border-red-500/40 bg-red-500/10 text-red-200'
              }`}
            >
              {sfoImportStatus.ok ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
              )}
              <span>{sfoImportStatus.message}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="sfo-title" className="mb-1 block text-xs text-slate-300">
                اسم العنوان (TITLE)
              </label>
              <input
                id="sfo-title"
                type="text"
                value={sfo.title}
                onChange={(e) => setSfo((prev) => ({ ...prev, title: e.target.value }))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="sfo-title-id" className="mb-1 block text-xs text-slate-300">
                معرف اللعبة (TITLE_ID)
              </label>
              <input
                id="sfo-title-id"
                dir="ltr"
                type="text"
                maxLength={9}
                value={sfo.titleId}
                onChange={(e) => setSfo((prev) => ({ ...prev, titleId: e.target.value.toUpperCase() }))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white font-mono-tabular focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="sfo-sysver" className="mb-1 block text-xs text-slate-300">
                إصدار النظام المطلوب (PS3_SYSTEM_VER)
              </label>
              <select
                id="sfo-sysver"
                dir="ltr"
                value={sfo.ps3SystemVer}
                onChange={(e) => setSfo((prev) => ({ ...prev, ps3SystemVer: e.target.value }))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white font-mono-tabular focus:border-blue-500 focus:outline-none"
              >
                <option value="03.5500">03.5500 (CFW 3.55)</option>
                <option value="04.8000">04.8000 (HEN/CFW 4.80+)</option>
                <option value="04.9000">04.9000 (CFW/HEN 4.90-4.91)</option>
              </select>
            </div>

            <div>
              <label htmlFor="sfo-appver" className="mb-1 block text-xs text-slate-300">
                نسخة التطبيق (APP_VER)
              </label>
              <input
                id="sfo-appver"
                dir="ltr"
                type="text"
                maxLength={5}
                value={sfo.appVer}
                onChange={(e) => setSfo((prev) => ({ ...prev, appVer: e.target.value }))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white font-mono-tabular focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-800/80 pt-4">
            <span className="block text-xs text-slate-300">دقات العرض المدعومة (RESOLUTION)</span>
            <div className="flex flex-wrap gap-2">
              {RES_FLAGS.map((res) => {
                const enabled = (sfo.resolutionFlags & res.bit) !== 0;
                return (
                  <button
                    key={res.bit}
                    type="button"
                    onClick={() => toggleResolutionBit(res.bit)}
                    className={`rounded-md border px-3 py-1.5 text-xs font-mono-tabular transition-colors ${
                      enabled
                        ? 'border-blue-500/60 bg-blue-600/20 text-blue-200'
                        : 'border-slate-700 bg-slate-950 text-slate-400'
                    }`}
                  >
                    {res.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 border-t border-slate-800/80 pt-4 text-xs text-slate-200">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={sfo.remotePlay}
                onChange={(e) => setSfo((prev) => ({ ...prev, remotePlay: e.target.checked }))}
                className="h-4 w-4 accent-blue-600"
              />
              <span>تفعيل Remote Play (لعب عن بُعد على Vita/PSP)</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={sfo.bootable}
                onChange={(e) => setSfo((prev) => ({ ...prev, bootable: e.target.checked }))}
                className="h-4 w-4 accent-blue-600"
              />
              <span>قابل للإقلاع المباشر (BOOTABLE)</span>
            </label>
          </div>

          <div className="space-y-2 border-t border-slate-800/80 pt-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>معاينة البايتات الحية (\x00PSF Binary Dump)</span>
              <span className="font-mono-tabular">{sfoBytes.length} bytes</span>
            </div>
            <pre
              dir="ltr"
              data-testid="sfo-hex-preview"
              className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950 p-3 text-left text-[11px] leading-relaxed text-slate-300 font-mono-tabular"
            >
              {hexDump}
            </pre>
          </div>
        </section>

        {/* Mod & SPRX Patch Manager */}
        <section className="flex flex-col justify-between space-y-5 rounded-xl border border-slate-800 bg-[#111827] p-6 lg:col-span-5">
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-blue-400" aria-hidden="true" />
              <h2 className="text-base font-semibold text-white">تعديلات وإضافات العنوان</h2>
            </div>

            {activeMods.length === 0 ? (
              <p className="rounded-lg border border-slate-800 bg-slate-950/60 p-4 text-xs text-slate-400">
                لا توجد تعديلات مسبقة لهذا العنصر. أضف تعديلاً جديداً بالأسفل (SPRX أو EBOOT أو CONFIG).
              </p>
            ) : (
              <ul className="divide-y divide-slate-800/80">
                {activeMods.map((mod) => (
                  <li key={mod.id} className="flex items-start justify-between gap-3 py-3.5">
                    <div>
                      <div className="text-sm font-medium text-white">{mod.label}</div>
                      <div className="mt-0.5 text-xs text-slate-400">
                        {mod.type} · {mod.description}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onToggleMod(activeItem.id, mod.id)}
                      className={`rounded-md border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        mod.enabled
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                          : 'border-slate-700 bg-slate-950 text-slate-400'
                      }`}
                    >
                      {mod.enabled ? 'مفعّل' : 'معطّل'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <form onSubmit={handleAddPatch} className="space-y-3 border-t border-slate-800/80 pt-5">
            <h3 className="text-xs font-semibold text-slate-300">إضافة تعديل أو ملف CONFIG مخصص</h3>
            <div className="flex gap-2">
              <label htmlFor="new-patch-name" className="sr-only">
                اسم التعديل
              </label>
              <input
                id="new-patch-name"
                type="text"
                value={newPatchName}
                onChange={(e) => setNewPatchName(e.target.value)}
                placeholder="مثال: فتح 60 إطار / تعديل الذاكرة"
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
              />
              <label htmlFor="new-patch-type" className="sr-only">
                نوع التعديل
              </label>
              <select
                id="new-patch-type"
                value={newPatchType}
                onChange={(e) => setNewPatchType(e.target.value as ModPatch['type'])}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-200 font-mono-tabular focus:border-blue-500 focus:outline-none"
              >
                <option value="EBOOT">EBOOT</option>
                <option value="SPRX">SPRX</option>
                <option value="CONFIG">CONFIG</option>
                <option value="SAVE">SAVE</option>
              </select>
            </div>
            {patchError && <p className="text-xs text-red-400">{patchError}</p>}
            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>إضافة التعديل إلى القائمة</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadArtemisNcl}
              data-testid="export-artemis-ncl-btn"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800"
            >
              <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>تصدير سكربت Artemis (.ncl)</span>
            </button>
          </form>
        </section>
      </div>

      {/* Real Binary .PKG Header Inspector & SHA-1 Verifier */}
      <section className="space-y-5 rounded-xl border border-slate-800 bg-[#111827] p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <FileCheck2 className="h-4 w-4 text-blue-400" aria-hidden="true" />
              <h2 className="text-base font-semibold text-white">فاحص حزم .PKG الثنائي والتحقق من SHA-1</h2>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              اسحب أي ملف <span dir="ltr" className="font-mono-tabular">.pkg</span> لقراءة ترويسة السحر <span dir="ltr" className="font-mono-tabular">\x7fPKG</span> ومعرف المحتوى <span dir="ltr" className="font-mono-tabular">Content ID</span> وحساب بصمة <span dir="ltr" className="font-mono-tabular">SHA-1</span> محلياً داخل المتصفح.
            </p>
          </div>

          <button
            type="button"
            onClick={handleInspectSamplePkg}
            data-testid="inspect-sample-pkg-btn"
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${accentBtnClass}`}
          >
            <FileCheck2 className="h-4 w-4" aria-hidden="true" />
            <span>فحص حزمة PKG تجريبية</span>
          </button>
        </div>

        <label
          htmlFor="pkg-file-upload"
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingPkg(true);
          }}
          onDragLeave={() => setIsDraggingPkg(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingPkg(false);
            const dropped = e.dataTransfer.files?.[0];
            void handlePkgFileSelected(dropped);
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-7 text-center transition-colors ${
            isDraggingPkg
              ? 'border-blue-500 bg-blue-500/10'
              : 'border-slate-700 bg-slate-950/70 hover:border-slate-500'
          }`}
        >
          <Upload className="h-6 w-6 text-slate-400" aria-hidden="true" />
          <span className="mt-2 text-sm font-medium text-white">
            اسحب وأفلت ملف <span dir="ltr" className="font-mono-tabular">.PKG</span> هنا أو انقر للاختيار من جهازك
          </span>
          <span className="mt-1 text-xs text-slate-400">
            يتم الفحص محلياً دون رفع الملفات خارج جهازك (يدعم Retail 0x8000 و Debug 0x0000).
          </span>
          <input
            id="pkg-file-upload"
            type="file"
            accept=".pkg,.PKG"
            onChange={(e) => void handlePkgFileSelected(e.target.files?.[0])}
            className="sr-only"
          />
        </label>

        {pkgInfo && !pkgInfo.valid && (
          <div
            role="alert"
            data-testid="pkg-parse-error"
            className="flex items-start gap-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
            <div>
              <div className="font-semibold">
                تعذر قراءة الملف: <span dir="ltr" className="font-mono-tabular">{pkgFileName}</span>
              </div>
              <div className="mt-1 text-red-300">{pkgInfo.error}</div>
            </div>
          </div>
        )}

        {pkgInfo && pkgInfo.valid && (
          <div data-testid="pkg-parse-result" className="space-y-4 border-t border-slate-800/80 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-400">
                الملف المفحوص:{' '}
                <span dir="ltr" className="font-semibold text-white font-mono-tabular">
                  {pkgFileName}
                </span>
              </span>
              <span className="font-semibold text-emerald-400">ترويسة PS3 PKG صالحة ومطابقة للمواصفة</span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-slate-800 bg-slate-950 px-3.5 py-3">
                <div className="text-[11px] text-slate-400">معرف المحتوى (Content ID)</div>
                <div dir="ltr" className="mt-1 truncate text-xs font-semibold text-white font-mono-tabular">
                  {pkgInfo.contentId}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950 px-3.5 py-3">
                <div className="text-[11px] text-slate-400">نوع التوقيع والمنصة</div>
                <div dir="ltr" className="mt-1 text-xs font-semibold text-white font-mono-tabular">
                  {pkgInfo.revisionLabel} · {pkgInfo.pkgTypeLabel}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950 px-3.5 py-3">
                <div className="text-[11px] text-slate-400">ترويسة السحر وعدد الملفات</div>
                <div dir="ltr" className="mt-1 text-xs font-semibold text-white font-mono-tabular">
                  {pkgInfo.magic} · {pkgInfo.itemCount} items
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950 px-3.5 py-3">
                <div className="text-[11px] text-slate-400">الحجم وإزاحة البيانات</div>
                <div dir="ltr" className="mt-1 text-xs font-semibold text-white font-mono-tabular">
                  {pkgInfo.totalSizeBytes} B (off 0x{pkgInfo.dataOffsetBytes.toString(16)})
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950 px-4 py-3">
              <div className="text-[11px] text-slate-400">بصمة التحقق (SHA-1 RFC 3174)</div>
              <div dir="ltr" className="mt-1 break-all text-xs text-emerald-300 font-mono-tabular">
                {pkgInfo.sha1Hex}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

import { useState } from 'react';
import {
  Check,
  Copy,
  Cpu,
  Fan,
  Gamepad2,
  HardDrive,
  MessageSquare,
  Power,
  RotateCcw,
  Send,
  Shield,
  Trash2,
} from 'lucide-react';
import type { ConsoleState, FanMode, LedColor } from '../types/ps3';
import { buildWebmanCommandUrl, formatStorageMb } from '../utils/libraryEngine';

interface ConsoleControlViewProps {
  consoleState: ConsoleState;
  accentBtnClass: string;
  onUpdateConsole: (patch: Partial<ConsoleState>) => void;
  onCleanTmpCache: () => void;
}

interface BridgeDispatchResult {
  reachable: boolean;
  url: string;
  status?: number;
  message: string;
  preview?: string;
}

function extractCommandPath(fullUrl: string): string {
  try {
    const parsed = new URL(fullUrl);
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return '/cpursx.ps3';
  }
}

export function ConsoleControlView({
  consoleState,
  accentBtnClass,
  onUpdateConsole,
  onCleanTmpCache,
}: ConsoleControlViewProps) {
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [confirmPowerAction, setConfirmPowerAction] = useState<'reboot' | 'shutdown' | null>(null);
  const [lastDispatched, setLastDispatched] = useState<string | null>(null);
  const [dispatchingCmd, setDispatchingCmd] = useState<string | null>(null);
  const [bridgeResult, setBridgeResult] = useState<BridgeDispatchResult | null>(null);
  const [popupMessage, setPopupMessage] = useState('CellXMB Studio Connected');

  const fanCommandUrl = buildWebmanCommandUrl(consoleState, 'fan');
  const ledCommandUrl = buildWebmanCommandUrl(consoleState, 'led');
  const syscallsCommandUrl = buildWebmanCommandUrl(consoleState, 'syscalls');
  const telemetryCommandUrl = buildWebmanCommandUrl(consoleState, 'telemetry');

  const XMB_PAD_BUTTONS: { id: string; label: string }[] = [
    { id: 'up', label: '▲ فوق' },
    { id: 'down', label: '▼ تحت' },
    { id: 'left', label: '◀ يسار' },
    { id: 'right', label: '▶ يمين' },
    { id: 'cross', label: '✕ تأكيد (X)' },
    { id: 'circle', label: '○ رجوع (O)' },
    { id: 'triangle', label: '△ خيارات' },
    { id: 'psbtn', label: 'PS Home' },
  ];

  const handleCopy = (label: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopiedCmd(label);
    setTimeout(() => setCopiedCmd(null), 1800);
  };

  const dispatchWebmanCommand = async (cmdKey: string, fullUrl: string) => {
    const cmdPath = extractCommandPath(fullUrl);
    setDispatchingCmd(cmdKey);
    try {
      const res = await fetch('/api/ps3/webman', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ip: consoleState.ps3Ip.trim(),
          path: cmdPath,
        }),
      });
      const data = await res.json();
      if (data.reachable) {
        setBridgeResult({
          reachable: true,
          url: data.url || fullUrl,
          status: data.status,
          message: `استجاب جهاز PS3 للأمر بنجاح (HTTP ${data.status}).`,
          preview: data.preview || undefined,
        });
      } else {
        setBridgeResult({
          reachable: false,
          url: data.url || fullUrl,
          message: data.error || 'تعذر الاتصال بجهاز PS3 على العنوان المحدد.',
          preview: data.detail || undefined,
        });
      }
    } catch {
      setBridgeResult({
        reachable: false,
        url: fullUrl,
        message: 'تعذر التواصل مع الخادم المحلي (/api/ps3/webman). تأكد من تشغيل الخادم عبر server.ts.',
      });
    } finally {
      setDispatchingCmd(null);
    }
  };

  const handleSetFanMode = (fanMode: FanMode) => {
    const tempOffset = fanMode === 'manual' ? Math.max(46, 72 - Math.round(consoleState.manualFanPercent * 0.35)) : fanMode === 'auto-temp' ? consoleState.targetTempC - 4 : 69;
    onUpdateConsole({
      fanMode,
      cpuTempC: tempOffset,
      rsxTempC: tempOffset + 3,
    });
    setLastDispatched(`تم تحديث وضع المروحة (${fanMode}) وإعداد أمر webMAN MOD.`);
  };

  const handlePowerConfirm = () => {
    if (!confirmPowerAction) return;
    const url = buildWebmanCommandUrl(consoleState, confirmPowerAction);
    setLastDispatched(
      confirmPowerAction === 'reboot'
        ? `تم إرسال أمر إعادة التشغيل الآمن إلى الجسر المحلي: ${url}`
        : `تم إرسال أمر إيقاف التشغيل الكامل إلى الجسر المحلي: ${url}`
    );
    void dispatchWebmanCommand(confirmPowerAction, url);
    setConfirmPowerAction(null);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 border-b border-slate-800/80 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">التحكم الكامل بجهاز PlayStation 3</h1>
          <p className="mt-1 text-sm text-slate-400">
            ربط مباشر مع webMAN MOD و ps3netsrv للتحكم بالحرارة والمروحة والإضاءة (LED) والـ Syscalls وتنظيف القرص.
          </p>
        </div>

        <div className="text-xs text-slate-400 font-mono-tabular">
          {consoleState.firmwareMode} · {consoleState.cobraEnabled ? 'Cobra Active' : 'Standard LV2'}
        </div>
      </div>

      {lastDispatched && (
        <div
          role="status"
          className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200"
        >
          <span>{lastDispatched}</span>
          <button
            type="button"
            onClick={() => setLastDispatched(null)}
            className="text-emerald-300 underline hover:text-white"
          >
            إخفاء
          </button>
        </div>
      )}

      {/* Telemetry Summary Row */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>حرارة المعالج CELL CPU</span>
            <Cpu className="h-4 w-4 text-slate-400" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white font-mono-tabular">
            {consoleState.cpuTempC}°C
          </div>
          <div className="mt-1 text-xs text-emerald-400">ضمن النطاق الآمن</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>حرارة معالج الرسوميات RSX</span>
            <Cpu className="h-4 w-4 text-slate-400" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white font-mono-tabular">
            {consoleState.rsxTempC}°C
          </div>
          <div className="mt-1 text-xs text-slate-400">الحد المستهدف {consoleState.targetTempC}°C</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>المساحة الحرة (dev_hdd0)</span>
            <HardDrive className="h-4 w-4 text-slate-400" aria-hidden="true" />
          </div>
          <div dir="ltr" className="mt-2 text-right text-2xl font-bold text-white font-mono-tabular">
            {consoleState.freeStorageGb.toFixed(1)} GB
          </div>
          <div className="mt-1 text-xs text-slate-400">
            ملفات مؤقتة: <span dir="ltr" className="font-mono-tabular">{formatStorageMb(consoleState.tmpCacheMb)}</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>حالة الحماية (Syscalls)</span>
            <Shield className="h-4 w-4 text-slate-400" aria-hidden="true" />
          </div>
          <div className="mt-2 text-lg font-bold text-white">
            {consoleState.syscallsDisabled ? 'معطّلة (وضع آمن)' : 'مفعّلة (Homebrew)'}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            مؤشر LED:{' '}
            {consoleState.ledColor === 'green'
              ? 'أخضر'
              : consoleState.ledColor === 'amber'
              ? 'كهرماني'
              : consoleState.ledColor === 'red'
              ? 'أحمر'
              : 'تبديل'}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Connection & Firmware */}
        <section className="space-y-5 rounded-xl border border-slate-800 bg-[#111827] p-6 lg:col-span-6">
          <h2 className="text-base font-semibold text-white">إعدادات الاتصال والنظام (CFW / HEN)</h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="ps3-ip-input" className="mb-1 block text-xs text-slate-300">
                عنوان IP لجهاز PS3
              </label>
              <input
                id="ps3-ip-input"
                dir="ltr"
                type="text"
                value={consoleState.ps3Ip}
                onChange={(e) => onUpdateConsole({ ps3Ip: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white font-mono-tabular focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="netsrv-port-input" className="mb-1 block text-xs text-slate-300">
                منفذ خادم ps3netsrv
              </label>
              <input
                id="netsrv-port-input"
                dir="ltr"
                type="number"
                value={consoleState.netsrvPort}
                onChange={(e) => onUpdateConsole({ netsrvPort: Number(e.target.value) || 38008 })}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white font-mono-tabular focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="fw-mode-select" className="mb-1 block text-xs text-slate-300">
              بيئة النظام النشطة
            </label>
            <select
              id="fw-mode-select"
              value={consoleState.firmwareMode}
              onChange={(e) =>
                onUpdateConsole({
                  firmwareMode: e.target.value as ConsoleState['firmwareMode'],
                })
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
            >
              <option value="CFW Evilnat 4.91">CFW Evilnat 4.91 (Cobra 8.5)</option>
              <option value="PS3HEN 4.91">PS3HEN 4.91 (SuperSlim / 3000 Series)</option>
            </select>
          </div>

          <div className="space-y-3 border-t border-slate-800/80 pt-4 text-xs text-slate-200">
            <label className="flex cursor-pointer items-center justify-between">
              <span>تفعيل Cobra / Mamba Payload (لدعم ISO و ps3netsrv)</span>
              <input
                type="checkbox"
                checked={consoleState.cobraEnabled}
                onChange={(e) => onUpdateConsole({ cobraEnabled: e.target.checked })}
                className="h-4 w-4 accent-blue-600"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between">
              <span>تعطيل CFW Syscalls (مسح سجل الإطلاق)</span>
              <input
                type="checkbox"
                checked={consoleState.syscallsDisabled}
                onChange={(e) => {
                  onUpdateConsole({ syscallsDisabled: e.target.checked });
                  setLastDispatched(`تم تحديث أمر Syscalls: ${buildWebmanCommandUrl({ ...consoleState, syscallsDisabled: e.target.checked }, 'syscalls')}`);
                }}
                className="h-4 w-4 accent-blue-600"
              />
            </label>
          </div>

          <div className="space-y-2 border-t border-slate-800/80 pt-4">
            <span className="block text-xs text-slate-300">تحكم بإضاءة مؤشر الجهاز (PS3 Power LED)</span>
            <div className="grid grid-cols-4 gap-2">
              {(['green', 'amber', 'red', 'cycle'] as LedColor[]).map((color) => {
                const label =
                  color === 'green' ? 'أخضر' : color === 'amber' ? 'كهرماني' : color === 'red' ? 'أحمر' : 'تبديل';
                return (
                  <button
                    key={color}
                    type="button"
                    onClick={() => onUpdateConsole({ ledColor: color })}
                    className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                      consoleState.ledColor === color
                        ? accentBtnClass + ' border-transparent'
                        : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Fan, Storage & Power */}
        <section className="space-y-5 rounded-xl border border-slate-800 bg-[#111827] p-6 lg:col-span-6">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">المروحة والتبريد وإدارة الطاقة</h2>
            <Fan className="h-4 w-4 text-slate-400" aria-hidden="true" />
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'auto-temp', label: 'تلقائي بالحرارة' },
                { id: 'manual', label: 'تحكم يدوي %' },
                { id: 'syscon', label: 'وضع SYSCON' },
              ] as { id: FanMode; label: string }[]
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => handleSetFanMode(m.id)}
                className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  consoleState.fanMode === m.id
                    ? accentBtnClass + ' border-transparent'
                    : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {consoleState.fanMode === 'auto-temp' && (
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <label htmlFor="target-temp-range" className="text-slate-300">
                  الحرارة القصوى المستهدفة
                </label>
                <span className="font-mono-tabular text-white">{consoleState.targetTempC}°C</span>
              </div>
              <input
                id="target-temp-range"
                type="range"
                min={55}
                max={75}
                value={consoleState.targetTempC}
                onChange={(e) =>
                  onUpdateConsole({
                    targetTempC: Number(e.target.value),
                    cpuTempC: Number(e.target.value) - 4,
                    rsxTempC: Number(e.target.value) - 1,
                  })
                }
                className="w-full accent-blue-600"
              />
            </div>
          )}

          {consoleState.fanMode === 'manual' && (
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <label htmlFor="manual-fan-range" className="text-slate-300">
                  سرعة المروحة اليدوية
                </label>
                <span className="font-mono-tabular text-white">{consoleState.manualFanPercent}%</span>
              </div>
              <input
                id="manual-fan-range"
                type="range"
                min={25}
                max={85}
                value={consoleState.manualFanPercent}
                onChange={(e) => {
                  const pct = Number(e.target.value);
                  const est = Math.max(46, 72 - Math.round(pct * 0.35));
                  onUpdateConsole({
                    manualFanPercent: pct,
                    cpuTempC: est,
                    rsxTempC: est + 3,
                  });
                }}
                className="w-full accent-blue-600"
              />
            </div>
          )}

          {/* Storage Cleanup */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-4">
            <div>
              <div className="text-xs font-medium text-white">تنظيف الملفات المؤقتة (/dev_hdd0/tmp)</div>
              <div className="text-[11px] text-slate-400 font-mono-tabular">
                بقايا التثبيت القابلة للحذف: {formatStorageMb(consoleState.tmpCacheMb)}
              </div>
            </div>
            <button
              type="button"
              onClick={onCleanTmpCache}
              disabled={consoleState.tmpCacheMb === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{consoleState.tmpCacheMb === 0 ? 'القرص نظيف' : 'تنظيف الذاكرة المؤقتة'}</span>
            </button>
          </div>

          {/* Power Actions */}
          <div className="flex flex-wrap gap-3 border-t border-slate-800/80 pt-4">
            <button
              type="button"
              onClick={() => setConfirmPowerAction('reboot')}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>إعادة تشغيل PS3</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmPowerAction('shutdown')}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2.5 text-xs font-medium text-red-300 hover:bg-red-500/20 whitespace-nowrap"
            >
              <Power className="h-3.5 w-3.5" aria-hidden="true" />
              <span>إيقاف تشغيل الجهاز</span>
            </button>
          </div>
        </section>
      </div>

      {/* Live webMAN MOD HTTP Endpoints */}
      <section className="space-y-4 rounded-xl border border-slate-800 bg-[#111827] p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white">أوامر webMAN MOD الجاهزة للتنفيذ عبر الشبكة المحلية</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              يتم إرسال الأوامر عبر الخادم المحلي{' '}
              <span dir="ltr" className="font-mono-tabular text-slate-300">
                /api/ps3/webman
              </span>{' '}
              لتفادي قيود المتصفح (<span dir="ltr" className="font-mono-tabular">CORS</span>) عند التشغيل على شبكتك المنزلية.
            </p>
          </div>
          <button
            type="button"
            data-testid="bridge-ping-btn"
            disabled={dispatchingCmd !== null}
            onClick={() => void dispatchWebmanCommand('ping', telemetryCommandUrl)}
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 ${accentBtnClass}`}
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {dispatchingCmd === 'ping' ? 'جاري فحص الاتصال...' : 'فحص الاتصال الفوري بالخادم المحلي'}
            </span>
          </button>
        </div>

        {bridgeResult && (
          <div
            role="status"
            data-testid="bridge-dispatch-result"
            className={`rounded-xl border px-4 py-3 text-xs ${
              bridgeResult.reachable
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">{bridgeResult.message}</span>
              <span dir="ltr" className="font-mono-tabular text-[11px] opacity-85">
                {bridgeResult.url}
              </span>
            </div>
            {bridgeResult.preview && (
              <pre
                dir="ltr"
                className="mt-2 overflow-x-auto rounded border border-slate-800/80 bg-slate-950/70 p-2 text-[11px] text-slate-300 font-mono-tabular"
              >
                {bridgeResult.preview}
              </pre>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {[
            { id: 'fan', label: 'أمر ضبط المروحة والحرارة', url: fanCommandUrl },
            { id: 'led', label: 'أمر لون LED', url: ledCommandUrl },
            { id: 'sys', label: 'أمر Syscalls', url: syscallsCommandUrl },
            { id: 'tel', label: 'أمر قراءة الحرارة الفورية', url: telemetryCommandUrl },
          ].map((cmd) => (
            <div
              key={cmd.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2.5"
            >
              <div className="min-w-0">
                <div className="text-[11px] text-slate-400">{cmd.label}</div>
                <div dir="ltr" className="truncate text-xs text-slate-200 font-mono-tabular">
                  {cmd.url}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={dispatchingCmd !== null}
                  onClick={() => void dispatchWebmanCommand(cmd.id, cmd.url)}
                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
                >
                  <Send className="h-3 w-3" aria-hidden="true" />
                  <span>{dispatchingCmd === cmd.id ? 'جاري...' : 'تنفيذ فعلي'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy(cmd.id, cmd.url)}
                  aria-label={`نسخ ${cmd.label}`}
                  className="rounded border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800 shrink-0"
                >
                  {copiedCmd === cmd.id ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* XMB Virtual Remote Pad & TV Popup Notification */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-xl border border-slate-800 bg-[#111827] p-6 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">يد التحكم الافتراضية لقائمة XMB عن بُعد</h2>
              <p className="mt-0.5 text-xs text-slate-400">
                أرسل أوامر الأزرار مباشرة عبر{' '}
                <span dir="ltr" className="font-mono-tabular text-slate-300">
                  /pad.ps3
                </span>{' '}
                للتنقل في شاشة PS3 من المتصفح أو الهاتف.
              </p>
            </div>
            <Gamepad2 className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {XMB_PAD_BUTTONS.map((btn) => (
              <button
                key={btn.id}
                type="button"
                data-testid={`xmb-pad-${btn.id}`}
                disabled={dispatchingCmd !== null}
                onClick={() =>
                  void dispatchWebmanCommand(
                    `pad-${btn.id}`,
                    buildWebmanCommandUrl(consoleState, 'pad', btn.id)
                  )
                }
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
              >
                {dispatchingCmd === `pad-${btn.id}` ? 'جاري...' : btn.label}
              </button>
            ))}
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!popupMessage.trim()) return;
            void dispatchWebmanCommand(
              'popup',
              buildWebmanCommandUrl(consoleState, 'popup', popupMessage.trim())
            );
          }}
          className="flex flex-col justify-between space-y-4 rounded-xl border border-slate-800 bg-[#111827] p-6 lg:col-span-5"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">إرسال إشعار منبثق إلى شاشة التلفاز</h2>
              <MessageSquare className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            </div>
            <p className="mt-1 text-xs text-slate-400">
              يعرض رسالة <span dir="ltr" className="font-mono-tabular">VSH Toast</span> مباشرة على شاشة اللعب أو XMB عبر{' '}
              <span dir="ltr" className="font-mono-tabular text-slate-300">
                /popup.ps3
              </span>
              .
            </p>
          </div>

          <div className="space-y-3">
            <label htmlFor="tv-popup-input" className="sr-only">
              نص الإشعار على التلفاز
            </label>
            <input
              id="tv-popup-input"
              dir="ltr"
              type="text"
              maxLength={80}
              value={popupMessage}
              onChange={(e) => setPopupMessage(e.target.value)}
              placeholder="CellXMB Studio Connected"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white font-mono-tabular focus:border-blue-500 focus:outline-none"
            />
            <button
              type="submit"
              data-testid="send-tv-popup-btn"
              disabled={dispatchingCmd !== null || !popupMessage.trim()}
              className={`inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors disabled:opacity-60 ${accentBtnClass}`}
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{dispatchingCmd === 'popup' ? 'جاري الإرسال...' : 'إرسال إشعار على شاشة TV'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Confirmation Dialog */}
      {confirmPowerAction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="power-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-700 bg-[#111827] p-6">
            <h3 id="power-dialog-title" className="text-base font-bold text-white">
              {confirmPowerAction === 'reboot' ? 'تأكيد إعادة تشغيل جهاز PS3' : 'تأكيد إيقاف تشغيل جهاز PS3'}
            </h3>
            <p className="text-xs leading-relaxed text-slate-300">
              {confirmPowerAction === 'reboot'
                ? 'سيتم إرسال طلب إعادة تشغيل إلى webMAN MOD. تأكد من حفظ أي لعبة قيد التشغيل أولاً.'
                : 'سيتم إغلاق الجهاز بالكامل عبر الشبكة المحلية. هل تريد المتابعة؟'}
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmPowerAction(null)}
                className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handlePowerConfirm}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500"
              >
                تأكيد التنفيذ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

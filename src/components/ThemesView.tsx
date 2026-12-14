import { Check, Palette, Sparkles } from 'lucide-react';
import { THEME_PRESETS, WALLPAPER_ART_PATH } from '../data/catalog';
import type { ThemeConfig, ThemePresetId } from '../types/ps3';

interface ThemesViewProps {
  theme: ThemeConfig;
  onUpdateTheme: (patch: Partial<ThemeConfig>) => void;
}

export function ThemesView({ theme, onUpdateTheme }: ThemesViewProps) {
  const presetEntries = Object.entries(THEME_PRESETS) as [ThemePresetId, (typeof THEME_PRESETS)[ThemePresetId]][];

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-800/80 pb-6">
        <h1 className="text-2xl font-bold text-white">الخلفيات وأنماط XMB والألوان المتناسقة</h1>
        <p className="mt-1 text-sm text-slate-400">
          خصّص مظهر الواجهة والخلفيات المتحركة لتناسب ذوقك وتنعكس مباشرة على ثيم حزمة PKG المولّدة.
        </p>
      </div>

      <section className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {presetEntries.map(([id, preset]) => {
          const active = theme.presetId === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onUpdateTheme({ presetId: id })}
              className={`flex flex-col justify-between rounded-xl border p-5 text-right transition-colors ${
                active
                  ? 'border-white/50 bg-[#161F30]'
                  : 'border-slate-800 bg-[#111827] hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className="h-8 w-8 rounded-lg border border-white/15"
                  style={{ backgroundColor: preset.accentHex }}
                />
                {active && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400">
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>مفعّل</span>
                  </span>
                )}
              </div>
              <div className="mt-5">
                <div className="text-sm font-semibold text-white">{preset.nameAr}</div>
                <div className="mt-0.5 text-xs text-slate-400 font-mono-tabular">
                  {preset.nameEn} · {preset.accentHex}
                </div>
              </div>
            </button>
          );
        })}
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#111827] lg:col-span-7">
          <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#090D16]">
            {theme.useArtWallpaper ? (
              <img
                src={WALLPAPER_ART_PATH}
                alt="معاينة خلفية الموجة الداكنة لـ PS3 XMB"
                referrerPolicy="no-referrer"
                className={`h-full w-full object-cover ${theme.waveMotion ? 'xmb-wave-motion' : ''}`}
              />
            ) : (
              <div
                className={`h-full w-full bg-gradient-to-br ${THEME_PRESETS[theme.presetId].waveTint} ${
                  theme.waveMotion ? 'xmb-wave-motion' : ''
                }`}
              />
            )}
            <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-[#090D16]/90 via-transparent to-transparent p-6">
              <div className="text-xs text-slate-300 font-mono-tabular">XMB 1080p Live Canvas</div>
              <div className="mt-1 text-lg font-bold text-white">
                {THEME_PRESETS[theme.presetId].nameAr}
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-4 rounded-xl border border-slate-800 bg-[#111827] p-6 lg:col-span-5">
          <div className="flex items-center gap-2">
            <Palette className="h-4 w-4 text-slate-300" aria-hidden="true" />
            <h2 className="text-base font-semibold text-white">خيارات العرض والأنميشن</h2>
          </div>

          <div className="space-y-4 border-t border-slate-800/80 pt-4 text-xs text-slate-200">
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <div>
                <div className="font-medium text-white">تفعيل الخلفية الفنية الموجية (XMB Wave)</div>
                <div className="mt-0.5 text-slate-400">عرض خلفية الموجة الزجاجية الداكنة خلف القوائم.</div>
              </div>
              <input
                type="checkbox"
                checked={theme.useArtWallpaper}
                onChange={(e) => onUpdateTheme({ useArtWallpaper: e.target.checked })}
                className="h-4 w-4 accent-blue-600"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3">
              <div>
                <div className="font-medium text-white">حركة الأنميشن الهادئة</div>
                <div className="mt-0.5 text-slate-400">انسيابية الموجة والانتقالات مع احترام تفضيل تقليل الحركة.</div>
              </div>
              <input
                type="checkbox"
                checked={theme.waveMotion}
                onChange={(e) => onUpdateTheme({ waveMotion: e.target.checked })}
                className="h-4 w-4 accent-blue-600"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3">
              <div>
                <div className="font-medium text-white">رفع تباين النصوص لشاشات التلفاز</div>
                <div className="mt-0.5 text-slate-400">تغميق طبقة التعتيم لسهولة القراءة من مسافة بعيدة.</div>
              </div>
              <input
                type="checkbox"
                checked={theme.highContrastText}
                onChange={(e) => onUpdateTheme({ highContrastText: e.target.checked })}
                className="h-4 w-4 accent-blue-600"
              />
            </label>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-950 p-4 text-xs text-slate-400">
            <div className="flex items-center gap-2 font-medium text-slate-200">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>جاهز للتصدير إلى XMB</span>
            </div>
            <p className="mt-1 leading-relaxed">
              تُطبّق ألوان اللوحة المختارة فوراً على كامل التطبيق كما تُضمّن في إعدادات الثيم داخل مشروع GitHub PKG.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

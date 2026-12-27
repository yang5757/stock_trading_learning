import { useEffect, useRef, useState } from 'react';
import { Check, Minus, Palette, Plus, RotateCcw, Type } from 'lucide-react';
import {
  ACCENT_PRESETS,
  clampFontSize,
  DEFAULT_APPEARANCE,
  FONT_PRESETS,
  getActiveAccentHex,
  SURFACE_THEMES,
  type AppearanceSettings,
} from '../theme/appearance';

interface AppearanceControlProps {
  settings: AppearanceSettings;
  onChange: (next: AppearanceSettings) => void;
}

export function AppearanceControl({
  settings,
  onChange,
}: AppearanceControlProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const activeHex = getActiveAccentHex(settings);

  const setFontSize = (px: number) => {
    onChange({ ...settings, fontSizePx: clampFontSize(px) });
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`text-xs px-2.5 py-1.5 rounded-lg border flex items-center gap-1.5 transition ${
          open
            ? 'bg-sky-600/15 border-sky-500 text-sky-300'
            : 'bg-slate-900 border-slate-800 hover:border-slate-700 text-slate-300'
        }`}
        title="调整字体大小与主题配色"
        aria-expanded={open}
      >
        <span
          className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/30"
          style={{ backgroundColor: activeHex }}
        />
        <Palette className="w-3.5 h-3.5 text-slate-400" />
        <span>外观 · {settings.fontSizePx}px</span>
      </button>

      {open && (
        <div className="absolute right-0 mt-2 z-50 w-[300px] sm:w-[320px] rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl p-4 space-y-4">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
            <div className="text-xs font-bold text-slate-100 flex items-center gap-1.5">
              <Palette className="w-4 h-4 text-sky-400" />
              字体与主题外观
            </div>
            <button
              type="button"
              onClick={() => onChange(DEFAULT_APPEARANCE)}
              className="text-[0.7rem] text-slate-400 hover:text-sky-400 flex items-center gap-1 transition"
            >
              <RotateCcw className="w-3 h-3" /> 恢复默认
            </button>
          </div>

          {/* 1. Overall Font Size */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-medium flex items-center gap-1.5">
                <Type className="w-3.5 h-3.5 text-slate-400" /> 整体字体大小
              </span>
              <span className="font-mono text-sky-400 font-semibold">
                {settings.fontSizePx}px ({Math.round((settings.fontSizePx / 16) * 100)}%)
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFontSize(settings.fontSizePx - 1)}
                disabled={settings.fontSizePx <= 13}
                className="p-1.5 rounded-lg bg-slate-950 border border-slate-800 hover:border-slate-700 disabled:opacity-40 text-slate-200"
                aria-label="缩小字体"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <input
                type="range"
                min={13}
                max={20}
                step={1}
                value={settings.fontSizePx}
                onChange={(e) => setFontSize(Number(e.target.value))}
                className="flex-1 accent-sky-500"
                aria-label="字体大小滑块"
              />
              <button
                type="button"
                onClick={() => setFontSize(settings.fontSizePx + 1)}
                disabled={settings.fontSizePx >= 20}
                className="p-1.5 rounded-lg bg-slate-950 border border-slate-800 hover:border-slate-700 disabled:opacity-40 text-slate-200"
                aria-label="放大字体"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {FONT_PRESETS.map((p) => (
                <button
                  key={p.px}
                  type="button"
                  onClick={() => setFontSize(p.px)}
                  className={`py-1 rounded-lg text-[0.7rem] font-medium border transition ${
                    settings.fontSizePx === p.px
                      ? 'bg-sky-600 border-sky-500 text-white'
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* 2. Surface Theme */}
          <div className="space-y-2">
            <div className="text-xs text-slate-300 font-medium">界面主题底色</div>
            <div className="grid grid-cols-2 gap-2">
              {SURFACE_THEMES.map((t) => {
                const active = settings.surface === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onChange({ ...settings, surface: t.id })}
                    className={`text-left p-2 rounded-xl border transition flex items-center gap-2 ${
                      active
                        ? 'border-sky-500 bg-sky-950/50'
                        : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex -space-x-1 shrink-0">
                      {t.swatches.map((hex, i) => (
                        <span
                          key={i}
                          className="w-3.5 h-3.5 rounded-full border border-slate-500/50"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-100 truncate">
                        {t.label}
                      </div>
                      <div className="text-[0.65rem] text-slate-400 truncate">
                        {t.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Accent Color */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-medium">主题强调色</span>
              <span className="font-mono text-[0.7rem] text-slate-400">
                {activeHex.toUpperCase()}
              </span>
            </div>
            <div className="flex items-center justify-between gap-1.5">
              {ACCENT_PRESETS.map((preset) => {
                const active = settings.accent === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onChange({ ...settings, accent: preset.id })}
                    title={preset.label}
                    className={`w-8 h-8 rounded-full flex items-center justify-center border-2 transition ${
                      active
                        ? 'border-slate-100 scale-110 shadow'
                        : 'border-transparent hover:scale-105'
                    }`}
                    style={{ backgroundColor: preset.hex }}
                  >
                    {active && <Check className="w-4 h-4 text-white drop-shadow" />}
                  </button>
                );
              })}

              {/* Custom color picker */}
              <label
                title="自定义任意主题色"
                className={`relative w-8 h-8 rounded-full cursor-pointer border-2 flex items-center justify-center overflow-hidden transition ${
                  settings.accent === 'custom'
                    ? 'border-slate-100 scale-110 shadow'
                    : 'border-slate-600 hover:scale-105'
                }`}
                style={{
                  background:
                    'conic-gradient(#ef4444, #f59e0b, #10b981, #0ea5e9, #8b5cf6, #ef4444)',
                }}
              >
                <input
                  type="color"
                  value={settings.customAccentHex}
                  onChange={(e) =>
                    onChange({
                      ...settings,
                      accent: 'custom',
                      customAccentHex: e.target.value,
                    })
                  }
                  className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                  aria-label="自定义主题强调色"
                />
                {settings.accent === 'custom' && (
                  <Check className="w-4 h-4 text-white drop-shadow" />
                )}
              </label>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

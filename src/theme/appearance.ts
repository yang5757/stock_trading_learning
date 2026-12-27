export type SurfaceThemeId = 'midnight' | 'obsidian' | 'forest' | 'light';
export type AccentPresetId = 'sky' | 'emerald' | 'amber' | 'violet' | 'rose' | 'custom';

export interface AppearanceSettings {
  fontSizePx: number; // root html font-size in px, 13..20 (default 16)
  surface: SurfaceThemeId;
  accent: AccentPresetId;
  customAccentHex: string; // e.g. #0284c7
}

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  fontSizePx: 16,
  surface: 'midnight',
  accent: 'sky',
  customAccentHex: '#0284c7',
};

export const FONT_PRESETS = [
  { label: '紧凑', px: 14 },
  { label: '标准', px: 16 },
  { label: '舒适', px: 18 },
  { label: '大字', px: 20 },
] as const;

export const SURFACE_THEMES: {
  id: SurfaceThemeId;
  label: string;
  desc: string;
  swatches: [string, string, string];
  isLight: boolean;
}[] = [
  {
    id: 'midnight',
    label: '深空暗夜',
    desc: '经典金融暗蓝',
    swatches: ['#020617', '#0f172a', '#e2e8f0'],
    isLight: false,
  },
  {
    id: 'obsidian',
    label: '暖灰炭黑',
    desc: '低干扰中性暗色',
    swatches: ['#09090b', '#18181b', '#e4e4e7'],
    isLight: false,
  },
  {
    id: 'forest',
    label: '翡翠终端',
    desc: '护眼深墨绿',
    swatches: ['#03110d', '#09201a', '#d1fae5'],
    isLight: false,
  },
  {
    id: 'light',
    label: '护眼浅色',
    desc: '日间清爽纸白',
    swatches: ['#f1f5f9', '#ffffff', '#0f172a'],
    isLight: true,
  },
];

export const ACCENT_PRESETS: {
  id: Exclude<AccentPresetId, 'custom'>;
  label: string;
  hex: string;
}[] = [
  { id: 'sky', label: '晴空蓝', hex: '#0284c7' },
  { id: 'emerald', label: '翡翠绿', hex: '#059669' },
  { id: 'amber', label: '琥珀金', hex: '#d97706' },
  { id: 'violet', label: '星云紫', hex: '#7c3aed' },
  { id: 'rose', label: '玫瑰红', hex: '#e11d48' },
];

export interface ChartPalette {
  background: string;
  text: string;
  grid: string;
  border: string;
  crosshair: string;
  crosshairLabelBg: string;
  accentLine: string;
  isLight: boolean;
}

const STORAGE_KEY = 'stockdojo_appearance_v1';

export function clampFontSize(px: number): number {
  if (!Number.isFinite(px)) return DEFAULT_APPEARANCE.fontSizePx;
  return Math.min(20, Math.max(13, Math.round(px)));
}

export function normalizeHex(hex: string): string {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `#${clean.toLowerCase()}`;
  }
  return DEFAULT_APPEARANCE.customAccentHex;
}

function hexToRgb(hex: string): [number, number, number] {
  const norm = normalizeHex(hex).slice(1);
  return [
    parseInt(norm.slice(0, 2), 16),
    parseInt(norm.slice(2, 4), 16),
    parseInt(norm.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toByte = (v: number) =>
    Math.min(255, Math.max(0, Math.round(v)))
      .toString(16)
      .padStart(2, '0');
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

export function mixHex(hexA: string, hexB: string, weightB: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const w = Math.min(1, Math.max(0, weightB));
  return rgbToHex(
    r1 * (1 - w) + r2 * w,
    g1 * (1 - w) + g2 * w,
    b1 * (1 - w) + b2 * w,
  );
}

export function getActiveAccentHex(settings: AppearanceSettings): string {
  if (settings.accent === 'custom') {
    return normalizeHex(settings.customAccentHex);
  }
  const found = ACCENT_PRESETS.find((p) => p.id === settings.accent);
  return found ? found.hex : DEFAULT_APPEARANCE.customAccentHex;
}

/**
 * Derives full accent scale (used to override Tailwind's --color-sky-* tokens).
 */
export function buildAccentScale(baseHex: string, isLight: boolean): Record<string, string> {
  const base = normalizeHex(baseHex);
  if (isLight) {
    return {
      '--color-sky-100': mixHex(base, '#000000', 0.45), // high-contrast text on light alert banners
      '--color-sky-300': mixHex(base, '#000000', 0.18), // strong readable accent text on white
      '--color-sky-400': mixHex(base, '#000000', 0.08),
      '--color-sky-500': base,
      '--color-sky-600': mixHex(base, '#000000', 0.08),
      '--color-sky-800': mixHex(base, '#ffffff', 0.55), // soft border in light mode
      '--color-sky-950': mixHex(base, '#ffffff', 0.88), // soft tinted surface in light mode
      '--color-indigo-600': mixHex(base, '#1e1b4b', 0.25),
    };
  }
  return {
    '--color-sky-100': mixHex(base, '#ffffff', 0.82),
    '--color-sky-300': mixHex(base, '#ffffff', 0.48),
    '--color-sky-400': mixHex(base, '#ffffff', 0.28),
    '--color-sky-500': mixHex(base, '#ffffff', 0.12),
    '--color-sky-600': base,
    '--color-sky-800': mixHex(base, '#000000', 0.35),
    '--color-sky-950': mixHex(base, '#000000', 0.72),
    '--color-indigo-600': mixHex(base, '#312e81', 0.35),
  };
}

export function getChartPalette(settings: AppearanceSettings): ChartPalette {
  const accentHex = getActiveAccentHex(settings);
  switch (settings.surface) {
    case 'light':
      return {
        background: '#ffffff',
        text: '#475569',
        grid: '#e2e8f0',
        border: '#cbd5e1',
        crosshair: '#64748b',
        crosshairLabelBg: '#334155',
        accentLine: accentHex,
        isLight: true,
      };
    case 'obsidian':
      return {
        background: '#111114',
        text: '#a1a1aa',
        grid: '#27272a',
        border: '#27272a',
        crosshair: '#71717a',
        crosshairLabelBg: '#27272a',
        accentLine: mixHex(accentHex, '#ffffff', 0.25),
        isLight: false,
      };
    case 'forest':
      return {
        background: '#051612',
        text: '#86a99c',
        grid: '#133128',
        border: '#133128',
        crosshair: '#4d7c6f',
        crosshairLabelBg: '#133128',
        accentLine: mixHex(accentHex, '#ffffff', 0.25),
        isLight: false,
      };
    case 'midnight':
    default:
      return {
        background: '#0b1120',
        text: '#94a3b8',
        grid: '#1e293b',
        border: '#1e293b',
        crosshair: '#64748b',
        crosshairLabelBg: '#1e293b',
        accentLine: mixHex(accentHex, '#ffffff', 0.25),
        isLight: false,
      };
  }
}

export function applyAppearanceToDocument(settings: AppearanceSettings): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const px = clampFontSize(settings.fontSizePx);
  const isLight = settings.surface === 'light';

  root.dataset.theme = settings.surface;
  root.classList.toggle('dark', !isLight);
  root.style.fontSize = `${px}px`;

  const accentScale = buildAccentScale(getActiveAccentHex(settings), isLight);
  for (const [token, val] of Object.entries(accentScale)) {
    root.style.setProperty(token, val);
  }
}

export function loadAppearance(): AppearanceSettings {
  if (typeof window === 'undefined') return DEFAULT_APPEARANCE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_APPEARANCE;
    const parsed = JSON.parse(raw) as Partial<AppearanceSettings>;
    const validSurfaces: SurfaceThemeId[] = ['midnight', 'obsidian', 'forest', 'light'];
    const validAccents: AccentPresetId[] = ['sky', 'emerald', 'amber', 'violet', 'rose', 'custom'];
    return {
      fontSizePx: clampFontSize(parsed.fontSizePx ?? DEFAULT_APPEARANCE.fontSizePx),
      surface: validSurfaces.includes(parsed.surface as SurfaceThemeId)
        ? (parsed.surface as SurfaceThemeId)
        : DEFAULT_APPEARANCE.surface,
      accent: validAccents.includes(parsed.accent as AccentPresetId)
        ? (parsed.accent as AccentPresetId)
        : DEFAULT_APPEARANCE.accent,
      customAccentHex: normalizeHex(
        parsed.customAccentHex ?? DEFAULT_APPEARANCE.customAccentHex,
      ),
    };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

export function saveAppearance(settings: AppearanceSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota errors
  }
}

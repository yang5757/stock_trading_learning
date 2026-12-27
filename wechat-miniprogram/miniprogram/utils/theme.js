'use strict';

const STORAGE_KEY = 'stockdojo_mp_appearance_v1';

const DEFAULT_APPEARANCE = {
  surface: 'midnight', // midnight | obsidian | forest | light
  accent: 'sky', // sky | emerald | amber | violet | rose
  fontTier: 'md', // sm | md | lg | xl
  cnColors: true, // true = 红涨绿跌
};

const SURFACE_LIST = [
  { id: 'midnight', label: '深空暗夜', navBg: '#0f172a', pageBg: '#020617', isLight: false },
  { id: 'obsidian', label: '暖灰炭黑', navBg: '#141417', pageBg: '#09090b', isLight: false },
  { id: 'forest', label: '翡翠终端', navBg: '#081e18', pageBg: '#03110d', isLight: false },
  { id: 'light', label: '护眼浅色', navBg: '#ffffff', pageBg: '#f1f5f9', isLight: true },
];

const ACCENT_LIST = [
  { id: 'sky', label: '晴空蓝', hex: '#0284c7', lightHex: '#38bdf8' },
  { id: 'emerald', label: '翡翠绿', hex: '#059669', lightHex: '#10b981' },
  { id: 'amber', label: '琥珀金', hex: '#d97706', lightHex: '#f59e0b' },
  { id: 'violet', label: '星云紫', hex: '#7c3aed', lightHex: '#a78bfa' },
  { id: 'rose', label: '玫瑰红', hex: '#e11d48', lightHex: '#fb7185' },
];

const FONT_TIERS = [
  { id: 'sm', label: '紧凑', scale: 0.9 },
  { id: 'md', label: '标准', scale: 1.0 },
  { id: 'lg', label: '舒适', scale: 1.12 },
  { id: 'xl', label: '大字', scale: 1.24 },
];

function loadAppearance() {
  try {
    if (typeof wx !== 'undefined' && wx.getStorageSync) {
      const saved = wx.getStorageSync(STORAGE_KEY);
      if (saved && typeof saved === 'object') {
        return { ...DEFAULT_APPEARANCE, ...saved };
      }
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_APPEARANCE };
}

function saveAppearance(next) {
  const merged = { ...DEFAULT_APPEARANCE, ...next };
  try {
    if (typeof wx !== 'undefined' && wx.setStorageSync) {
      wx.setStorageSync(STORAGE_KEY, merged);
    }
  } catch {
    // ignore
  }
  applyNavBarTheme(merged);
  return merged;
}

function buildRootClass(a) {
  const s = a || DEFAULT_APPEARANCE;
  return [
    'app-root',
    s.surface !== 'midnight' ? `theme-${s.surface}` : '',
    `accent-${s.accent || 'sky'}`,
    `font-${s.fontTier || 'md'}`,
    s.cnColors === false ? 'colors-intl' : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function getCanvasPalette(a) {
  const s = a || DEFAULT_APPEARANCE;
  const accentObj = ACCENT_LIST.find((x) => x.id === s.accent) || ACCENT_LIST[0];
  const up = s.cnColors === false ? '#22c55e' : '#ef4444';
  const down = s.cnColors === false ? '#ef4444' : '#22c55e';
  if (s.surface === 'light') {
    return {
      bg: '#ffffff',
      grid: '#e2e8f0',
      text: '#475569',
      crosshair: '#64748b',
      tooltipBg: 'rgba(15, 23, 42, 0.92)',
      up,
      down,
      accent: accentObj.hex,
      isLight: true,
    };
  }
  if (s.surface === 'obsidian') {
    return {
      bg: '#111114',
      grid: '#27272a',
      text: '#a1a1aa',
      crosshair: '#71717a',
      tooltipBg: 'rgba(9, 9, 11, 0.92)',
      up,
      down,
      accent: accentObj.lightHex,
      isLight: false,
    };
  }
  if (s.surface === 'forest') {
    return {
      bg: '#051612',
      grid: '#13352b',
      text: '#87b0a2',
      crosshair: '#5d8678',
      tooltipBg: 'rgba(3, 17, 13, 0.92)',
      up,
      down,
      accent: accentObj.lightHex,
      isLight: false,
    };
  }
  return {
    bg: '#0b1120',
    grid: '#1e293b',
    text: '#94a3b8',
    crosshair: '#64748b',
    tooltipBg: 'rgba(2, 6, 23, 0.92)',
    up,
    down,
    accent: accentObj.lightHex,
    isLight: false,
  };
}

function applyNavBarTheme(a) {
  if (typeof wx === 'undefined') return;
  const surf = SURFACE_LIST.find((x) => x.id === a.surface) || SURFACE_LIST[0];
  const accent = ACCENT_LIST.find((x) => x.id === a.accent) || ACCENT_LIST[0];
  try {
    wx.setNavigationBarColor({
      frontColor: surf.isLight ? '#000000' : '#ffffff',
      backgroundColor: surf.navBg,
      animation: { duration: 150, timingFunc: 'easeIn' },
    });
    if (wx.setTabBarStyle) {
      wx.setTabBarStyle({
        color: surf.isLight ? '#64748b' : '#94a3b8',
        selectedColor: surf.isLight ? accent.hex : accent.lightHex,
        backgroundColor: surf.navBg,
        borderStyle: surf.isLight ? 'white' : 'black',
      });
    }
  } catch {
    // ignore on non-tab pages
  }
}

module.exports = {
  DEFAULT_APPEARANCE,
  SURFACE_LIST,
  ACCENT_LIST,
  FONT_TIERS,
  loadAppearance,
  saveAppearance,
  buildRootClass,
  getCanvasPalette,
  applyNavBarTheme,
};

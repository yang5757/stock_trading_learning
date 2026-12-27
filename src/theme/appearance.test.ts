import { describe, expect, it } from 'vitest';
import {
  buildAccentScale,
  clampFontSize,
  DEFAULT_APPEARANCE,
  getActiveAccentHex,
  getChartPalette,
  mixHex,
  normalizeHex,
} from './appearance';

describe('Appearance & Theme Engine', () => {
  it('clamps font size cleanly within 13..20 px', () => {
    expect(clampFontSize(10)).toBe(13);
    expect(clampFontSize(16)).toBe(16);
    expect(clampFontSize(26)).toBe(20);
    expect(clampFontSize(Number.NaN)).toBe(16);
  });

  it('normalizes and mixes hex colors accurately', () => {
    expect(normalizeHex('#ABC123')).toBe('#abc123');
    expect(normalizeHex('invalid')).toBe(DEFAULT_APPEARANCE.customAccentHex);
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080');
  });

  it('derives distinct light and dark accent scales and chart palettes', () => {
    const darkScale = buildAccentScale('#7c3aed', false);
    const lightScale = buildAccentScale('#7c3aed', true);
    expect(darkScale['--color-sky-600']).toBe('#7c3aed');
    expect(lightScale['--color-sky-950']).not.toBe(darkScale['--color-sky-950']);

    const lightPalette = getChartPalette({
      ...DEFAULT_APPEARANCE,
      surface: 'light',
      accent: 'violet',
    });
    expect(lightPalette.isLight).toBe(true);
    expect(lightPalette.background).toBe('#ffffff');
    expect(getActiveAccentHex({ ...DEFAULT_APPEARANCE, accent: 'custom', customAccentHex: '#ff5500' })).toBe('#ff5500');
  });
});

import { describe, expect, it } from 'vitest';
import { matchSectors, SECTORS } from './sectors';

describe('Sector Discovery & Matching', () => {
  it('matches Chinese and English industry queries accurately', () => {
    expect(matchSectors('人工智能')[0]?.id).toBe('ai-compute');
    expect(matchSectors('AI')[0]?.id).toBe('ai-compute');
    expect(matchSectors('芯片')[0]?.id).toBe('semiconductor');
    expect(matchSectors('新能源')[0]?.id).toBe('ev-battery');
    expect(matchSectors('白酒')[0]?.id).toBe('consumer-baijiu');
    expect(matchSectors('黄金')[0]?.id).toBe('gold-resources');
    expect(matchSectors('定投')[0]?.id).toBe('broad-etf');
    expect(matchSectors('军工')[0]?.id).toBe('defense-aerospace');
  });

  it('has non-empty companies and unique sector ids', () => {
    const ids = new Set(SECTORS.map((s) => s.id));
    expect(ids.size).toBe(SECTORS.length);
    for (const s of SECTORS) {
      expect(s.companies.length).toBeGreaterThanOrEqual(4);
      expect(s.keywords.length).toBeGreaterThanOrEqual(4);
    }
  });
});

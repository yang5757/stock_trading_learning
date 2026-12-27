import { describe, expect, it } from 'vitest';
import {
  advanceDay,
  calculateFees,
  createInitialPortfolio,
  estimateOrderRisk,
  executeOrder,
  generateReviewReport,
  getMarketRules,
  getMaxBuyableShares,
  precomputeComparisonSeries,
} from './tradingEngine';
import { calcBollinger, calcMACD, calcRSI, calcSMA } from './indicators';
import { SCENARIOS } from '../data/scenarios';
import type { Candle } from './types';

function makeCandles(closes: number[]): Candle[] {
  return closes.map((close, idx) => ({
    time: `2024-01-${String(idx + 1).padStart(2, '0')}`,
    open: idx === 0 ? close : closes[idx - 1],
    high: Number((close * 1.02).toFixed(2)),
    low: Number((close * 0.98).toFixed(2)),
    close,
    volume: 1_000_000 + idx * 10_000,
  }));
}

describe('A-Share Trading Rules & Fee Calculations', () => {
  const cnRules = getMarketRules('CN_A');
  const usRules = getMarketRules('US_ETF');

  it('enforces 5 yuan minimum commission and sell-only stamp duty on CN_A', () => {
    const buyFee = calculateFees('BUY', 10, 100, cnRules);
    expect(buyFee.commission).toBe(5);
    expect(buyFee.stampDuty).toBe(0);
    expect(buyFee.transferFee).toBe(0.01);
    expect(buyFee.totalFee).toBe(5.01);

    const bigSellFee = calculateFees('SELL', 50, 1000, cnRules); // 50,000 gross
    expect(bigSellFee.commission).toBe(12.5); // 50000 * 0.00025
    expect(bigSellFee.stampDuty).toBe(25); // 50000 * 0.0005
    expect(bigSellFee.transferFee).toBe(0.5); // 50000 * 0.00001
    expect(bigSellFee.totalFee).toBe(38);
  });

  it('computes exact max buyable shares respecting lot size and fees', () => {
    // 10,000 yuan at 10 yuan/share -> 1000 shares costs 10,000 + 5.10 > 10,000 -> must cap at 900 shares
    expect(getMaxBuyableShares(10000, 10, cnRules)).toBe(900);
    // 10,010 yuan -> can afford 1000 shares (10000 + 5.10)
    expect(getMaxBuyableShares(10010, 10, cnRules)).toBe(1000);
    // US_ETF allows 1-share increments
    expect(getMaxBuyableShares(1000, 10, usRules)).toBe(99);
  });

  it('enforces T+1 lock on CN_A and unlocks on next trading day', () => {
    const candles = makeCandles([10, 10.5, 11]);
    const comp = precomputeComparisonSeries(candles, 0, 100000, cnRules);
    const initial = createInitialPortfolio(100000, candles[0], 0, comp);

    const buyRes = executeOrder(
      initial,
      { side: 'BUY', shares: 1000 },
      candles[0],
      null,
      0,
      cnRules,
    );
    expect(buyRes.ok).toBe(true);
    if (!buyRes.ok) return;

    // Attempting to sell same day must fail under T+1
    const sameDaySell = executeOrder(
      buyRes.state,
      { side: 'SELL', shares: 1000 },
      candles[0],
      null,
      0,
      cnRules,
    );
    expect(sameDaySell.ok).toBe(false);

    // Advance 1 day -> shares unlock and can be sold
    const nextDayState = advanceDay(
      buyRes.state,
      candles[1],
      candles[0],
      1,
      cnRules,
      comp,
    );
    expect(nextDayState.lockedShares).toBe(0);

    const nextDaySell = executeOrder(
      nextDayState,
      { side: 'SELL', shares: 1000 },
      candles[1],
      candles[0],
      1,
      cnRules,
    );
    expect(nextDaySell.ok).toBe(true);
    if (!nextDaySell.ok) return;
    expect(nextDaySell.state.shares).toBe(0);
    expect(nextDaySell.trade.realizedPnl).toBeGreaterThan(480); // ~500 gross - ~15 fees
  });

  it('blocks buying on sealed limit-up and selling on sealed limit-down in CN_A', () => {
    const candles: Candle[] = [
      { time: '2024-01-01', open: 10, high: 10.1, low: 9.9, close: 10, volume: 100000 },
      { time: '2024-01-02', open: 11, high: 11, low: 11, close: 11, volume: 50000 }, // +10% limit up
      { time: '2024-01-03', open: 9.9, high: 9.9, low: 9.9, close: 9.9, volume: 50000 }, // -10% limit down
    ];
    const comp = precomputeComparisonSeries(candles, 0, 100000, cnRules);
    const s0 = createInitialPortfolio(100000, candles[0], 0, comp);

    const limitUpBuy = executeOrder(
      s0,
      { side: 'BUY', shares: 1000 },
      candles[1],
      candles[0],
      1,
      cnRules,
    );
    expect(limitUpBuy.ok).toBe(false);

    // Buy on day 0, advance to day 2 (limit down) and try selling
    const buy0 = executeOrder(s0, { side: 'BUY', shares: 1000 }, candles[0], null, 0, cnRules);
    expect(buy0.ok).toBe(true);
    if (!buy0.ok) return;
    const s1 = advanceDay(buy0.state, candles[1], candles[0], 1, cnRules, comp);
    const s2 = advanceDay(s1, candles[2], candles[1], 2, cnRules, comp);
    const limitDownSell = executeOrder(
      s2,
      { side: 'SELL', shares: 1000 },
      candles[2],
      candles[1],
      2,
      cnRules,
    );
    expect(limitDownSell.ok).toBe(false);
  });

  it('triggers automatic stop-loss with gap-down realism', () => {
    const candles: Candle[] = [
      { time: '2024-01-01', open: 10, high: 10.2, low: 9.9, close: 10, volume: 100000 },
      // Next day gaps open at 9.20, below 9.50 stop loss -> fills at 9.20, NOT 9.50
      { time: '2024-01-02', open: 9.2, high: 9.4, low: 9.1, close: 9.3, volume: 200000 },
    ];
    const comp = precomputeComparisonSeries(candles, 0, 100000, cnRules);
    const s0 = createInitialPortfolio(100000, candles[0], 0, comp);
    const buy = executeOrder(
      s0,
      { side: 'BUY', shares: 1000, stopLossPrice: 9.5 },
      candles[0],
      null,
      0,
      cnRules,
    );
    expect(buy.ok).toBe(true);
    if (!buy.ok) return;

    const s1 = advanceDay(buy.state, candles[1], candles[0], 1, cnRules, comp);
    expect(s1.shares).toBe(0);
    expect(s1.lastStopLossEvent).not.toBeNull();
    expect(s1.lastStopLossEvent?.fillPrice).toBe(9.2);
    expect(s1.trades.length).toBe(2);
    expect(s1.trades[1].isStopLossAuto).toBe(true);
  });

  it('estimates pre-trade risk accurately and generates coherent review report', () => {
    const risk = estimateOrderRisk(100000, 10, 2000, 9.5, cnRules);
    expect(risk.positionWeightPct).toBe(20);
    expect(risk.stopLossDropPct).toBe(5);
    expect(risk.riskAmount).toBeGreaterThan(1000); // 1000 price drop + buy/sell fees
    expect(risk.riskOfEquityPct).toBeGreaterThan(1);

    const candles = makeCandles([10, 10.5, 11, 10.8, 11.5, 12]);
    const comp = precomputeComparisonSeries(candles, 0, 100000, usRules);
    let state = createInitialPortfolio(100000, candles[0], 0, comp);
    const b = executeOrder(state, { side: 'BUY', shares: 5000, stopLossPrice: 9.5 }, candles[0], null, 0, usRules);
    if (!b.ok) throw new Error(b.error);
    state = b.state;
    for (let i = 1; i < candles.length; i++) {
      state = advanceDay(state, candles[i], candles[i - 1], i, usRules, comp);
    }
    const report = generateReviewReport(state, candles.length);
    expect(report.totalReturnPct).toBeGreaterThan(9);
    expect(report.maxDrawdownPct).toBeGreaterThanOrEqual(0);
    expect(report.habits.length).toBeGreaterThan(0);
  });
});

describe('Technical Indicators', () => {
  it('calculates SMA, Bollinger, MACD, and RSI without NaN', () => {
    const closes = Array.from({ length: 40 }, (_, i) => Number((10 + Math.sin(i / 4) * 2 + i * 0.1).toFixed(2)));
    const candles = makeCandles(closes);

    const sma5 = calcSMA(candles, 5);
    expect(sma5.length).toBe(36);
    expect(Number.isFinite(sma5[0].value)).toBe(true);

    const bb = calcBollinger(candles, 20, 2);
    expect(bb.length).toBe(21);
    expect(bb[0].upper).toBeGreaterThan(bb[0].middle);
    expect(bb[0].lower).toBeLessThan(bb[0].middle);

    const macd = calcMACD(candles);
    expect(macd.length).toBe(40);

    const rsi = calcRSI(candles, 14);
    expect(rsi.length).toBe(26);
    expect(rsi.every((p) => p.value >= 0 && p.value <= 100)).toBe(true);
  });
});

describe('Curriculum Scenarios Integrity', () => {
  it('all scenarios have valid OHLCV ordering and sufficient playable bars', () => {
    expect(SCENARIOS.length).toBeGreaterThanOrEqual(5);
    for (const sc of SCENARIOS) {
      expect(sc.candles.length).toBeGreaterThan(sc.warmUpBars + 30);
      for (const c of sc.candles) {
        expect(c.high).toBeGreaterThanOrEqual(Math.max(c.open, c.close));
        expect(c.low).toBeLessThanOrEqual(Math.min(c.open, c.close));
        expect(c.low).toBeGreaterThan(0);
        expect(c.volume).toBeGreaterThan(0);
      }
    }
  });
});

import { describe, expect, it } from 'vitest';
import {
  computePaperPortfolioSummary,
  createInitialPaperAccount,
  getPaperSellableShares,
  placePaperOrder,
  processLiveQuotesTick,
} from './paperAccount';
import type { LiveQuote } from './liveTypes';

function makeQuote(overrides: Partial<LiveQuote> = {}): LiveQuote {
  return {
    symbol: 'sh600519',
    code: '600519',
    name: '贵州茅台',
    market: 'CN_A',
    isEtf: false,
    currencySymbol: '¥',
    price: 100,
    prevClose: 100,
    open: 100,
    high: 102,
    low: 99,
    change: 0,
    changePct: 0,
    volumeShares: 2000000,
    turnoverAmount: 200000000,
    turnoverRatePct: 0.5,
    pe: 23,
    limitUp: 110,
    limitDown: 90,
    quoteTime: '2026-12-25 14:30:00',
    tradingDate: '2026-12-25',
    bids: [{ price: 99.98, volumeLots: 50 }],
    asks: [{ price: 100.02, volumeLots: 40 }],
    isTradingHours: true,
    ...overrides,
  };
}

describe('Real-Time Multi-Stock Paper Trading Account', () => {
  it('fills market buy at real Ask1, enforces A-share calendar T+1, and unlocks next day', () => {
    const acc = createInitialPaperAccount(100000);
    const qDay1 = makeQuote({ tradingDate: '2026-12-25' });

    const buyRes = placePaperOrder(acc, qDay1, {
      side: 'BUY',
      shares: 200,
      orderType: 'MARKET',
      stopLossPrice: 95,
    });
    expect(buyRes.ok).toBe(true);
    if (!buyRes.ok) return;

    // Filled at ask1 (100.02) -> 20,004 + ~5.20 fee
    expect(buyRes.state.trades[0].priceNative).toBe(100.02);
    expect(getPaperSellableShares(buyRes.state.positions['sh600519'], '2026-12-25')).toBe(0);

    // Same-day sell must be blocked by T+1
    const sameDaySell = placePaperOrder(buyRes.state, qDay1, {
      side: 'SELL',
      shares: 200,
      orderType: 'MARKET',
    });
    expect(sameDaySell.ok).toBe(false);

    // Next trading day -> unlocked & sellable at Bid1
    const qDay2 = makeQuote({
      tradingDate: '2026-12-26',
      price: 105,
      bids: [{ price: 104.95, volumeLots: 100 }],
      asks: [{ price: 105.05, volumeLots: 80 }],
    });
    expect(getPaperSellableShares(buyRes.state.positions['sh600519'], '2026-12-26')).toBe(200);

    const sellRes = placePaperOrder(buyRes.state, qDay2, {
      side: 'SELL',
      shares: 200,
      orderType: 'MARKET',
    });
    expect(sellRes.ok).toBe(true);
    if (!sellRes.ok) return;
    expect(sellRes.state.positions['sh600519']).toBeUndefined();
    expect(sellRes.state.trades[1].realizedPnlCny).toBeGreaterThan(950);
  });

  it('waives stamp duty on CN_A ETFs and blocks sealed limit-up buys', () => {
    const acc = createInitialPaperAccount(100000);
    const etfDay1 = makeQuote({
      symbol: 'sh510300',
      code: '510300',
      name: '沪深300ETF',
      isEtf: true,
      price: 4,
      bids: [{ price: 4, volumeLots: 5000 }],
      asks: [{ price: 4, volumeLots: 5000 }],
      tradingDate: '2026-12-25',
    });
    const b = placePaperOrder(acc, etfDay1, { side: 'BUY', shares: 5000, orderType: 'MARKET' });
    expect(b.ok).toBe(true);
    if (!b.ok) return;

    const etfDay2 = { ...etfDay1, tradingDate: '2026-12-26' };
    const s = placePaperOrder(b.state, etfDay2, { side: 'SELL', shares: 5000, orderType: 'MARKET' });
    expect(s.ok).toBe(true);
    if (!s.ok) return;
    // 20,000 gross * 0.00025 = 5 yuan commission, NO 10 yuan stamp duty!
    expect(s.state.trades[1].totalFeeCny).toBe(5);

    // Sealed limit-up blocks buying
    const limitUpQuote = makeQuote({
      price: 110,
      limitUp: 110,
      asks: [],
    });
    const blocked = placePaperOrder(acc, limitUpQuote, { side: 'BUY', shares: 100, orderType: 'MARKET' });
    expect(blocked.ok).toBe(false);
  });

  it('auto-fills pending limit orders and auto-triggers stop-losses on live ticks', () => {
    const acc = createInitialPaperAccount(100000);
    const q1 = makeQuote({ price: 100, asks: [{ price: 100, volumeLots: 20 }] });

    // Place limit buy below current price -> parks in pendingOrders
    const limitRes = placePaperOrder(acc, q1, {
      side: 'BUY',
      shares: 200,
      orderType: 'LIMIT',
      limitPrice: 97,
      stopLossPrice: 93,
    });
    expect(limitRes.ok).toBe(true);
    if (!limitRes.ok) return;
    expect(limitRes.state.pendingOrders.length).toBe(1);

    // Price dips to 96.8 -> pending limit buy auto-fills!
    const q2 = makeQuote({
      price: 96.8,
      asks: [{ price: 96.8, volumeLots: 30 }],
      bids: [{ price: 96.7, volumeLots: 30 }],
      tradingDate: '2026-12-25',
    });
    const afterFill = processLiveQuotesTick(limitRes.state, { sh600519: q2 });
    expect(afterFill.pendingOrders.length).toBe(0);
    expect(afterFill.positions['sh600519']?.shares).toBe(200);

    // Next day price drops to 92.5 -> auto stop-loss triggers!
    const q3 = makeQuote({
      price: 92.5,
      bids: [{ price: 92.4, volumeLots: 50 }],
      asks: [{ price: 92.6, volumeLots: 50 }],
      tradingDate: '2026-12-26',
    });
    const afterSl = processLiveQuotesTick(afterFill, { sh600519: q3 });
    expect(afterSl.positions['sh600519']).toBeUndefined();
    expect(afterSl.trades[afterSl.trades.length - 1].orderType).toBe('STOP_LOSS');

    const summary = computePaperPortfolioSummary(afterSl, { sh600519: q3 });
    expect(summary.totalEquityCny).toBeLessThan(100000);
    expect(summary.marketValueCny).toBe(0);
  });
});

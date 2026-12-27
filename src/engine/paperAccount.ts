import { calculateFees, round2 } from './tradingEngine';
import type { MarketRules, OrderSide } from './types';
import type { LiveMarketType, LiveQuote } from './liveTypes';

export const FX_TO_CNY: Record<LiveMarketType, number> = {
  CN_A: 1,
  HK: 0.93,
  US: 7.25,
};

export const DEFAULT_WATCHLIST: string[] = [
  'sh600519', // 贵州茅台
  'sz300750', // 宁德时代
  'sh510300', // 沪深300ETF
  'sz000001', // 平安银行
  'sh601318', // 中国平安
  'hk00700', // 腾讯控股
  'usAAPL.OQ', // 苹果
  'usNVDA.OQ', // 英伟达
];

export interface PaperLot {
  buyDate: string; // YYYY-MM-DD (trading date when bought)
  shares: number;
  costPerShareCny: number;
}

export interface PaperPosition {
  symbol: string;
  code: string;
  name: string;
  market: LiveMarketType;
  isEtf: boolean;
  currencySymbol: string;
  shares: number;
  /** Weighted average cost in native currency */
  avgCostNative: number;
  /** Weighted average cost in CNY (including buy fees) */
  avgCostCny: number;
  lots: PaperLot[];
  stopLossPrice: number | null;
}

export interface PendingLimitOrder {
  id: string;
  symbol: string;
  code: string;
  name: string;
  market: LiveMarketType;
  isEtf: boolean;
  side: OrderSide;
  shares: number;
  limitPrice: number;
  stopLossPrice: number | null;
  createdAt: string;
}

export interface PaperTrade {
  id: string;
  symbol: string;
  code: string;
  name: string;
  market: LiveMarketType;
  currencySymbol: string;
  side: OrderSide;
  orderType: 'MARKET' | 'LIMIT' | 'STOP_LOSS';
  priceNative: number;
  fxRate: number;
  shares: number;
  grossCny: number;
  totalFeeCny: number;
  realizedPnlCny: number | null;
  realizedPnlPct: number | null;
  timestamp: string;
  tradingDate: string;
  note?: string;
}

export interface PaperAccountState {
  initialCashCny: number;
  cashCny: number;
  positions: Record<string, PaperPosition>;
  pendingOrders: PendingLimitOrder[];
  trades: PaperTrade[];
  watchlist: string[];
  lastEvents: string[];
}

const STORAGE_KEY = 'stockdojo_paper_account_v1';

export function getPaperMarketRules(
  market: LiveMarketType,
  isEtf: boolean,
): MarketRules {
  if (market === 'CN_A') {
    return {
      type: 'CN_A',
      label: isEtf
        ? 'A股ETF (T+1 / 100股 / 免印花税)'
        : 'A股实盘规则 (T+1 / 100股 / 含税费)',
      currencySymbol: '¥',
      lotSize: 100,
      tPlusOne: true,
      priceLimitPct: 0.1,
      commissionRate: 0.00025,
      minCommission: 5,
      stampDutySellRate: isEtf ? 0 : 0.0005, // ETFs are exempt from stamp duty
      transferFeeRate: isEtf ? 0 : 0.00001,
    };
  }
  return {
    type: 'US_ETF',
    label: market === 'HK' ? '港股规则 (T+0 / 折算人民币)' : '美股规则 (T+0 / 折算人民币)',
    currencySymbol: market === 'HK' ? 'HK$' : '$',
    lotSize: 1,
    tPlusOne: false,
    priceLimitPct: null,
    commissionRate: 0.0003,
    minCommission: 0,
    stampDutySellRate: 0,
    transferFeeRate: 0,
  };
}

export function createInitialPaperAccount(
  initialCashCny = 100000,
  watchlist = DEFAULT_WATCHLIST,
): PaperAccountState {
  return {
    initialCashCny: round2(initialCashCny),
    cashCny: round2(initialCashCny),
    positions: {},
    pendingOrders: [],
    trades: [],
    watchlist: [...watchlist],
    lastEvents: [],
  };
}

export function getPaperSellableShares(
  pos: PaperPosition | undefined,
  currentTradingDate: string,
): number {
  if (!pos || pos.shares <= 0) return 0;
  if (pos.market !== 'CN_A') return pos.shares;
  return pos.lots
    .filter((l) => l.buyDate < currentTradingDate)
    .reduce((sum, l) => sum + l.shares, 0);
}

export function getPaperLockedShares(
  pos: PaperPosition | undefined,
  currentTradingDate: string,
): number {
  if (!pos || pos.shares <= 0) return 0;
  return Math.max(0, pos.shares - getPaperSellableShares(pos, currentTradingDate));
}

export function isQuoteSealedLimitUp(quote: LiveQuote): boolean {
  if (quote.market !== 'CN_A' || quote.limitUp === null) return false;
  const atLimit = quote.price >= quote.limitUp - 0.005;
  if (!atLimit) return false;
  // Sealed if ask1 is empty or volume is 0
  return quote.asks.length === 0 || quote.asks[0].volumeLots <= 0;
}

export function isQuoteSealedLimitDown(quote: LiveQuote): boolean {
  if (quote.market !== 'CN_A' || quote.limitDown === null) return false;
  const atLimit = quote.price <= quote.limitDown + 0.005;
  if (!atLimit) return false;
  return quote.bids.length === 0 || quote.bids[0].volumeLots <= 0;
}

export function getEffectiveFillPrice(side: OrderSide, quote: LiveQuote): number {
  if (side === 'BUY') {
    const ask1 = quote.asks[0]?.price;
    return ask1 && ask1 > 0 ? ask1 : quote.price;
  }
  const bid1 = quote.bids[0]?.price;
  return bid1 && bid1 > 0 ? bid1 : quote.price;
}

export function getMaxPaperBuyShares(
  cashCny: number,
  quote: LiveQuote,
  customPriceNative?: number,
): number {
  const rules = getPaperMarketRules(quote.market, quote.isEtf);
  const priceNative =
    customPriceNative && customPriceNative > 0
      ? customPriceNative
      : getEffectiveFillPrice('BUY', quote);
  const fx = FX_TO_CNY[quote.market];
  const priceCny = priceNative * fx;
  if (cashCny <= 0 || priceCny <= 0) return 0;

  const maxLots = Math.floor(cashCny / (priceCny * rules.lotSize));
  if (maxLots <= 0) return 0;

  let lo = 0;
  let hi = maxLots;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const shares = mid * rules.lotSize;
    const fee = calculateFees('BUY', priceCny, shares, rules).totalFee;
    if (shares * priceCny + fee <= cashCny + 1e-6) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo * rules.lotSize;
}

export interface PaperOrderRequest {
  side: OrderSide;
  shares: number;
  orderType: 'MARKET' | 'LIMIT';
  limitPrice?: number | null;
  stopLossPrice?: number | null;
}

export type PaperOrderResult =
  | { ok: true; state: PaperAccountState; message: string }
  | { ok: false; error: string };

function executeImmediateFill(
  state: PaperAccountState,
  quote: LiveQuote,
  side: OrderSide,
  shares: number,
  fillPriceNative: number,
  orderType: 'MARKET' | 'LIMIT' | 'STOP_LOSS',
  stopLossPrice?: number | null,
  note?: string,
): PaperOrderResult {
  const rules = getPaperMarketRules(quote.market, quote.isEtf);
  const fx = FX_TO_CNY[quote.market];
  const fillPriceCny = fillPriceNative * fx;
  const nowStr = new Date().toLocaleTimeString('zh-CN', { hour12: false });

  if (!Number.isInteger(shares) || shares <= 0) {
    return { ok: false, error: '委托股数必须是正整数。' };
  }

  if (side === 'BUY') {
    if (isQuoteSealedLimitUp(quote)) {
      return {
        ok: false,
        error: `${quote.name} 当前封死涨停（卖一挂单为 0），无法买入成交。`,
      };
    }
    if (shares % rules.lotSize !== 0) {
      return { ok: false, error: `买入股数需为 ${rules.lotSize} 股整数倍。` };
    }

    const grossCny = round2(fillPriceCny * shares);
    const fees = calculateFees('BUY', fillPriceCny, shares, rules);
    const totalCostCny = round2(grossCny + fees.totalFee);
    if (totalCostCny > state.cashCny + 1e-6) {
      return {
        ok: false,
        error: `可用虚拟资金不足：需 ¥${totalCostCny.toFixed(2)}（含费用 ¥${fees.totalFee.toFixed(2)}），当前可用 ¥${state.cashCny.toFixed(2)}。`,
      };
    }

    const prevPos = state.positions[quote.symbol];
    const newShares = (prevPos?.shares ?? 0) + shares;
    const prevCostCnyTotal = (prevPos?.shares ?? 0) * (prevPos?.avgCostCny ?? 0);
    const newAvgCostCny = Number(
      ((prevCostCnyTotal + totalCostCny) / newShares).toFixed(6),
    );
    const newAvgCostNative = Number((newAvgCostCny / fx).toFixed(4));

    const newLot: PaperLot = {
      buyDate: quote.tradingDate,
      shares,
      costPerShareCny: Number((totalCostCny / shares).toFixed(6)),
    };

    const nextPos: PaperPosition = {
      symbol: quote.symbol,
      code: quote.code,
      name: quote.name,
      market: quote.market,
      isEtf: quote.isEtf,
      currencySymbol: quote.currencySymbol,
      shares: newShares,
      avgCostNative: newAvgCostNative,
      avgCostCny: newAvgCostCny,
      lots: [...(prevPos?.lots ?? []), newLot],
      stopLossPrice:
        stopLossPrice !== undefined
          ? stopLossPrice
          : (prevPos?.stopLossPrice ?? null),
    };

    const trade: PaperTrade = {
      id: `PT-${Date.now()}-${state.trades.length + 1}`,
      symbol: quote.symbol,
      code: quote.code,
      name: quote.name,
      market: quote.market,
      currencySymbol: quote.currencySymbol,
      side: 'BUY',
      orderType,
      priceNative: fillPriceNative,
      fxRate: fx,
      shares,
      grossCny,
      totalFeeCny: fees.totalFee,
      realizedPnlCny: null,
      realizedPnlPct: null,
      timestamp: `${quote.tradingDate} ${nowStr}`,
      tradingDate: quote.tradingDate,
      note,
    };

    return {
      ok: true,
      state: {
        ...state,
        cashCny: round2(state.cashCny - totalCostCny),
        positions: { ...state.positions, [quote.symbol]: nextPos },
        trades: [...state.trades, trade],
      },
      message: `已成交：买入 ${quote.name} ${shares}股 @ ${quote.currencySymbol}${fillPriceNative.toFixed(quote.isEtf ? 3 : 2)}`,
    };
  }

  // SELL
  if (isQuoteSealedLimitDown(quote)) {
    return {
      ok: false,
      error: `${quote.name} 当前封死跌停（买一挂单为 0），无法卖出成交。`,
    };
  }

  const pos = state.positions[quote.symbol];
  if (!pos || pos.shares <= 0) {
    return { ok: false, error: `当前未持有 ${quote.name}。` };
  }

  const sellable = getPaperSellableShares(pos, quote.tradingDate);
  if (sellable <= 0) {
    return {
      ok: false,
      error: `A股 T+1 限制：${quote.name} 今日买入的 ${pos.shares} 股处于锁仓状态，下一交易日自动解锁可卖。`,
    };
  }
  if (shares > sellable) {
    return {
      ok: false,
      error: `可卖股数不足：当前可卖 ${sellable} 股（今日锁仓 ${pos.shares - sellable} 股）。`,
    };
  }
  if (shares % rules.lotSize !== 0 && shares !== sellable) {
    return {
      ok: false,
      error: `卖出数量须为 ${rules.lotSize} 股整数倍，或一次清空全部可卖股数。`,
    };
  }

  const grossCny = round2(fillPriceCny * shares);
  const fees = calculateFees('SELL', fillPriceCny, shares, rules);
  const netProceedsCny = round2(grossCny - fees.totalFee);
  const costBasisCny = round2(pos.avgCostCny * shares);
  const realizedPnlCny = round2(netProceedsCny - costBasisCny);
  const realizedPnlPct =
    costBasisCny > 0 ? round2((realizedPnlCny / costBasisCny) * 100) : 0;

  // Deduct shares FIFO from eligible unlocked lots
  let remainingToSell = shares;
  const remainingLots: PaperLot[] = [];
  for (const lot of pos.lots) {
    const eligible = pos.market !== 'CN_A' || lot.buyDate < quote.tradingDate;
    if (eligible && remainingToSell > 0) {
      if (lot.shares <= remainingToSell) {
        remainingToSell -= lot.shares;
      } else {
        remainingLots.push({ ...lot, shares: lot.shares - remainingToSell });
        remainingToSell = 0;
      }
    } else {
      remainingLots.push(lot);
    }
  }

  const newShares = pos.shares - shares;
  const nextPositions = { ...state.positions };
  if (newShares <= 0) {
    delete nextPositions[quote.symbol];
  } else {
    nextPositions[quote.symbol] = {
      ...pos,
      shares: newShares,
      lots: remainingLots,
    };
  }

  const trade: PaperTrade = {
    id: `PT-${Date.now()}-${state.trades.length + 1}`,
    symbol: quote.symbol,
    code: quote.code,
    name: quote.name,
    market: quote.market,
    currencySymbol: quote.currencySymbol,
    side: 'SELL',
    orderType,
    priceNative: fillPriceNative,
    fxRate: fx,
    shares,
    grossCny,
    totalFeeCny: fees.totalFee,
    realizedPnlCny,
    realizedPnlPct,
    timestamp: `${quote.tradingDate} ${nowStr}`,
    tradingDate: quote.tradingDate,
    note,
  };

  return {
    ok: true,
    state: {
      ...state,
      cashCny: round2(state.cashCny + netProceedsCny),
      positions: nextPositions,
      trades: [...state.trades, trade],
    },
    message: `已成交：卖出 ${quote.name} ${shares}股 @ ${quote.currencySymbol}${fillPriceNative.toFixed(quote.isEtf ? 3 : 2)}（盈亏 ${realizedPnlCny >= 0 ? '+' : ''}¥${realizedPnlCny.toFixed(2)}）`,
  };
}

export function placePaperOrder(
  state: PaperAccountState,
  quote: LiveQuote,
  req: PaperOrderRequest,
): PaperOrderResult {
  if (quote.price <= 0) {
    return { ok: false, error: '当前行情价格无效，请稍后刷新。' };
  }

  const rules = getPaperMarketRules(quote.market, quote.isEtf);
  const marketPrice = getEffectiveFillPrice(req.side, quote);

  if (req.orderType === 'MARKET') {
    return executeImmediateFill(
      state,
      quote,
      req.side,
      req.shares,
      marketPrice,
      'MARKET',
      req.stopLossPrice,
    );
  }

  // LIMIT ORDER
  const limitPrice = req.limitPrice ?? 0;
  if (!Number.isFinite(limitPrice) || limitPrice <= 0) {
    return { ok: false, error: '请输入有效的限价委托价格。' };
  }
  if (quote.market === 'CN_A') {
    if (quote.limitUp !== null && limitPrice > quote.limitUp + 0.005) {
      return {
        ok: false,
        error: `限价不能超过今日涨停价 ${quote.currencySymbol}${quote.limitUp.toFixed(2)}。`,
      };
    }
    if (quote.limitDown !== null && limitPrice < quote.limitDown - 0.005) {
      return {
        ok: false,
        error: `限价不能低于今日跌停价 ${quote.currencySymbol}${quote.limitDown.toFixed(2)}。`,
      };
    }
  }
  if (req.shares % rules.lotSize !== 0) {
    return { ok: false, error: `委托股数需为 ${rules.lotSize} 股整数倍。` };
  }

  // If limit price is immediately marketable, fill immediately at the better market price
  if (
    (req.side === 'BUY' && limitPrice >= marketPrice) ||
    (req.side === 'SELL' && limitPrice <= marketPrice)
  ) {
    return executeImmediateFill(
      state,
      quote,
      req.side,
      req.shares,
      marketPrice,
      'LIMIT',
      req.stopLossPrice,
      `限价触发立即成交 (限价 ${limitPrice.toFixed(2)})`,
    );
  }

  // Basic pre-check before parking in pending orders
  if (req.side === 'SELL') {
    const sellable = getPaperSellableShares(
      state.positions[quote.symbol],
      quote.tradingDate,
    );
    if (req.shares > sellable) {
      return {
        ok: false,
        error: `可卖股数不足（当前可卖 ${sellable} 股），无法挂出限价卖单。`,
      };
    }
  } else {
    const estCost =
      req.shares * limitPrice * FX_TO_CNY[quote.market] + rules.minCommission;
    if (estCost > state.cashCny) {
      return { ok: false, error: '可用虚拟资金不足，无法挂出该限价买单。' };
    }
  }

  const order: PendingLimitOrder = {
    id: `PO-${Date.now()}-${state.pendingOrders.length + 1}`,
    symbol: quote.symbol,
    code: quote.code,
    name: quote.name,
    market: quote.market,
    isEtf: quote.isEtf,
    side: req.side,
    shares: req.shares,
    limitPrice: round2(limitPrice),
    stopLossPrice: req.stopLossPrice ?? null,
    createdAt: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
  };

  return {
    ok: true,
    state: {
      ...state,
      pendingOrders: [...state.pendingOrders, order],
    },
    message: `已挂单：${req.side === 'BUY' ? '限价买' : '限价卖'} ${quote.name} ${req.shares}股 @ ${quote.currencySymbol}${order.limitPrice.toFixed(2)}`,
  };
}

export function cancelPendingOrder(
  state: PaperAccountState,
  orderId: string,
): PaperAccountState {
  return {
    ...state,
    pendingOrders: state.pendingOrders.filter((o) => o.id !== orderId),
  };
}

export function updatePaperStopLoss(
  state: PaperAccountState,
  symbol: string,
  stopLossPrice: number | null,
): PaperAccountState {
  const pos = state.positions[symbol];
  if (!pos) return state;
  return {
    ...state,
    positions: {
      ...state.positions,
      [symbol]: { ...pos, stopLossPrice },
    },
  };
}

/**
 * Evaluates all pending limit orders & position stop-losses against fresh live quotes.
 */
export function processLiveQuotesTick(
  state: PaperAccountState,
  quotesMap: Record<string, LiveQuote>,
): PaperAccountState {
  let working = state;
  const events: string[] = [];

  // 1. Check pending limit orders
  const remainingOrders: PendingLimitOrder[] = [];
  for (const order of working.pendingOrders) {
    const q = quotesMap[order.symbol];
    if (!q || q.price <= 0) {
      remainingOrders.push(order);
      continue;
    }
    const fillPx = getEffectiveFillPrice(order.side, q);
    const triggered =
      (order.side === 'BUY' && fillPx <= order.limitPrice) ||
      (order.side === 'SELL' && fillPx >= order.limitPrice);

    if (triggered) {
      const res = executeImmediateFill(
        working,
        q,
        order.side,
        order.shares,
        fillPx,
        'LIMIT',
        order.stopLossPrice,
        `限价单自动成交 (委托价 ${q.currencySymbol}${order.limitPrice.toFixed(2)})`,
      );
      if (res.ok) {
        working = res.state;
        events.push(res.message);
      } else {
        remainingOrders.push(order);
      }
    } else {
      remainingOrders.push(order);
    }
  }
  if (remainingOrders.length !== working.pendingOrders.length) {
    working = { ...working, pendingOrders: remainingOrders };
  }

  // 2. Check automatic stop-loss on open positions
  for (const pos of Object.values(working.positions)) {
    if (!pos.stopLossPrice || pos.stopLossPrice <= 0) continue;
    const q = quotesMap[pos.symbol];
    if (!q || q.price <= 0) continue;
    if (q.price <= pos.stopLossPrice) {
      const sellable = getPaperSellableShares(pos, q.tradingDate);
      if (sellable > 0 && !isQuoteSealedLimitDown(q)) {
        const fillPx = getEffectiveFillPrice('SELL', q);
        const res = executeImmediateFill(
          working,
          q,
          'SELL',
          sellable,
          fillPx,
          'STOP_LOSS',
          null,
          `实盘自动止损触发 (止损价 ${q.currencySymbol}${pos.stopLossPrice.toFixed(2)})`,
        );
        if (res.ok) {
          working = res.state;
          events.push(`自动止损：${res.message}`);
        }
      }
    }
  }

  if (events.length > 0) {
    working = {
      ...working,
      lastEvents: [...events, ...working.lastEvents].slice(0, 5),
    };
  }

  return working;
}

export interface PaperPortfolioSummary {
  totalEquityCny: number;
  marketValueCny: number;
  cashCny: number;
  totalPnlCny: number;
  totalReturnPct: number;
  unrealizedPnlCny: number;
}

export function computePaperPortfolioSummary(
  state: PaperAccountState,
  quotesMap: Record<string, LiveQuote>,
): PaperPortfolioSummary {
  let marketValueCny = 0;
  let costBasisCny = 0;

  for (const pos of Object.values(state.positions)) {
    const q = quotesMap[pos.symbol];
    const fx = FX_TO_CNY[pos.market];
    const pxCny = q && q.price > 0 ? q.price * fx : pos.avgCostCny;
    marketValueCny += pxCny * pos.shares;
    costBasisCny += pos.avgCostCny * pos.shares;
  }

  marketValueCny = round2(marketValueCny);
  const totalEquityCny = round2(state.cashCny + marketValueCny);
  const totalPnlCny = round2(totalEquityCny - state.initialCashCny);
  const totalReturnPct =
    state.initialCashCny > 0
      ? round2((totalPnlCny / state.initialCashCny) * 100)
      : 0;
  const unrealizedPnlCny = round2(marketValueCny - costBasisCny);

  return {
    totalEquityCny,
    marketValueCny,
    cashCny: state.cashCny,
    totalPnlCny,
    totalReturnPct,
    unrealizedPnlCny,
  };
}

export function loadPaperAccount(): PaperAccountState {
  if (typeof window === 'undefined') return createInitialPaperAccount();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialPaperAccount();
    const parsed = JSON.parse(raw) as Partial<PaperAccountState>;
    return {
      initialCashCny: parsed.initialCashCny ?? 100000,
      cashCny: parsed.cashCny ?? 100000,
      positions: parsed.positions ?? {},
      pendingOrders: parsed.pendingOrders ?? [],
      trades: parsed.trades ?? [],
      watchlist:
        Array.isArray(parsed.watchlist) && parsed.watchlist.length > 0
          ? parsed.watchlist
          : DEFAULT_WATCHLIST,
      lastEvents: [],
    };
  } catch {
    return createInitialPaperAccount();
  }
}

export function savePaperAccount(state: PaperAccountState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

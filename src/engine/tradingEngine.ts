import type {
  Candle,
  FeeBreakdown,
  HabitDiagnosis,
  MarketRules,
  MarketRuleType,
  OrderRequest,
  OrderSide,
  PortfolioState,
  ReviewReport,
  StopLossEvent,
  TradeRecord,
} from './types';

export const MARKET_RULES: Record<MarketRuleType, MarketRules> = {
  CN_A: {
    type: 'CN_A',
    label: 'A股主板规则 (T+1 / ±10% / 100股)',
    currencySymbol: '¥',
    lotSize: 100,
    tPlusOne: true,
    priceLimitPct: 0.1,
    commissionRate: 0.00025, // 万2.5
    minCommission: 5, // 最低5元
    stampDutySellRate: 0.0005, // 卖出印花税万5 (2023.8现行标准)
    transferFeeRate: 0.00001, // 过户费万0.1
  },
  US_ETF: {
    type: 'US_ETF',
    label: '美股 / ETF 规则 (T+0 / 无涨跌停 / 1股)',
    currencySymbol: '$',
    lotSize: 1,
    tPlusOne: false,
    priceLimitPct: null,
    commissionRate: 0.0001,
    minCommission: 0,
    stampDutySellRate: 0,
    transferFeeRate: 0,
  },
};

export function getMarketRules(type: MarketRuleType): MarketRules {
  return MARKET_RULES[type];
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function calculateFees(
  side: OrderSide,
  price: number,
  shares: number,
  rules: MarketRules,
): FeeBreakdown {
  const gross = price * shares;
  if (gross <= 0 || shares <= 0) {
    return { commission: 0, stampDuty: 0, transferFee: 0, totalFee: 0 };
  }
  const rawComm = gross * rules.commissionRate;
  const commission = round2(Math.max(rules.minCommission, rawComm));
  const stampDuty =
    side === 'SELL' ? round2(gross * rules.stampDutySellRate) : 0;
  const transferFee = round2(gross * rules.transferFeeRate);
  const totalFee = round2(commission + stampDuty + transferFee);
  return { commission, stampDuty, transferFee, totalFee };
}

export function getLimitPrices(
  prevClose: number | null,
  rules: MarketRules,
): { limitUp: number | null; limitDown: number | null } {
  if (!prevClose || !rules.priceLimitPct) {
    return { limitUp: null, limitDown: null };
  }
  return {
    limitUp: round2(prevClose * (1 + rules.priceLimitPct)),
    limitDown: round2(prevClose * (1 - rules.priceLimitPct)),
  };
}

export function isSealedLimitUp(
  candle: Candle,
  prevClose: number | null,
  rules: MarketRules,
): boolean {
  const { limitUp } = getLimitPrices(prevClose, rules);
  if (limitUp === null) return false;
  return candle.close >= limitUp - 0.005;
}

export function isSealedLimitDown(
  candle: Candle,
  prevClose: number | null,
  rules: MarketRules,
): boolean {
  const { limitDown } = getLimitPrices(prevClose, rules);
  if (limitDown === null) return false;
  return candle.close <= limitDown + 0.005;
}

/**
 * Computes maximum shares purchasable given cash, price, lot size, and exact fees.
 */
export function getMaxBuyableShares(
  cash: number,
  price: number,
  rules: MarketRules,
): number {
  if (cash <= 0 || price <= 0) return 0;
  const maxLots = Math.floor(cash / (price * rules.lotSize));
  if (maxLots <= 0) return 0;

  // Binary search down from maxLots to account for commission + transfer fees
  let lo = 0;
  let hi = maxLots;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const shares = mid * rules.lotSize;
    const fees = calculateFees('BUY', price, shares, rules);
    if (shares * price + fees.totalFee <= cash + 1e-6) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo * rules.lotSize;
}

export interface RiskEstimate {
  positionAmount: number;
  positionWeightPct: number;
  estimatedFee: number;
  riskAmount: number | null;
  riskOfEquityPct: number | null;
  stopLossDropPct: number | null;
}

export function estimateOrderRisk(
  totalEquity: number,
  price: number,
  shares: number,
  stopLossPrice: number | null,
  rules: MarketRules,
): RiskEstimate {
  const positionAmount = round2(price * shares);
  const fees = calculateFees('BUY', price, shares, rules);
  const positionWeightPct =
    totalEquity > 0 ? round2((positionAmount / totalEquity) * 100) : 0;

  if (
    stopLossPrice !== null &&
    stopLossPrice > 0 &&
    stopLossPrice < price &&
    shares > 0
  ) {
    const sellFees = calculateFees('SELL', stopLossPrice, shares, rules);
    const riskAmount = round2(
      (price - stopLossPrice) * shares + fees.totalFee + sellFees.totalFee,
    );
    const riskOfEquityPct =
      totalEquity > 0 ? round2((riskAmount / totalEquity) * 100) : 0;
    const stopLossDropPct = round2(((price - stopLossPrice) / price) * 100);
    return {
      positionAmount,
      positionWeightPct,
      estimatedFee: fees.totalFee,
      riskAmount,
      riskOfEquityPct,
      stopLossDropPct,
    };
  }

  return {
    positionAmount,
    positionWeightPct,
    estimatedFee: fees.totalFee,
    riskAmount: null,
    riskOfEquityPct: null,
    stopLossDropPct: null,
  };
}

/**
 * Precomputes benchmark comparison series (Buy & Hold, DCA, MA5/20) for the entire playable window.
 */
export interface ComparisonSeries {
  benchmark: number[]; // indexed by candle index
  dca: number[];
  maCross: number[];
}

export function precomputeComparisonSeries(
  candles: Candle[],
  warmUpBars: number,
  initialCash: number,
  rules: MarketRules,
  dcaInterval = 5,
): ComparisonSeries {
  const n = candles.length;
  const benchmark = new Array<number>(n).fill(initialCash);
  const dca = new Array<number>(n).fill(initialCash);
  const maCross = new Array<number>(n).fill(initialCash);

  if (n === 0 || warmUpBars >= n) {
    return { benchmark, dca, maCross };
  }

  // 1. Buy & Hold from warmUpBars
  const startPrice = candles[warmUpBars].close;
  const bhShares = getMaxBuyableShares(initialCash, startPrice, rules);
  const bhFee = calculateFees('BUY', startPrice, bhShares, rules).totalFee;
  const bhCash = round2(initialCash - bhShares * startPrice - bhFee);
  for (let i = warmUpBars; i < n; i++) {
    benchmark[i] = round2(bhCash + bhShares * candles[i].close);
  }

  // 2. DCA: split initialCash into equal tranches every `dcaInterval` bars
  const playableCount = n - warmUpBars;
  const numTranches = Math.max(1, Math.ceil(playableCount / dcaInterval));
  const trancheBudget = initialCash / numTranches;
  let dcaCash = initialCash;
  let dcaShares = 0;
  for (let i = warmUpBars; i < n; i++) {
    const offset = i - warmUpBars;
    if (offset % dcaInterval === 0 && dcaCash > 0) {
      const budget = Math.min(dcaCash, trancheBudget);
      const buyShares = getMaxBuyableShares(budget, candles[i].close, rules);
      if (buyShares > 0) {
        const fee = calculateFees('BUY', candles[i].close, buyShares, rules).totalFee;
        dcaCash = round2(dcaCash - buyShares * candles[i].close - fee);
        dcaShares += buyShares;
      }
    }
    dca[i] = round2(dcaCash + dcaShares * candles[i].close);
  }

  // 3. Simple MA5 / MA20 Trend Following Strategy
  let maCash = initialCash;
  let maShares = 0;
  let maLocked = 0;
  for (let i = warmUpBars; i < n; i++) {
    maLocked = 0;
    const price = candles[i].close;
    const prevClose = i > 0 ? candles[i - 1].close : null;

    if (i >= 20) {
      let sum5 = 0;
      let sum20 = 0;
      for (let j = i - 4; j <= i; j++) sum5 += candles[j].close;
      for (let j = i - 19; j <= i; j++) sum20 += candles[j].close;
      const ma5 = sum5 / 5;
      const ma20 = sum20 / 20;

      if (ma5 > ma20 && maShares === 0 && !isSealedLimitUp(candles[i], prevClose, rules)) {
        const buyShares = getMaxBuyableShares(maCash, price, rules);
        if (buyShares > 0) {
          const fee = calculateFees('BUY', price, buyShares, rules).totalFee;
          maCash = round2(maCash - buyShares * price - fee);
          maShares += buyShares;
          maLocked = rules.tPlusOne ? buyShares : 0;
        }
      } else if (
        ma5 < ma20 &&
        maShares - maLocked > 0 &&
        !isSealedLimitDown(candles[i], prevClose, rules)
      ) {
        const sellQty = maShares - maLocked;
        const fee = calculateFees('SELL', price, sellQty, rules).totalFee;
        maCash = round2(maCash + sellQty * price - fee);
        maShares -= sellQty;
      }
    }
    maCross[i] = round2(maCash + maShares * price);
  }

  return { benchmark, dca, maCross };
}

export function createInitialPortfolio(
  initialCash: number,
  startCandle: Candle,
  startBarIndex: number,
  comp: ComparisonSeries,
): PortfolioState {
  return {
    initialCash,
    cash: round2(initialCash),
    shares: 0,
    avgCost: 0,
    lockedShares: 0,
    positionOpenBarIndex: null,
    stopLossPrice: null,
    peakEquity: round2(initialCash),
    trades: [],
    equityCurve: [
      {
        barIndex: startBarIndex,
        time: startCandle.time,
        close: startCandle.close,
        cash: round2(initialCash),
        marketValue: 0,
        equity: round2(initialCash),
        benchmarkEquity: comp.benchmark[startBarIndex] ?? initialCash,
        dcaEquity: comp.dca[startBarIndex] ?? initialCash,
        maEquity: comp.maCross[startBarIndex] ?? initialCash,
        drawdownPct: 0,
      },
    ],
    lastStopLossEvent: null,
  };
}

export function getSellableShares(state: PortfolioState, rules: MarketRules): number {
  if (!rules.tPlusOne) return state.shares;
  return Math.max(0, state.shares - state.lockedShares);
}

export function getTotalEquity(state: PortfolioState, price: number): number {
  return round2(state.cash + state.shares * price);
}

export type OrderResult =
  | { ok: true; state: PortfolioState; trade: TradeRecord }
  | { ok: false; error: string };

export function executeOrder(
  state: PortfolioState,
  req: OrderRequest,
  candle: Candle,
  prevCandle: Candle | null,
  barIndex: number,
  rules: MarketRules,
): OrderResult {
  const price = candle.close;
  const prevClose = prevCandle ? prevCandle.close : null;

  if (!Number.isInteger(req.shares) || req.shares <= 0) {
    return { ok: false, error: '股数必须是正整数。' };
  }

  if (req.side === 'BUY') {
    if (isSealedLimitUp(candle, prevClose, rules)) {
      return {
        ok: false,
        error: '当前封涨停板（A股涨停不可市价买入），请等待次日开板再操作。',
      };
    }
    if (req.shares % rules.lotSize !== 0) {
      return {
        ok: false,
        error: `A股买入数量必须是 ${rules.lotSize} 股（1手）的整数倍。`,
      };
    }
    const gross = round2(price * req.shares);
    const fees = calculateFees('BUY', price, req.shares, rules);
    const totalCost = round2(gross + fees.totalFee);
    if (totalCost > state.cash + 1e-6) {
      return {
        ok: false,
        error: `可用资金不足：需要 ${rules.currencySymbol}${totalCost.toFixed(2)}（含费用 ${fees.totalFee.toFixed(2)}），当前可用 ${rules.currencySymbol}${state.cash.toFixed(2)}。`,
      };
    }

    const newShares = state.shares + req.shares;
    const prevCostTotal = state.shares * state.avgCost;
    // Keep high precision on per-share avgCost so realized PnL reconciles to the exact cent
    const newAvgCost = Number(((prevCostTotal + totalCost) / newShares).toFixed(6));
    const newCash = round2(state.cash - totalCost);
    const newLocked = rules.tPlusOne
      ? state.lockedShares + req.shares
      : 0;

    const trade: TradeRecord = {
      id: `T-${state.trades.length + 1}`,
      barIndex,
      time: candle.time,
      side: 'BUY',
      price,
      shares: req.shares,
      grossAmount: gross,
      fees,
      netCashFlow: -totalCost,
      realizedPnl: null,
      realizedPnlPct: null,
      holdBars: null,
      stopLossPrice: req.stopLossPrice ?? state.stopLossPrice,
      note: req.note,
    };

    const nextStopLoss =
      req.stopLossPrice !== undefined ? req.stopLossPrice : state.stopLossPrice;

    const nextState: PortfolioState = {
      ...state,
      cash: newCash,
      shares: newShares,
      avgCost: newAvgCost,
      lockedShares: newLocked,
      positionOpenBarIndex:
        state.shares === 0 ? barIndex : state.positionOpenBarIndex,
      stopLossPrice: nextStopLoss,
      trades: [...state.trades, trade],
      lastStopLossEvent: null,
    };

    // Update current bar's equity snapshot so chart/metrics reflect fee deduction immediately
    const updatedEquityCurve = [...nextState.equityCurve];
    const lastIdx = updatedEquityCurve.length - 1;
    if (lastIdx >= 0 && updatedEquityCurve[lastIdx].barIndex === barIndex) {
      const eq = getTotalEquity(nextState, price);
      const peak = Math.max(nextState.peakEquity, eq);
      updatedEquityCurve[lastIdx] = {
        ...updatedEquityCurve[lastIdx],
        cash: newCash,
        marketValue: round2(newShares * price),
        equity: eq,
        drawdownPct: peak > 0 ? round2(((eq - peak) / peak) * 100) : 0,
      };
      nextState.peakEquity = peak;
      nextState.equityCurve = updatedEquityCurve;
    }

    return { ok: true, state: nextState, trade };
  }

  // SELL
  if (isSealedLimitDown(candle, prevClose, rules)) {
    return {
      ok: false,
      error: '当前封跌停板（A股跌停流动性枯竭无法卖出），请等待开板。',
    };
  }

  const sellable = getSellableShares(state, rules);
  if (sellable <= 0) {
    if (state.shares > 0 && rules.tPlusOne) {
      return {
        ok: false,
        error: 'A股实行 T+1 制度：今日买入的筹码已被锁定，需等到下一个交易日才能卖出。',
      };
    }
    return { ok: false, error: '当前没有可卖出的持仓。' };
  }
  if (req.shares > sellable) {
    return {
      ok: false,
      error: `可卖股数不足：当前可卖 ${sellable} 股（含今日锁仓 ${state.lockedShares} 股）。`,
    };
  }
  if (req.shares % rules.lotSize !== 0 && req.shares !== sellable) {
    return {
      ok: false,
      error: `卖出数量需为 ${rules.lotSize} 股整数倍，或一次性清仓全部可卖股数。`,
    };
  }

  const gross = round2(price * req.shares);
  const fees = calculateFees('SELL', price, req.shares, rules);
  const netProceeds = round2(gross - fees.totalFee);
  const costBasis = round2(state.avgCost * req.shares);
  const realizedPnl = round2(netProceeds - costBasis);
  const realizedPnlPct =
    costBasis > 0 ? round2((realizedPnl / costBasis) * 100) : 0;
  const holdBars =
    state.positionOpenBarIndex !== null
      ? Math.max(0, barIndex - state.positionOpenBarIndex)
      : 0;

  const newShares = state.shares - req.shares;
  const newCash = round2(state.cash + netProceeds);

  const trade: TradeRecord = {
    id: `T-${state.trades.length + 1}`,
    barIndex,
    time: candle.time,
    side: 'SELL',
    price,
    shares: req.shares,
    grossAmount: gross,
    fees,
    netCashFlow: netProceeds,
    realizedPnl,
    realizedPnlPct,
    holdBars,
    note: req.note,
  };

  const nextState: PortfolioState = {
    ...state,
    cash: newCash,
    shares: newShares,
    avgCost: newShares === 0 ? 0 : state.avgCost,
    positionOpenBarIndex: newShares === 0 ? null : state.positionOpenBarIndex,
    stopLossPrice: newShares === 0 ? null : state.stopLossPrice,
    trades: [...state.trades, trade],
    lastStopLossEvent: null,
  };

  const updatedEquityCurve = [...nextState.equityCurve];
  const lastIdx = updatedEquityCurve.length - 1;
  if (lastIdx >= 0 && updatedEquityCurve[lastIdx].barIndex === barIndex) {
    const eq = getTotalEquity(nextState, price);
    const peak = Math.max(nextState.peakEquity, eq);
    updatedEquityCurve[lastIdx] = {
      ...updatedEquityCurve[lastIdx],
      cash: newCash,
      marketValue: round2(newShares * price),
      equity: eq,
      drawdownPct: peak > 0 ? round2(((eq - peak) / peak) * 100) : 0,
    };
    nextState.peakEquity = peak;
    nextState.equityCurve = updatedEquityCurve;
  }

  return { ok: true, state: nextState, trade };
}

/**
 * Advances simulation by 1 trading day:
 * 1. Unlocks T+1 shares.
 * 2. Checks automatic stop-loss trigger (handles gap-down realism & limit-down blocking).
 * 3. Appends equity curve snapshot.
 */
export function advanceDay(
  state: PortfolioState,
  nextCandle: Candle,
  prevCandle: Candle,
  nextBarIndex: number,
  rules: MarketRules,
  comp: ComparisonSeries,
): PortfolioState {
  // Unlock T+1 shares at the start of the new trading day
  let working: PortfolioState = {
    ...state,
    lockedShares: 0,
    lastStopLossEvent: null,
  };

  // Check stop-loss trigger if holding shares and stop-loss is set
  if (
    working.shares > 0 &&
    working.stopLossPrice !== null &&
    nextCandle.low <= working.stopLossPrice
  ) {
    // Realistic fill price: if market gaps below stop-loss at open, fills at open; otherwise at stopLossPrice
    const rawFill = Math.min(nextCandle.open, working.stopLossPrice);
    const fillPrice = round2(Math.max(nextCandle.low, rawFill));
    const { limitDown } = getLimitPrices(prevCandle.close, rules);
    const blockedByLimitDown =
      limitDown !== null &&
      nextCandle.open <= limitDown + 0.005 &&
      nextCandle.high <= limitDown + 0.005;

    if (blockedByLimitDown) {
      working.lastStopLossEvent = {
        barIndex: nextBarIndex,
        time: nextCandle.time,
        triggerPrice: working.stopLossPrice,
        fillPrice: nextCandle.close,
        shares: working.shares,
        pnl: 0,
        blockedByLimitDown: true,
      };
    } else {
      const qty = working.shares;
      const gross = round2(fillPrice * qty);
      const fees = calculateFees('SELL', fillPrice, qty, rules);
      const netProceeds = round2(gross - fees.totalFee);
      const costBasis = round2(working.avgCost * qty);
      const realizedPnl = round2(netProceeds - costBasis);
      const realizedPnlPct =
        costBasis > 0 ? round2((realizedPnl / costBasis) * 100) : 0;
      const holdBars =
        working.positionOpenBarIndex !== null
          ? Math.max(0, nextBarIndex - working.positionOpenBarIndex)
          : 0;

      const slTrade: TradeRecord = {
        id: `T-${working.trades.length + 1}`,
        barIndex: nextBarIndex,
        time: nextCandle.time,
        side: 'SELL',
        price: fillPrice,
        shares: qty,
        grossAmount: gross,
        fees,
        netCashFlow: netProceeds,
        realizedPnl,
        realizedPnlPct,
        holdBars,
        isStopLossAuto: true,
        stopLossPrice: working.stopLossPrice,
        note: `自动止损触发 (止损价 ${rules.currencySymbol}${working.stopLossPrice.toFixed(2)})`,
      };

      const slEvent: StopLossEvent = {
        barIndex: nextBarIndex,
        time: nextCandle.time,
        triggerPrice: working.stopLossPrice,
        fillPrice,
        shares: qty,
        pnl: realizedPnl,
      };

      working = {
        ...working,
        cash: round2(working.cash + netProceeds),
        shares: 0,
        avgCost: 0,
        positionOpenBarIndex: null,
        stopLossPrice: null,
        trades: [...working.trades, slTrade],
        lastStopLossEvent: slEvent,
      };
    }
  }

  const marketValue = round2(working.shares * nextCandle.close);
  const equity = round2(working.cash + marketValue);
  const peakEquity = Math.max(working.peakEquity, equity);
  const drawdownPct =
    peakEquity > 0 ? round2(((equity - peakEquity) / peakEquity) * 100) : 0;

  return {
    ...working,
    peakEquity,
    equityCurve: [
      ...working.equityCurve,
      {
        barIndex: nextBarIndex,
        time: nextCandle.time,
        close: nextCandle.close,
        cash: working.cash,
        marketValue,
        equity,
        benchmarkEquity: comp.benchmark[nextBarIndex] ?? working.initialCash,
        dcaEquity: comp.dca[nextBarIndex] ?? working.initialCash,
        maEquity: comp.maCross[nextBarIndex] ?? working.initialCash,
        drawdownPct,
      },
    ],
  };
}

function computeMaxDrawdown(series: number[]): number {
  let peak = series[0] ?? 0;
  let maxDd = 0;
  for (const val of series) {
    if (val > peak) peak = val;
    if (peak > 0) {
      const dd = ((val - peak) / peak) * 100;
      if (dd < maxDd) maxDd = dd;
    }
  }
  return round2(Math.abs(maxDd));
}

export function generateReviewReport(
  state: PortfolioState,
  totalPlayableBars: number,
): ReviewReport {
  const curve = state.equityCurve;
  const last = curve[curve.length - 1];
  const initial = state.initialCash;

  const finalEquity = last ? last.equity : initial;
  const finalBenchmark = last ? last.benchmarkEquity : initial;
  const finalDca = last ? last.dcaEquity : initial;
  const finalMa = last ? last.maEquity : initial;

  const totalReturnPct = round2(((finalEquity - initial) / initial) * 100);
  const benchmarkReturnPct = round2(((finalBenchmark - initial) / initial) * 100);
  const alphaPct = round2(totalReturnPct - benchmarkReturnPct);
  const dcaReturnPct = round2(((finalDca - initial) / initial) * 100);
  const maReturnPct = round2(((finalMa - initial) / initial) * 100);

  const maxDrawdownPct = computeMaxDrawdown(curve.map((p) => p.equity));
  const benchmarkMaxDrawdownPct = computeMaxDrawdown(
    curve.map((p) => p.benchmarkEquity),
  );

  const totalFees = round2(
    state.trades.reduce((sum, t) => sum + t.fees.totalFee, 0),
  );
  const feeDragPct = round2((totalFees / initial) * 100);

  const buys = state.trades.filter((t) => t.side === 'BUY');
  const sells = state.trades.filter((t) => t.side === 'SELL');
  const wins = sells.filter((t) => (t.realizedPnl ?? 0) > 0);
  const losses = sells.filter((t) => (t.realizedPnl ?? 0) < 0);

  const winRatePct =
    sells.length > 0 ? round2((wins.length / sells.length) * 100) : 0;

  const avgWinAmt =
    wins.length > 0
      ? wins.reduce((s, t) => s + (t.realizedPnl ?? 0), 0) / wins.length
      : 0;
  const avgLossAmt =
    losses.length > 0
      ? Math.abs(losses.reduce((s, t) => s + (t.realizedPnl ?? 0), 0)) /
        losses.length
      : 0;
  const payoffRatio =
    avgLossAmt > 0 ? round2(avgWinAmt / avgLossAmt) : wins.length > 0 ? 9.99 : null;

  const avgWinPct =
    wins.length > 0
      ? round2(
          wins.reduce((s, t) => s + (t.realizedPnlPct ?? 0), 0) / wins.length,
        )
      : 0;
  const avgLossPct =
    losses.length > 0
      ? round2(
          losses.reduce((s, t) => s + (t.realizedPnlPct ?? 0), 0) /
            losses.length,
        )
      : 0;

  const avgHoldBarsWin =
    wins.length > 0
      ? round2(wins.reduce((s, t) => s + (t.holdBars ?? 0), 0) / wins.length)
      : 0;
  const avgHoldBarsLoss =
    losses.length > 0
      ? round2(
          losses.reduce((s, t) => s + (t.holdBars ?? 0), 0) / losses.length,
        )
      : 0;

  // Behavioral habit diagnosis
  const habits: HabitDiagnosis[] = [];

  if (state.trades.length === 0) {
    habits.push({
      level: 'warn',
      title: '全程空仓观望',
      detail: '没有执行任何交易。在下跌行情空仓是高手，但在机会来临时完全不出手也会错过复利。',
    });
  } else {
    if (alphaPct >= 5) {
      habits.push({
        level: 'good',
        title: `跑赢“一直持有”基准 +${alphaPct.toFixed(1)}%`,
        detail: '你的择时或风控带来了显著的超额收益，说明操作产生了正向价值。',
      });
    } else if (alphaPct <= -5) {
      habits.push({
        level: 'bad',
        title: `跑输“一直持有”基准 ${alphaPct.toFixed(1)}%`,
        detail: '频繁操作反而降低了收益。复盘看看：是不是卖飞了主升浪，或者在下跌中反复接飞刀？',
      });
    }

    if (maxDrawdownPct <= 10) {
      habits.push({
        level: 'good',
        title: `风控优秀：最大回撤仅 ${maxDrawdownPct.toFixed(1)}%`,
        detail: '严格控制了本金回撤。记住：只要不出现大亏（>30%），你就永远留在牌桌上。',
      });
    } else if (maxDrawdownPct >= 22) {
      habits.push({
        level: 'bad',
        title: `回撤过大：最大回撤达 ${maxDrawdownPct.toFixed(1)}%`,
        detail: '单次大回撤极易击穿交易心态。下次建仓前，先用仓位与止损计算器把单笔风险限制在总资金 2% 以内。',
      });
    }

    if (
      wins.length > 0 &&
      losses.length > 0 &&
      avgHoldBarsLoss > avgHoldBarsWin * 1.8 &&
      avgHoldBarsLoss >= 4
    ) {
      habits.push({
        level: 'bad',
        title: '检测到“处置效应”：拿不住盈利，却死扛亏损',
        detail: `亏损单平均持仓 ${avgHoldBarsLoss} 天，远高于盈利单的 ${avgHoldBarsWin} 天。这是散户最常见的心理陷阱——应该“截断亏损，让利润奔跑”。`,
      });
    }

    if (payoffRatio !== null && payoffRatio >= 1.8) {
      habits.push({
        level: 'good',
        title: `盈亏比出色 (${payoffRatio.toFixed(2)} : 1)`,
        detail: '赚大亏小的结构比单纯追求高胜率重要得多，哪怕胜率只有 45% 也能长期稳定盈利。',
      });
    }

    if (state.trades.length > Math.max(16, totalPlayableBars * 0.45)) {
      habits.push({
        level: 'warn',
        title: `疑似过度交易（共 ${state.trades.length} 笔）`,
        detail: `频繁进出不仅放大情绪波动，还消耗了 ${feeDragPct.toFixed(2)}% 的本金在手续费与印花税上。`,
      });
    }

    const usedStopLoss = state.trades.some(
      (t) => t.isStopLossAuto || (t.side === 'BUY' && t.stopLossPrice),
    );
    if (usedStopLoss) {
      habits.push({
        level: 'good',
        title: '养成了设止损的好习惯',
        detail: '下单前明确“错在哪里离场”，是从赌徒走向交易员的分水岭。',
      });
    } else if (losses.length > 0) {
      habits.push({
        level: 'warn',
        title: '未使用自动止损保护',
        detail: '建议在买入时顺手设定止损价，防止单次黑天鹅或阴跌吞噬利润。',
      });
    }
  }

  // Composite grade
  let score = 60;
  score += Math.max(-25, Math.min(25, alphaPct * 0.9));
  score += Math.max(-20, Math.min(15, totalReturnPct * 0.5));
  if (maxDrawdownPct <= 10) score += 12;
  else if (maxDrawdownPct >= 25) score -= 18;
  if (payoffRatio !== null && payoffRatio >= 1.5) score += 8;

  let grade: ReviewReport['grade'] = 'C';
  let gradeComment = '具备基础意识，继续重点打磨仓位控制与止损纪律。';
  if (score >= 88) {
    grade = 'S';
    gradeComment = '纪律严明、攻守兼备！你在收益和回撤之间取得了极佳平衡。';
  } else if (score >= 76) {
    grade = 'A';
    gradeComment = '表现优秀！风控与节奏把握较好，可以挑战更高难度的震荡/熊市关卡。';
  } else if (score >= 64) {
    grade = 'B';
    gradeComment = '合格以上，但仍有优化空间——重点对比下方基准曲线与行为诊断。';
  } else if (score < 48) {
    grade = 'D';
    gradeComment = '交了一次昂贵的“模拟学费”——太好了，在模拟盘里犯错是零成本的！仔细看复盘诊断再来一局。';
  }

  return {
    totalReturnPct,
    benchmarkReturnPct,
    alphaPct,
    dcaReturnPct,
    maReturnPct,
    maxDrawdownPct,
    benchmarkMaxDrawdownPct,
    totalFees,
    feeDragPct,
    buyCount: buys.length,
    sellCount: sells.length,
    winRatePct,
    payoffRatio,
    avgWinPct,
    avgLossPct,
    avgHoldBarsWin,
    avgHoldBarsLoss,
    grade,
    gradeComment,
    habits,
  };
}

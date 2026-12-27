'use strict';

const MARKET_RULES = {
  CN_A: {
    type: 'CN_A',
    label: 'A股主板 (T+1 / ±10% / 100股)',
    currencySymbol: '¥',
    lotSize: 100,
    tPlusOne: true,
    priceLimitPct: 0.1,
    commissionRate: 0.00025,
    minCommission: 5,
    stampDutySellRate: 0.0005,
    transferFeeRate: 0.00001,
  },
  US_ETF: {
    type: 'US_ETF',
    label: '美股 / ETF (T+0 / 无涨跌停)',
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

function getMarketRules(type) {
  return MARKET_RULES[type] || MARKET_RULES.CN_A;
}

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function calculateFees(side, price, shares, rules) {
  const gross = price * shares;
  if (gross <= 0 || shares <= 0) {
    return { commission: 0, stampDuty: 0, transferFee: 0, totalFee: 0 };
  }
  const commission = round2(Math.max(rules.minCommission, gross * rules.commissionRate));
  const stampDuty = side === 'SELL' ? round2(gross * rules.stampDutySellRate) : 0;
  const transferFee = round2(gross * rules.transferFeeRate);
  return {
    commission,
    stampDuty,
    transferFee,
    totalFee: round2(commission + stampDuty + transferFee),
  };
}

function getLimitPrices(prevClose, rules) {
  if (!prevClose || !rules.priceLimitPct) return { limitUp: null, limitDown: null };
  return {
    limitUp: round2(prevClose * (1 + rules.priceLimitPct)),
    limitDown: round2(prevClose * (1 - rules.priceLimitPct)),
  };
}

function isSealedLimitUp(candle, prevClose, rules) {
  const { limitUp } = getLimitPrices(prevClose, rules);
  return limitUp !== null && candle.close >= limitUp - 0.005;
}

function isSealedLimitDown(candle, prevClose, rules) {
  const { limitDown } = getLimitPrices(prevClose, rules);
  return limitDown !== null && candle.close <= limitDown + 0.005;
}

function getMaxBuyableShares(cash, price, rules) {
  if (cash <= 0 || price <= 0) return 0;
  const maxLots = Math.floor(cash / (price * rules.lotSize));
  if (maxLots <= 0) return 0;
  let lo = 0;
  let hi = maxLots;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const shares = mid * rules.lotSize;
    const fee = calculateFees('BUY', price, shares, rules).totalFee;
    if (shares * price + fee <= cash + 1e-6) lo = mid;
    else hi = mid - 1;
  }
  return lo * rules.lotSize;
}

function estimateOrderRisk(totalEquity, price, shares, stopLossPrice, rules) {
  const positionAmount = round2(price * shares);
  const buyFee = calculateFees('BUY', price, shares, rules).totalFee;
  const positionWeightPct = totalEquity > 0 ? round2((positionAmount / totalEquity) * 100) : 0;
  if (stopLossPrice && stopLossPrice > 0 && stopLossPrice < price && shares > 0) {
    const sellFee = calculateFees('SELL', stopLossPrice, shares, rules).totalFee;
    const riskAmount = round2((price - stopLossPrice) * shares + buyFee + sellFee);
    return {
      positionAmount,
      positionWeightPct,
      riskAmount,
      riskOfEquityPct: totalEquity > 0 ? round2((riskAmount / totalEquity) * 100) : 0,
    };
  }
  return { positionAmount, positionWeightPct, riskAmount: null, riskOfEquityPct: null };
}

function precomputeComparisonSeries(candles, warmUpBars, initialCash, rules, dcaInterval = 5) {
  const n = candles.length;
  const benchmark = new Array(n).fill(initialCash);
  const dca = new Array(n).fill(initialCash);
  const maCross = new Array(n).fill(initialCash);
  if (n === 0 || warmUpBars >= n) return { benchmark, dca, maCross };

  // Buy & Hold
  const startPrice = candles[warmUpBars].close;
  const bhShares = getMaxBuyableShares(initialCash, startPrice, rules);
  const bhFee = calculateFees('BUY', startPrice, bhShares, rules).totalFee;
  const bhCash = round2(initialCash - bhShares * startPrice - bhFee);
  for (let i = warmUpBars; i < n; i++) {
    benchmark[i] = round2(bhCash + bhShares * candles[i].close);
  }

  // DCA
  const numTranches = Math.max(1, Math.ceil((n - warmUpBars) / dcaInterval));
  const trancheBudget = initialCash / numTranches;
  let dcaCash = initialCash;
  let dcaShares = 0;
  for (let i = warmUpBars; i < n; i++) {
    if ((i - warmUpBars) % dcaInterval === 0 && dcaCash > 0) {
      const sh = getMaxBuyableShares(Math.min(dcaCash, trancheBudget), candles[i].close, rules);
      if (sh > 0) {
        const fee = calculateFees('BUY', candles[i].close, sh, rules).totalFee;
        dcaCash = round2(dcaCash - sh * candles[i].close - fee);
        dcaShares += sh;
      }
    }
    dca[i] = round2(dcaCash + dcaShares * candles[i].close);
  }

  // MA5/MA20
  let maCash = initialCash;
  let maShares = 0;
  let maLocked = 0;
  for (let i = warmUpBars; i < n; i++) {
    maLocked = 0;
    const price = candles[i].close;
    const prevClose = i > 0 ? candles[i - 1].close : null;
    if (i >= 20) {
      let s5 = 0;
      let s20 = 0;
      for (let j = i - 4; j <= i; j++) s5 += candles[j].close;
      for (let j = i - 19; j <= i; j++) s20 += candles[j].close;
      if (s5 / 5 > s20 / 20 && maShares === 0 && !isSealedLimitUp(candles[i], prevClose, rules)) {
        const sh = getMaxBuyableShares(maCash, price, rules);
        if (sh > 0) {
          const fee = calculateFees('BUY', price, sh, rules).totalFee;
          maCash = round2(maCash - sh * price - fee);
          maShares += sh;
          maLocked = rules.tPlusOne ? sh : 0;
        }
      } else if (s5 / 5 < s20 / 20 && maShares - maLocked > 0 && !isSealedLimitDown(candles[i], prevClose, rules)) {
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

function createInitialPortfolio(initialCash, startCandle, startBarIndex, comp) {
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
        benchmarkEquity: comp.benchmark[startBarIndex] || initialCash,
        dcaEquity: comp.dca[startBarIndex] || initialCash,
        maEquity: comp.maCross[startBarIndex] || initialCash,
        drawdownPct: 0,
      },
    ],
    lastStopLossEvent: null,
  };
}

function getSellableShares(state, rules) {
  return rules.tPlusOne ? Math.max(0, state.shares - state.lockedShares) : state.shares;
}

function getTotalEquity(state, price) {
  return round2(state.cash + state.shares * price);
}

function executeOrder(state, req, candle, prevCandle, barIndex, rules) {
  const price = candle.close;
  const prevClose = prevCandle ? prevCandle.close : null;
  if (!Number.isInteger(req.shares) || req.shares <= 0) {
    return { ok: false, error: '股数必须是正整数。' };
  }

  if (req.side === 'BUY') {
    if (isSealedLimitUp(candle, prevClose, rules)) {
      return { ok: false, error: '当前封涨停板（A股涨停不可市价买入），请等待次日开板。' };
    }
    if (req.shares % rules.lotSize !== 0) {
      return { ok: false, error: `A股买入数量必须是 ${rules.lotSize} 股整数倍。` };
    }
    const gross = round2(price * req.shares);
    const fees = calculateFees('BUY', price, req.shares, rules);
    const totalCost = round2(gross + fees.totalFee);
    if (totalCost > state.cash + 1e-6) {
      return { ok: false, error: `可用资金不足，需要 ${rules.currencySymbol}${totalCost.toFixed(2)}。` };
    }
    const newShares = state.shares + req.shares;
    const newAvgCost = Number(((state.shares * state.avgCost + totalCost) / newShares).toFixed(6));
    const newCash = round2(state.cash - totalCost);
    const trade = {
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
      stopLossPrice: req.stopLossPrice !== undefined ? req.stopLossPrice : state.stopLossPrice,
    };
    const nextState = {
      ...state,
      cash: newCash,
      shares: newShares,
      avgCost: newAvgCost,
      lockedShares: rules.tPlusOne ? state.lockedShares + req.shares : 0,
      positionOpenBarIndex: state.shares === 0 ? barIndex : state.positionOpenBarIndex,
      stopLossPrice: req.stopLossPrice !== undefined ? req.stopLossPrice : state.stopLossPrice,
      trades: [...state.trades, trade],
      lastStopLossEvent: null,
    };
    const curve = [...nextState.equityCurve];
    const lastIdx = curve.length - 1;
    if (lastIdx >= 0 && curve[lastIdx].barIndex === barIndex) {
      const eq = getTotalEquity(nextState, price);
      const peak = Math.max(nextState.peakEquity, eq);
      curve[lastIdx] = { ...curve[lastIdx], cash: newCash, marketValue: round2(newShares * price), equity: eq, drawdownPct: peak > 0 ? round2(((eq - peak) / peak) * 100) : 0 };
      nextState.peakEquity = peak;
      nextState.equityCurve = curve;
    }
    return { ok: true, state: nextState, trade };
  }

  // SELL
  if (isSealedLimitDown(candle, prevClose, rules)) {
    return { ok: false, error: '当前封跌停板（盘口无买盘无法卖出），请等待开板。' };
  }
  const sellable = getSellableShares(state, rules);
  if (sellable <= 0) {
    return {
      ok: false,
      error: state.shares > 0 && rules.tPlusOne ? 'A股 T+1 制度：今日买入筹码已锁仓，明日可卖。' : '当前无持仓可卖。',
    };
  }
  if (req.shares > sellable) {
    return { ok: false, error: `可卖股数不足：当前可卖 ${sellable} 股。` };
  }
  const gross = round2(price * req.shares);
  const fees = calculateFees('SELL', price, req.shares, rules);
  const netProceeds = round2(gross - fees.totalFee);
  const costBasis = round2(state.avgCost * req.shares);
  const realizedPnl = round2(netProceeds - costBasis);
  const realizedPnlPct = costBasis > 0 ? round2((realizedPnl / costBasis) * 100) : 0;
  const holdBars = state.positionOpenBarIndex !== null ? Math.max(0, barIndex - state.positionOpenBarIndex) : 0;
  const newShares = state.shares - req.shares;
  const newCash = round2(state.cash + netProceeds);

  const trade = {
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
  };
  const nextState = {
    ...state,
    cash: newCash,
    shares: newShares,
    avgCost: newShares === 0 ? 0 : state.avgCost,
    positionOpenBarIndex: newShares === 0 ? null : state.positionOpenBarIndex,
    stopLossPrice: newShares === 0 ? null : state.stopLossPrice,
    trades: [...state.trades, trade],
    lastStopLossEvent: null,
  };
  const curve = [...nextState.equityCurve];
  const lastIdx = curve.length - 1;
  if (lastIdx >= 0 && curve[lastIdx].barIndex === barIndex) {
    const eq = getTotalEquity(nextState, price);
    const peak = Math.max(nextState.peakEquity, eq);
    curve[lastIdx] = { ...curve[lastIdx], cash: newCash, marketValue: round2(newShares * price), equity: eq, drawdownPct: peak > 0 ? round2(((eq - peak) / peak) * 100) : 0 };
    nextState.peakEquity = peak;
    nextState.equityCurve = curve;
  }
  return { ok: true, state: nextState, trade };
}

function advanceDay(state, nextCandle, prevCandle, nextBarIndex, rules, comp) {
  let working = { ...state, lockedShares: 0, lastStopLossEvent: null };
  if (working.shares > 0 && working.stopLossPrice !== null && nextCandle.low <= working.stopLossPrice) {
    const rawFill = Math.min(nextCandle.open, working.stopLossPrice);
    const fillPrice = round2(Math.max(nextCandle.low, rawFill));
    const { limitDown } = getLimitPrices(prevCandle.close, rules);
    const blocked = limitDown !== null && nextCandle.open <= limitDown + 0.005 && nextCandle.high <= limitDown + 0.005;
    if (blocked) {
      working.lastStopLossEvent = { barIndex: nextBarIndex, time: nextCandle.time, triggerPrice: working.stopLossPrice, fillPrice: nextCandle.close, shares: working.shares, pnl: 0, blockedByLimitDown: true };
    } else {
      const qty = working.shares;
      const gross = round2(fillPrice * qty);
      const fees = calculateFees('SELL', fillPrice, qty, rules);
      const netProceeds = round2(gross - fees.totalFee);
      const costBasis = round2(working.avgCost * qty);
      const realizedPnl = round2(netProceeds - costBasis);
      const realizedPnlPct = costBasis > 0 ? round2((realizedPnl / costBasis) * 100) : 0;
      const holdBars = working.positionOpenBarIndex !== null ? Math.max(0, nextBarIndex - working.positionOpenBarIndex) : 0;
      const slTrade = {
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
      };
      working = {
        ...working,
        cash: round2(working.cash + netProceeds),
        shares: 0,
        avgCost: 0,
        positionOpenBarIndex: null,
        stopLossPrice: null,
        trades: [...working.trades, slTrade],
        lastStopLossEvent: { barIndex: nextBarIndex, time: nextCandle.time, triggerPrice: working.stopLossPrice, fillPrice, shares: qty, pnl: realizedPnl },
      };
    }
  }

  const marketValue = round2(working.shares * nextCandle.close);
  const equity = round2(working.cash + marketValue);
  const peakEquity = Math.max(working.peakEquity, equity);
  const drawdownPct = peakEquity > 0 ? round2(((equity - peakEquity) / peakEquity) * 100) : 0;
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
        benchmarkEquity: comp.benchmark[nextBarIndex] || working.initialCash,
        dcaEquity: comp.dca[nextBarIndex] || working.initialCash,
        maEquity: comp.maCross[nextBarIndex] || working.initialCash,
        drawdownPct,
      },
    ],
  };
}

function computeMaxDrawdown(series) {
  let peak = series[0] || 0;
  let maxDd = 0;
  for (const v of series) {
    if (v > peak) peak = v;
    if (peak > 0) {
      const dd = ((v - peak) / peak) * 100;
      if (dd < maxDd) maxDd = dd;
    }
  }
  return round2(Math.abs(maxDd));
}

function generateReviewReport(state, totalPlayableBars) {
  const curve = state.equityCurve;
  const last = curve[curve.length - 1];
  const initial = state.initialCash;
  const finalEq = last ? last.equity : initial;
  const finalBh = last ? last.benchmarkEquity : initial;
  const finalDca = last ? last.dcaEquity : initial;
  const finalMa = last ? last.maEquity : initial;

  const totalReturnPct = round2(((finalEq - initial) / initial) * 100);
  const benchmarkReturnPct = round2(((finalBh - initial) / initial) * 100);
  const alphaPct = round2(totalReturnPct - benchmarkReturnPct);
  const dcaReturnPct = round2(((finalDca - initial) / initial) * 100);
  const maReturnPct = round2(((finalMa - initial) / initial) * 100);
  const maxDrawdownPct = computeMaxDrawdown(curve.map((p) => p.equity));
  const benchmarkMaxDrawdownPct = computeMaxDrawdown(curve.map((p) => p.benchmarkEquity));
  const totalFees = round2(state.trades.reduce((s, t) => s + t.fees.totalFee, 0));

  const buys = state.trades.filter((t) => t.side === 'BUY');
  const sells = state.trades.filter((t) => t.side === 'SELL');
  const wins = sells.filter((t) => (t.realizedPnl || 0) > 0);
  const losses = sells.filter((t) => (t.realizedPnl || 0) < 0);
  const winRatePct = sells.length > 0 ? round2((wins.length / sells.length) * 100) : 0;
  const avgWinAmt = wins.length > 0 ? wins.reduce((s, t) => s + (t.realizedPnl || 0), 0) / wins.length : 0;
  const avgLossAmt = losses.length > 0 ? Math.abs(losses.reduce((s, t) => s + (t.realizedPnl || 0), 0)) / losses.length : 0;
  const payoffRatio = avgLossAmt > 0 ? round2(avgWinAmt / avgLossAmt) : wins.length > 0 ? 9.99 : null;
  const avgHoldBarsWin = wins.length > 0 ? round2(wins.reduce((s, t) => s + (t.holdBars || 0), 0) / wins.length) : 0;
  const avgHoldBarsLoss = losses.length > 0 ? round2(losses.reduce((s, t) => s + (t.holdBars || 0), 0) / losses.length) : 0;

  const habits = [];
  if (state.trades.length === 0) {
    habits.push({ level: 'warn', title: '全程空仓观望', detail: '下跌趋势空仓是高手，但机会来临时也需敢于小仓试探。' });
  } else {
    if (alphaPct >= 5) habits.push({ level: 'good', title: `跑赢基准 +${alphaPct.toFixed(1)}%`, detail: '你的节奏或风控带来了显著超额收益。' });
    else if (alphaPct <= -5) habits.push({ level: 'bad', title: `跑输基准 ${alphaPct.toFixed(1)}%`, detail: '复盘看看是否频繁操作或逆势接飞刀。' });
    if (maxDrawdownPct <= 10) habits.push({ level: 'good', title: `风控优秀：最大回撤 ${maxDrawdownPct.toFixed(1)}%`, detail: '严格守住了本金安全线。' });
    else if (maxDrawdownPct >= 22) habits.push({ level: 'bad', title: `回撤过大：-${maxDrawdownPct.toFixed(1)}%`, detail: '下次下单前先用 2% 风控计算器控仓。' });
    if (wins.length > 0 && losses.length > 0 && avgHoldBarsLoss > avgHoldBarsWin * 1.8 && avgHoldBarsLoss >= 4) {
      habits.push({ level: 'bad', title: '检测到处置效应：拿不住盈利却死扛亏损', detail: `亏损持仓 ${avgHoldBarsLoss} 天 vs 盈利 ${avgHoldBarsWin} 天。` });
    }
    if (state.trades.length > Math.max(16, totalPlayableBars * 0.45)) {
      habits.push({ level: 'warn', title: `交易过于频繁 (${state.trades.length} 笔)`, detail: '减少情绪化进出，降低手续费磨损。' });
    }
  }

  let score = 60 + Math.max(-25, Math.min(25, alphaPct * 0.9)) + Math.max(-20, Math.min(15, totalReturnPct * 0.5));
  if (maxDrawdownPct <= 10) score += 12;
  else if (maxDrawdownPct >= 25) score -= 18;
  if (payoffRatio !== null && payoffRatio >= 1.5) score += 8;

  let grade = 'C';
  if (score >= 88) grade = 'S';
  else if (score >= 76) grade = 'A';
  else if (score >= 64) grade = 'B';
  else if (score < 48) grade = 'D';

  return {
    totalReturnPct,
    benchmarkReturnPct,
    alphaPct,
    dcaReturnPct,
    maReturnPct,
    maxDrawdownPct,
    benchmarkMaxDrawdownPct,
    totalFees,
    buyCount: buys.length,
    sellCount: sells.length,
    winRatePct,
    payoffRatio,
    avgHoldBarsWin,
    avgHoldBarsLoss,
    grade,
    habits,
  };
}

module.exports = {
  getMarketRules,
  round2,
  calculateFees,
  getLimitPrices,
  isSealedLimitUp,
  isSealedLimitDown,
  getMaxBuyableShares,
  estimateOrderRisk,
  precomputeComparisonSeries,
  createInitialPortfolio,
  getSellableShares,
  getTotalEquity,
  executeOrder,
  advanceDay,
  generateReviewReport,
};

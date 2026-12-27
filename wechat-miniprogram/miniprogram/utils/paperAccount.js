'use strict';

const { calculateFees, round2 } = require('./tradingEngine');

const FX_TO_CNY = { CN_A: 1, HK: 0.93, US: 7.25 };
const STORAGE_KEY = 'stockdojo_mp_paper_account_v1';

const DEFAULT_WATCHLIST = [
  'sh600519',
  'sz300750',
  'sh510300',
  'sz000001',
  'hk00700',
  'usAAPL.OQ',
  'usNVDA.OQ',
];

function getPaperRules(market, isEtf) {
  if (market === 'CN_A') {
    return {
      lotSize: 100,
      tPlusOne: true,
      commissionRate: 0.00025,
      minCommission: 5,
      stampDutySellRate: isEtf ? 0 : 0.0005,
      transferFeeRate: isEtf ? 0 : 0.00001,
    };
  }
  return {
    lotSize: 1,
    tPlusOne: false,
    commissionRate: 0.0003,
    minCommission: 0,
    stampDutySellRate: 0,
    transferFeeRate: 0,
  };
}

function createInitialPaperAccount(initialCashCny = 100000, watchlist = DEFAULT_WATCHLIST) {
  return {
    initialCashCny: round2(initialCashCny),
    cashCny: round2(initialCashCny),
    positions: {},
    pendingOrders: [],
    trades: [],
    watchlist: [...watchlist],
  };
}

function loadPaperAccount() {
  try {
    if (typeof wx !== 'undefined' && wx.getStorageSync) {
      const saved = wx.getStorageSync(STORAGE_KEY);
      if (saved && typeof saved === 'object' && typeof saved.cashCny === 'number') {
        return {
          ...createInitialPaperAccount(),
          ...saved,
          watchlist: Array.isArray(saved.watchlist) && saved.watchlist.length > 0 ? saved.watchlist : DEFAULT_WATCHLIST,
        };
      }
    }
  } catch {
    // ignore
  }
  return createInitialPaperAccount();
}

function savePaperAccount(state) {
  try {
    if (typeof wx !== 'undefined' && wx.setStorageSync) {
      wx.setStorageSync(STORAGE_KEY, state);
    }
  } catch {
    // ignore
  }
}

function getPaperSellableShares(pos, tradingDate) {
  if (!pos || pos.shares <= 0) return 0;
  if (pos.market !== 'CN_A') return pos.shares;
  return (pos.lots || []).filter((l) => l.buyDate < tradingDate).reduce((s, l) => s + l.shares, 0);
}

function getEffectiveFillPrice(side, quote) {
  if (side === 'BUY') return quote.asks && quote.asks[0] && quote.asks[0].price > 0 ? quote.asks[0].price : quote.price;
  return quote.bids && quote.bids[0] && quote.bids[0].price > 0 ? quote.bids[0].price : quote.price;
}

function isQuoteSealedLimitUp(quote) {
  if (quote.market !== 'CN_A' || !quote.limitUp) return false;
  return quote.price >= quote.limitUp - 0.005 && (!quote.asks || quote.asks.length === 0 || quote.asks[0].volumeLots <= 0);
}

function isQuoteSealedLimitDown(quote) {
  if (quote.market !== 'CN_A' || !quote.limitDown) return false;
  return quote.price <= quote.limitDown + 0.005 && (!quote.bids || quote.bids.length === 0 || quote.bids[0].volumeLots <= 0);
}

function getMaxPaperBuyShares(cashCny, quote, customPriceNative) {
  const rules = getPaperRules(quote.market, quote.isEtf);
  const pxNative = customPriceNative > 0 ? customPriceNative : getEffectiveFillPrice('BUY', quote);
  const pxCny = pxNative * (FX_TO_CNY[quote.market] || 1);
  if (cashCny <= 0 || pxCny <= 0) return 0;
  const maxLots = Math.floor(cashCny / (pxCny * rules.lotSize));
  let lo = 0;
  let hi = maxLots;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const sh = mid * rules.lotSize;
    const fee = calculateFees('BUY', pxCny, sh, rules).totalFee;
    if (sh * pxCny + fee <= cashCny + 1e-6) lo = mid;
    else hi = mid - 1;
  }
  return lo * rules.lotSize;
}

function executeImmediateFill(state, quote, side, shares, fillPxNative, orderType, stopLossPrice) {
  const rules = getPaperRules(quote.market, quote.isEtf);
  const fx = FX_TO_CNY[quote.market] || 1;
  const fillPxCny = fillPxNative * fx;
  if (!Number.isInteger(shares) || shares <= 0) return { ok: false, error: '股数必须是正整数。' };

  if (side === 'BUY') {
    if (isQuoteSealedLimitUp(quote)) return { ok: false, error: `${quote.name} 封涨停，无法买入。` };
    if (shares % rules.lotSize !== 0) return { ok: false, error: `买入股数需为 ${rules.lotSize} 股整数倍。` };
    const grossCny = round2(fillPxCny * shares);
    const fee = calculateFees('BUY', fillPxCny, shares, rules).totalFee;
    const totalCost = round2(grossCny + fee);
    if (totalCost > state.cashCny + 1e-6) return { ok: false, error: `虚拟资金不足，需 ¥${totalCost.toFixed(2)}。` };

    const prev = state.positions[quote.symbol];
    const newShares = (prev ? prev.shares : 0) + shares;
    const newAvgCny = Number((((prev ? prev.shares * prev.avgCostCny : 0) + totalCost) / newShares).toFixed(6));
    const nextPos = {
      symbol: quote.symbol,
      code: quote.code,
      name: quote.name,
      market: quote.market,
      isEtf: quote.isEtf,
      currencySymbol: quote.currencySymbol,
      shares: newShares,
      avgCostNative: Number((newAvgCny / fx).toFixed(4)),
      avgCostCny: newAvgCny,
      lots: [...(prev ? prev.lots : []), { buyDate: quote.tradingDate, shares, costPerShareCny: Number((totalCost / shares).toFixed(6)) }],
      stopLossPrice: stopLossPrice !== undefined ? stopLossPrice : prev ? prev.stopLossPrice : null,
    };
    const trade = {
      id: `PT-${Date.now()}-${state.trades.length + 1}`,
      symbol: quote.symbol,
      name: quote.name,
      currencySymbol: quote.currencySymbol,
      side: 'BUY',
      orderType,
      priceNative: fillPxNative,
      shares,
      grossCny,
      totalFeeCny: fee,
      realizedPnlCny: null,
      tradingDate: quote.tradingDate,
    };
    return {
      ok: true,
      state: { ...state, cashCny: round2(state.cashCny - totalCost), positions: { ...state.positions, [quote.symbol]: nextPos }, trades: [...state.trades, trade] },
      message: `已成交：买入 ${quote.name} ${shares}股 @ ${quote.currencySymbol}${fillPxNative.toFixed(quote.isEtf ? 3 : 2)}`,
    };
  }

  // SELL
  if (isQuoteSealedLimitDown(quote)) return { ok: false, error: `${quote.name} 封跌停，无法卖出。` };
  const pos = state.positions[quote.symbol];
  if (!pos || pos.shares <= 0) return { ok: false, error: `未持有 ${quote.name}。` };
  const sellable = getPaperSellableShares(pos, quote.tradingDate);
  if (sellable <= 0) return { ok: false, error: `A股 T+1：今日买入的 ${pos.shares} 股锁仓中，次交易日解锁。` };
  if (shares > sellable) return { ok: false, error: `当前可卖 ${sellable} 股。` };

  const grossCny = round2(fillPxCny * shares);
  const fee = calculateFees('SELL', fillPxCny, shares, rules).totalFee;
  const netProceeds = round2(grossCny - fee);
  const realizedPnlCny = round2(netProceeds - round2(pos.avgCostCny * shares));

  let rem = shares;
  const remLots = [];
  for (const lot of pos.lots) {
    const eligible = pos.market !== 'CN_A' || lot.buyDate < quote.tradingDate;
    if (eligible && rem > 0) {
      if (lot.shares <= rem) rem -= lot.shares;
      else {
        remLots.push({ ...lot, shares: lot.shares - rem });
        rem = 0;
      }
    } else remLots.push(lot);
  }
  const newShares = pos.shares - shares;
  const nextPositions = { ...state.positions };
  if (newShares <= 0) delete nextPositions[quote.symbol];
  else nextPositions[quote.symbol] = { ...pos, shares: newShares, lots: remLots };

  const trade = {
    id: `PT-${Date.now()}-${state.trades.length + 1}`,
    symbol: quote.symbol,
    name: quote.name,
    currencySymbol: quote.currencySymbol,
    side: 'SELL',
    orderType,
    priceNative: fillPxNative,
    shares,
    grossCny,
    totalFeeCny: fee,
    realizedPnlCny,
    tradingDate: quote.tradingDate,
  };
  return {
    ok: true,
    state: { ...state, cashCny: round2(state.cashCny + netProceeds), positions: nextPositions, trades: [...state.trades, trade] },
    message: `已成交：卖出 ${quote.name} ${shares}股（盈亏 ${realizedPnlCny >= 0 ? '+' : ''}¥${realizedPnlCny.toFixed(1)}）`,
  };
}

function placePaperOrder(state, quote, req) {
  const fillPx = getEffectiveFillPrice(req.side, quote);
  if (req.orderType === 'MARKET') {
    return executeImmediateFill(state, quote, req.side, req.shares, fillPx, 'MARKET', req.stopLossPrice);
  }
  const lp = Number(req.limitPrice);
  if (!Number.isFinite(lp) || lp <= 0) return { ok: false, error: '请输入有效限价。' };
  if ((req.side === 'BUY' && lp >= fillPx) || (req.side === 'SELL' && lp <= fillPx)) {
    return executeImmediateFill(state, quote, req.side, req.shares, fillPx, 'LIMIT', req.stopLossPrice);
  }
  const order = {
    id: `PO-${Date.now()}-${state.pendingOrders.length + 1}`,
    symbol: quote.symbol,
    name: quote.name,
    side: req.side,
    shares: req.shares,
    limitPrice: round2(lp),
    stopLossPrice: req.stopLossPrice || null,
  };
  return {
    ok: true,
    state: { ...state, pendingOrders: [...state.pendingOrders, order] },
    message: `已挂单：${req.side === 'BUY' ? '限价买' : '限价卖'} ${quote.name} ${req.shares}股 @ ${order.limitPrice}`,
  };
}

function processLiveQuotesTick(state, quotesMap) {
  let working = state;
  const remaining = [];
  for (const o of working.pendingOrders) {
    const q = quotesMap[o.symbol];
    if (!q || q.price <= 0) {
      remaining.push(o);
      continue;
    }
    const px = getEffectiveFillPrice(o.side, q);
    const hit = (o.side === 'BUY' && px <= o.limitPrice) || (o.side === 'SELL' && px >= o.limitPrice);
    if (hit) {
      const res = executeImmediateFill(working, q, o.side, o.shares, px, 'LIMIT', o.stopLossPrice);
      if (res.ok) working = res.state;
      else remaining.push(o);
    } else remaining.push(o);
  }
  if (remaining.length !== working.pendingOrders.length) {
    working = { ...working, pendingOrders: remaining };
  }
  for (const pos of Object.values(working.positions)) {
    if (!pos.stopLossPrice) continue;
    const q = quotesMap[pos.symbol];
    if (q && q.price > 0 && q.price <= pos.stopLossPrice) {
      const sellable = getPaperSellableShares(pos, q.tradingDate);
      if (sellable > 0 && !isQuoteSealedLimitDown(q)) {
        const res = executeImmediateFill(working, q, 'SELL', sellable, getEffectiveFillPrice('SELL', q), 'STOP_LOSS', null);
        if (res.ok) working = res.state;
      }
    }
  }
  return working;
}

function computeSummary(state, quotesMap) {
  let mv = 0;
  for (const pos of Object.values(state.positions)) {
    const q = quotesMap[pos.symbol];
    const fx = FX_TO_CNY[pos.market] || 1;
    mv += (q && q.price > 0 ? q.price * fx : pos.avgCostCny) * pos.shares;
  }
  mv = round2(mv);
  const totalEquityCny = round2(state.cashCny + mv);
  const totalPnlCny = round2(totalEquityCny - state.initialCashCny);
  const totalReturnPct = state.initialCashCny > 0 ? round2((totalPnlCny / state.initialCashCny) * 100) : 0;
  return { totalEquityCny, marketValueCny: mv, cashCny: state.cashCny, totalPnlCny, totalReturnPct };
}

module.exports = {
  FX_TO_CNY,
  DEFAULT_WATCHLIST,
  getPaperRules,
  createInitialPaperAccount,
  loadPaperAccount,
  savePaperAccount,
  getPaperSellableShares,
  getEffectiveFillPrice,
  getMaxPaperBuyShares,
  placePaperOrder,
  processLiveQuotesTick,
  computeSummary,
};

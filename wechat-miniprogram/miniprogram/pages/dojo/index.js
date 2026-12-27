'use strict';

const { SCENARIOS } = require('../../utils/scenarios');
const engine = require('../../utils/tradingEngine');
const themeUtil = require('../../utils/theme');

Page({
  data: {
    rootClass: 'app-root',
    appearance: themeUtil.DEFAULT_APPEARANCE,
    scenarios: SCENARIOS,
    scenarioIdx: 0,
    scenarioTitle: '',
    scenarioReveal: '',
    hasNextScenario: true,
    currency: '¥',
    lotSize: 100,
    dayNum: 1,
    playableTotal: 60,
    isFinished: false,
    isPlaying: false,
    showMA: true,
    visibleCandles: [],
    currentPriceStr: '0.00',
    dailyChgPct: 0,
    dailyChgStr: '+0.00%',
    totalEquityStr: '100,000.00',
    totalReturnPct: 0,
    totalReturnStr: '+0.00%',
    bhReturnPct: 0,
    bhReturnStr: '+0.00%',
    cashStr: '100,000',
    shares: 0,
    avgCost: 0,
    avgCostStr: '0.00',
    stopLossPrice: null,
    drawdownStr: '0.00%',
    orderSide: 'BUY',
    orderShares: 1000,
    maxBuyShares: 0,
    sellableShares: 0,
    lockedShares: 0,
    slInput: '',
    riskWeightPct: 0,
    riskAmtStr: '',
    riskEquityPct: 0,
    riskDangerClass: 'text-muted',
    errorMsg: '',
    stopLossMsg: '',
    activeHint: null,
    trades: [],
    recentTrades: [],
    showReview: false,
    reviewReport: null,
  },

  onLoad() {
    this._scenarios = [...SCENARIOS];
    this._loadScenario(0);
  },

  onShow() {
    const app = getApp();
    const appearance = themeUtil.loadAppearance();
    if (app && app.globalData) {
      app.globalData.appearance = appearance;
      if (app.globalData.pendingBlindScenario) {
        const custom = app.globalData.pendingBlindScenario;
        app.globalData.pendingBlindScenario = null;
        this._scenarios = [...SCENARIOS, custom];
        this.setData({ scenarios: this._scenarios });
        this._loadScenario(this._scenarios.length - 1);
      }
    }
    this.setData({
      appearance,
      rootClass: themeUtil.buildRootClass(appearance),
    });
    themeUtil.applyNavBarTheme(appearance);
  },

  onUnload() {
    this._stopAutoPlay();
  },

  _stopAutoPlay() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
    if (this.data.isPlaying) this.setData({ isPlaying: false });
  },

  _loadScenario(idx) {
    this._stopAutoPlay();
    const sc = this._scenarios[idx] || this._scenarios[0];
    const rules = engine.getMarketRules(sc.marketRule);
    const comp = engine.precomputeComparisonSeries(sc.candles, sc.warmUpBars, sc.initialCash, rules, 5);
    this._scenarioIdx = idx;
    this._scenario = sc;
    this._rules = rules;
    this._comp = comp;
    this._barIndex = sc.warmUpBars;
    this._portfolio = engine.createInitialPortfolio(sc.initialCash, sc.candles[sc.warmUpBars], sc.warmUpBars, comp);

    const maxBuy = engine.getMaxBuyableShares(this._portfolio.cash, sc.candles[sc.warmUpBars].close, rules);
    const initShares = Math.floor(maxBuy / 4 / rules.lotSize) * rules.lotSize || maxBuy;
    this.setData({
      scenarioIdx: idx,
      orderSide: 'BUY',
      orderShares: initShares,
      slInput: '',
      errorMsg: '',
      showReview: false,
      reviewReport: null,
    });
    this._syncView();
  },

  _syncView() {
    const sc = this._scenario;
    const rules = this._rules;
    const st = this._portfolio;
    const idx = this._barIndex;
    const lastIdx = sc.candles.length - 1;
    const cur = sc.candles[idx];
    const prev = idx > 0 ? sc.candles[idx - 1] : null;
    const dailyChgPct = prev ? engine.round2(((cur.close - prev.close) / prev.close) * 100) : 0;
    const eq = engine.getTotalEquity(st, cur.close);
    const retPct = engine.round2(((eq - st.initialCash) / st.initialCash) * 100);
    const lastPt = st.equityCurve[st.equityCurve.length - 1];
    const bhPct = lastPt ? engine.round2(((lastPt.benchmarkEquity - st.initialCash) / st.initialCash) * 100) : 0;

    const offset = idx - sc.warmUpBars;
    const eligibleHints = (sc.hints || []).filter((h) => h.offsetBar <= offset);
    const activeHint = eligibleHints.length > 0 ? eligibleHints[eligibleHints.length - 1] : null;

    let stopLossMsg = '';
    if (st.lastStopLossEvent) {
      stopLossMsg = st.lastStopLossEvent.blockedByLimitDown
        ? '一字跌停板流动性枯竭！自动止损单未能成交！'
        : `自动止损已触发：@${rules.currencySymbol}${st.lastStopLossEvent.fillPrice.toFixed(2)} 卖出 ${st.lastStopLossEvent.shares} 股 (盈亏 ${st.lastStopLossEvent.pnl >= 0 ? '+' : ''}${st.lastStopLossEvent.pnl.toFixed(0)})`;
    }

    const recentTrades = [...st.trades]
      .reverse()
      .slice(0, 8)
      .map((t) => ({
        ...t,
        priceStr: `${rules.currencySymbol}${t.price.toFixed(2)}`,
        pnlStr: t.realizedPnl !== null ? `${t.realizedPnl >= 0 ? '+' : ''}${rules.currencySymbol}${t.realizedPnl.toFixed(0)}` : '',
        pnlPositive: (t.realizedPnl || 0) >= 0,
      }));

    this.setData(
      {
        scenarioTitle: sc.title,
        scenarioReveal: sc.realNameReveal,
        hasNextScenario: this._scenarioIdx < this._scenarios.length - 1,
        currency: rules.currencySymbol,
        lotSize: rules.lotSize,
        dayNum: offset + 1,
        playableTotal: lastIdx - sc.warmUpBars + 1,
        isFinished: idx >= lastIdx,
        visibleCandles: sc.candles.slice(0, idx + 1),
        currentPriceStr: cur.close.toFixed(2),
        dailyChgPct,
        dailyChgStr: `${dailyChgPct >= 0 ? '+' : ''}${dailyChgPct.toFixed(2)}%`,
        totalEquityStr: eq.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
        totalReturnPct: retPct,
        totalReturnStr: `${retPct >= 0 ? '+' : ''}${retPct.toFixed(2)}%`,
        bhReturnPct: bhPct,
        bhReturnStr: `${bhPct >= 0 ? '+' : ''}${bhPct.toFixed(2)}%`,
        cashStr: Math.round(st.cash).toLocaleString(),
        shares: st.shares,
        avgCost: st.avgCost,
        avgCostStr: st.avgCost.toFixed(2),
        stopLossPrice: st.stopLossPrice,
        drawdownStr: `${(lastPt ? lastPt.drawdownPct : 0).toFixed(2)}%`,
        maxBuyShares: engine.getMaxBuyableShares(st.cash, cur.close, rules),
        sellableShares: engine.getSellableShares(st, rules),
        lockedShares: st.lockedShares,
        activeHint,
        stopLossMsg,
        trades: st.trades,
        recentTrades,
      },
      () => this._updateRiskPreview(),
    );
  },

  _updateRiskPreview() {
    const cur = this._scenario.candles[this._barIndex];
    const eq = engine.getTotalEquity(this._portfolio, cur.close);
    const slNum = this.data.slInput ? Number(this.data.slInput) : null;
    const risk = engine.estimateOrderRisk(eq, cur.close, Number(this.data.orderShares) || 0, slNum, this._rules);
    let riskDangerClass = 'text-muted';
    if (risk.riskOfEquityPct !== null) {
      riskDangerClass = risk.riskOfEquityPct <= 2 ? 'text-down' : risk.riskOfEquityPct <= 5 ? 'text-warn' : 'text-up';
    }
    this.setData({
      riskWeightPct: risk.positionWeightPct,
      riskAmtStr: risk.riskAmount !== null ? risk.riskAmount.toFixed(0) : '',
      riskEquityPct: risk.riskOfEquityPct || 0,
      riskDangerClass,
    });
  },

  onSelectScenario(e) {
    this._loadScenario(Number(e.currentTarget.dataset.idx));
  },

  toggleMA() {
    this.setData({ showMA: !this.data.showMA });
  },

  stepOneDay() {
    const sc = this._scenario;
    const lastIdx = sc.candles.length - 1;
    if (this._barIndex >= lastIdx) {
      this._stopAutoPlay();
      return;
    }
    const nextIdx = this._barIndex + 1;
    this._portfolio = engine.advanceDay(this._portfolio, sc.candles[nextIdx], sc.candles[this._barIndex], nextIdx, this._rules, this._comp);
    this._barIndex = nextIdx;
    this.setData({ errorMsg: '' });
    this._syncView();
    if (nextIdx >= lastIdx) {
      this._stopAutoPlay();
      this.openReview();
    }
  },

  stepFiveDays() {
    this._stopAutoPlay();
    const sc = this._scenario;
    const lastIdx = sc.candles.length - 1;
    for (let i = 0; i < 5 && this._barIndex < lastIdx; i++) {
      const nextIdx = this._barIndex + 1;
      this._portfolio = engine.advanceDay(this._portfolio, sc.candles[nextIdx], sc.candles[this._barIndex], nextIdx, this._rules, this._comp);
      this._barIndex = nextIdx;
      if (this._portfolio.lastStopLossEvent) break;
    }
    this.setData({ errorMsg: '' });
    this._syncView();
    if (this._barIndex >= lastIdx) this.openReview();
  },

  toggleAutoPlay() {
    if (this.data.isPlaying) {
      this._stopAutoPlay();
    } else if (!this.data.isFinished) {
      this.setData({ isPlaying: true });
      this._timer = setInterval(() => this.stepOneDay(), 850);
    }
  },

  onReplay() {
    this._loadScenario(this._scenarioIdx);
  },

  onChangeSide(e) {
    const side = e.currentTarget.dataset.side;
    const qty = side === 'BUY' ? Math.floor(this.data.maxBuyShares / 4 / this._rules.lotSize) * this._rules.lotSize : this.data.sellableShares;
    this.setData({ orderSide: side, orderShares: qty, errorMsg: '' }, () => this._updateRiskPreview());
  },

  onSharesInput(e) {
    this.setData({ orderShares: Math.max(0, Math.floor(Number(e.detail.value) || 0)) }, () => this._updateRiskPreview());
  },

  onSlInput(e) {
    this.setData({ slInput: e.detail.value }, () => this._updateRiskPreview());
  },

  applyRatio(e) {
    const r = Number(e.currentTarget.dataset.r);
    const lot = this._rules.lotSize;
    if (this.data.orderSide === 'BUY') {
      const cur = this._scenario.candles[this._barIndex];
      const qty = r >= 1 ? this.data.maxBuyShares : engine.getMaxBuyableShares(this._portfolio.cash * r, cur.close, this._rules);
      this.setData({ orderShares: qty }, () => this._updateRiskPreview());
    } else {
      const s = this.data.sellableShares;
      const qty = r >= 1 ? s : Math.floor((s * r) / lot) * lot || s;
      this.setData({ orderShares: qty });
    }
  },

  applyStopPct(e) {
    const drop = Number(e.currentTarget.dataset.pct);
    const cur = this._scenario.candles[this._barIndex];
    this.setData({ slInput: engine.round2(cur.close * (1 - drop)).toFixed(2) }, () => this._updateRiskPreview());
  },

  moveSlBreakeven() {
    this._portfolio = { ...this._portfolio, stopLossPrice: engine.round2(this._portfolio.avgCost) };
    this._syncView();
  },

  moveSlTrail() {
    const cur = this._scenario.candles[this._barIndex];
    this._portfolio = { ...this._portfolio, stopLossPrice: engine.round2(cur.close * 0.94) };
    this._syncView();
  },

  clearSl() {
    this._portfolio = { ...this._portfolio, stopLossPrice: null };
    this._syncView();
  },

  onSubmitOrder() {
    if (this.data.isFinished) return;
    const sc = this._scenario;
    const cur = sc.candles[this._barIndex];
    const prev = this._barIndex > 0 ? sc.candles[this._barIndex - 1] : null;
    const sl = this.data.slInput ? Number(this.data.slInput) : undefined;
    const res = engine.executeOrder(
      this._portfolio,
      { side: this.data.orderSide, shares: Number(this.data.orderShares) || 0, stopLossPrice: sl && sl > 0 ? sl : undefined },
      cur,
      prev,
      this._barIndex,
      this._rules,
    );
    if (!res.ok) {
      this.setData({ errorMsg: res.error });
      return;
    }
    this._portfolio = res.state;
    this.setData({ errorMsg: '' });
    this._syncView();
  },

  openReview() {
    this._stopAutoPlay();
    const report = engine.generateReviewReport(this._portfolio, this.data.playableTotal);
    this.setData({ showReview: true, reviewReport: report });
  },

  closeReview() {
    this.setData({ showReview: false });
  },

  nextScenario() {
    if (this._scenarioIdx < this._scenarios.length - 1) {
      this._loadScenario(this._scenarioIdx + 1);
    }
  },

  copyReport() {
    const r = this.data.reviewReport;
    if (!r) return;
    const text = [
      `【StockDojo 小程序模拟盘复盘】${this._scenario.title}`,
      `评级：${r.grade} | 总收益：${r.totalReturnPct}% | 基准：${r.benchmarkReturnPct}% | 超额：${r.alphaPct}%`,
      `无脑定投：${r.dcaReturnPct}% | MA5/20：${r.maReturnPct}% | 最大回撤：-${r.maxDrawdownPct}%`,
      `买卖：${r.buyCount}买/${r.sellCount}卖 | 胜率：${r.winRatePct}% | 盈亏比：${r.payoffRatio || 'N/A'}`,
      `诊断：${r.habits.map((h) => h.title).join('；')}`,
    ].join('\n');
    wx.setClipboardData({ data: text });
  },
});

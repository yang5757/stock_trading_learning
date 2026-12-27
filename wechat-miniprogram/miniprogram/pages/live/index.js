'use strict';

const marketApi = require('../../utils/marketApi');
const paper = require('../../utils/paperAccount');
const { SECTORS, matchSectors } = require('../../utils/sectors');
const themeUtil = require('../../utils/theme');

function fmtVol(v) {
  if (v >= 1e8) return `${(v / 1e8).toFixed(2)}亿`;
  if (v >= 1e4) return `${(v / 1e4).toFixed(1)}万`;
  return String(Math.round(v || 0));
}

const SPAN_MAP = {
  day: [
    { label: '近3月', count: 65 },
    { label: '近1年', count: 250 },
    { label: '近3年', count: 730 },
    { label: '近5年', count: 1250 },
  ],
  week: [
    { label: '近1年', count: 52 },
    { label: '近3年', count: 156 },
    { label: '近5年', count: 260 },
    { label: '近10年', count: 520 },
  ],
  month: [
    { label: '近3年', count: 36 },
    { label: '近5年', count: 60 },
    { label: '近10年', count: 120 },
    { label: '近20年', count: 240 },
  ],
  m5: [
    { label: '120根', count: 120 },
    { label: '240根', count: 240 },
    { label: '320根', count: 320 },
  ],
  m15: [
    { label: '120根', count: 120 },
    { label: '240根', count: 240 },
    { label: '320根', count: 320 },
  ],
  m60: [
    { label: '120根', count: 120 },
    { label: '240根', count: 240 },
    { label: '320根', count: 320 },
  ],
};

Page({
  data: {
    rootClass: 'app-root',
    appearance: themeUtil.DEFAULT_APPEARANCE,
    sectors: SECTORS,
    activeSectorId: '',
    activeSector: null,
    activeSectorCards: [],
    searchQuery: '',
    matchedSectors: [],
    searchResults: [],
    selectedSymbol: 'sh600519',
    period: 'day',
    spanCount: 250,
    spanOptions: SPAN_MAP.day,
    periods: [
      { id: 'm5', label: '5分' },
      { id: 'm15', label: '15分' },
      { id: 'm60', label: '60分' },
      { id: 'day', label: '日K' },
      { id: 'week', label: '周K' },
      { id: 'month', label: '月K' },
    ],
    showMA: true,
    watchCards: [],
    quoteName: '加载中...',
    quotePriceStr: '--',
    quoteChgStr: '',
    quoteIsUp: true,
    quoteMeta: null,
    priceDecimals: 2,
    isTradingHours: false,
    lastSyncTime: '--:--',
    apiError: '',
    displayCandles: [],
    chartMarkers: [],
    posAvgCost: 0,
    posShares: 0,
    posStopLoss: 0,
    isCurrentEtf: false,
    loadingHoldings: false,
    etfHoldings: null,
    bids: [],
    asks: [],
    summary: { totalEquityStr: '100,000.00', returnStr: '+0.00%', pnlStr: '0', totalPnlCny: 0, cashStr: '100,000', mvStr: '0' },
    side: 'BUY',
    orderType: 'MARKET',
    shares: 100,
    limitPriceInput: '',
    maxBuyShares: 0,
    sellableShares: 0,
    feedbackOk: '',
    feedbackErr: '',
    bottomTab: 'pos',
    posList: [],
    pendingList: [],
    tradeList: [],
  },

  onLoad() {
    this._account = paper.loadPaperAccount();
    this._quotesMap = {};
    this._klineData = { symbol: '', period: 'day', candles: [] };
    this.setData({ selectedSymbol: this._account.watchlist[0] || 'sh600519' });
  },

  onShow() {
    const appearance = themeUtil.loadAppearance();
    this.setData({
      appearance,
      rootClass: themeUtil.buildRootClass(appearance),
    });
    themeUtil.applyNavBarTheme(appearance);
    this._refreshAll();
    this._startPolling();
  },

  onHide() {
    this._stopPolling();
  },

  onUnload() {
    this._stopPolling();
  },

  _startPolling() {
    this._stopPolling();
    // Poll every 5s during trading hours, 20s when closed, and never overlap in-flight requests
    this._pollTimer = setInterval(() => {
      if (this._quotesInFlight) return;
      if (!this.data.isTradingHours && this._lastPollTs && Date.now() - this._lastPollTs < 20000) return;
      this._fetchQuotes();
    }, 5000);
  },

  _stopPolling() {
    if (this._pollTimer) {
      clearInterval(this._pollTimer);
      this._pollTimer = null;
    }
  },

  _trackedSymbols() {
    const set = new Set([
      this.data.selectedSymbol,
      ...(this._account.watchlist || []),
      ...Object.keys(this._account.positions || {}),
      ...(this._account.pendingOrders || []).map((o) => o.symbol),
    ]);
    if (this.data.activeSector) {
      for (const c of this.data.activeSector.companies) set.add(c.symbol);
    }
    return Array.from(set).filter(Boolean);
  },

  async _refreshAll() {
    // Fetch K-line and batched quotes concurrently (now only 2 total requests instead of 20+!)
    await Promise.all([this._fetchKline(), this._fetchQuotes()]);
    this._maybeFetchEtfHoldings();
  },

  async _fetchQuotes() {
    if (this._quotesInFlight) return;
    this._quotesInFlight = true;
    try {
      const res = await marketApi.fetchQuotes(this._trackedSymbols());
      for (const q of res.quotes || []) {
        this._quotesMap[q.symbol] = q;
      }
      this._account = paper.processLiveQuotesTick(this._account, this._quotesMap);
      paper.savePaperAccount(this._account);
      this._lastPollTs = Date.now();
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const ss = String(now.getSeconds()).padStart(2, '0');
      this.setData({ lastSyncTime: `${hh}:${mm}:${ss}` });
      this._syncUI();
    } catch (e) {
      this.setData({ apiError: `行情刷新失败: ${e.message || ''}` });
    } finally {
      this._quotesInFlight = false;
    }
  },

  async _fetchKline() {
    const sym = this.data.selectedSymbol;
    const period = this.data.period;
    const count = this.data.spanCount || 250;
    try {
      const res = await marketApi.fetchKline(sym, period, count);
      if (this.data.selectedSymbol === sym && this.data.period === period && this.data.spanCount === count) {
        this._klineData = { symbol: sym, period, count, candles: res.candles || [] };
        this.setData({ apiError: '' });
        this._syncUI();
      }
    } catch (e) {
      this.setData({ apiError: `K线拉取失败: ${e.message || ''}` });
    }
  },

  async _maybeFetchEtfHoldings() {
    const sym = this.data.selectedSymbol;
    const q = this._quotesMap[sym];
    const isEtf = Boolean(
      q &&
        (q.isEtf ||
          String(q.name || '').toUpperCase().includes('ETF') ||
          ['QQQ', 'SPY', 'VOO'].includes(String(q.code || '').split('.')[0].toUpperCase())),
    );
    this.setData({ isCurrentEtf: isEtf });
    if (!isEtf) {
      this.setData({ etfHoldings: null, loadingHoldings: false });
      return;
    }
    this.setData({ loadingHoldings: true });
    try {
      const data = await marketApi.fetchEtfHoldings(sym);
      if (this.data.selectedSymbol === sym) {
        this.setData({ etfHoldings: data, loadingHoldings: false });
      }
    } catch {
      if (this.data.selectedSymbol === sym) {
        this.setData({ loadingHoldings: false });
      }
    }
  },

  _syncUI() {
    const sym = this.data.selectedSymbol;
    const q = this._quotesMap[sym];
    const acc = this._account;
    const pos = acc.positions[sym];
    const dec = q && q.isEtf ? 3 : 2;

    const watchCards = acc.watchlist.map((s) => {
      const item = this._quotesMap[s];
      const d = item && item.isEtf ? 3 : 2;
      const chg = item ? item.changePct : 0;
      return {
        symbol: s,
        name: item ? item.name : s,
        held: Boolean(acc.positions[s]),
        priceStr: item ? item.price.toFixed(d) : '--',
        chgStr: item ? `${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%` : '',
        isUp: chg >= 0,
      };
    });

    const activeSectorCards = this.data.activeSector
      ? this.data.activeSector.companies.map((c) => {
          const cq = this._quotesMap[c.symbol];
          const d = cq && cq.isEtf ? 3 : 2;
          const chg = cq ? cq.changePct : 0;
          return {
            ...c,
            priceStr: cq ? `${cq.currencySymbol}${cq.price.toFixed(d)}` : c.code,
            chgStr: cq ? `${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%` : '',
            isUp: chg >= 0,
          };
        })
      : [];

    const bids = q
      ? (q.bids || []).map((b) => ({
          ...b,
          priceStr: b.price.toFixed(dec),
          isUp: b.price >= q.prevClose,
        }))
      : [];
    const asks = q
      ? (q.asks || []).map((a) => ({
          ...a,
          priceStr: a.price.toFixed(dec),
          isUp: a.price >= q.prevClose,
        }))
      : [];

    const sum = paper.computeSummary(acc, this._quotesMap);
    const posList = Object.values(acc.positions).map((p) => {
      const pq = this._quotesMap[p.symbol];
      const fx = paper.FX_TO_CNY[p.market] || 1;
      const curPx = pq ? pq.price : p.avgCostNative;
      const pnl = Number(((curPx * fx - p.avgCostCny) * p.shares).toFixed(2));
      const pnlPct = p.avgCostCny > 0 ? Number((((curPx * fx - p.avgCostCny) / p.avgCostCny) * 100).toFixed(2)) : 0;
      const sellable = pq ? paper.getPaperSellableShares(p, pq.tradingDate) : p.shares;
      return {
        ...p,
        locked: Math.max(0, p.shares - sellable),
        avgCostStr: `${p.currencySymbol}${p.avgCostNative.toFixed(p.isEtf ? 3 : 2)}`,
        curPxStr: `${p.currencySymbol}${curPx.toFixed(p.isEtf ? 3 : 2)}`,
        pnl,
        pnlStr: `${pnl >= 0 ? '+' : ''}¥${pnl.toFixed(0)}`,
        pnlPctStr: `${pnlPct >= 0 ? '+' : ''}${pnlPct}%`,
      };
    });

    const tradeList = [...acc.trades]
      .reverse()
      .slice(0, 15)
      .map((t) => ({
        ...t,
        pnlPos: (t.realizedPnlCny || 0) >= 0,
        pnlStr: t.realizedPnlCny !== null ? `${t.realizedPnlCny >= 0 ? '+' : ''}¥${t.realizedPnlCny.toFixed(0)}` : `-¥${t.grossCny.toFixed(0)}`,
      }));

    const displayCandles =
      this._klineData.symbol === sym &&
      this._klineData.period === this.data.period &&
      this._klineData.count === this.data.spanCount
        ? this._klineData.candles
        : [];

    const chartMarkers =
      this.data.period === 'day'
        ? acc.trades
            .filter((t) => t.symbol === sym)
            .map((t) => ({ time: t.tradingDate, side: t.side, isStopLossAuto: t.orderType === 'STOP_LOSS' }))
        : [];

    this.setData({
      watchCards,
      activeSectorCards,
      quoteName: q ? q.name : sym,
      quotePriceStr: q ? `${q.currencySymbol}${q.price.toFixed(dec)}` : '--',
      quoteChgStr: q ? `${q.change >= 0 ? '+' : ''}${q.change.toFixed(dec)} (${q.changePct >= 0 ? '+' : ''}${q.changePct.toFixed(2)}%)` : '',
      quoteIsUp: q ? q.change >= 0 : true,
      quoteMeta: q
        ? {
            open: q.open.toFixed(dec),
            high: q.high.toFixed(dec),
            low: q.low.toFixed(dec),
            vol: fmtVol(q.volumeShares),
            limit: q.limitUp && q.limitDown ? `${q.limitDown.toFixed(dec)}/${q.limitUp.toFixed(dec)}` : '',
          }
        : null,
      priceDecimals: dec,
      isTradingHours: q ? q.isTradingHours : false,
      displayCandles,
      chartMarkers,
      posAvgCost: pos ? pos.avgCostNative : 0,
      posShares: pos ? pos.shares : 0,
      posStopLoss: pos && pos.stopLossPrice ? pos.stopLossPrice : 0,
      bids,
      asks,
      summary: {
        totalEquityStr: sum.totalEquityCny.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
        returnStr: `${sum.totalReturnPct >= 0 ? '+' : ''}${sum.totalReturnPct.toFixed(2)}%`,
        pnlStr: `${sum.totalPnlCny >= 0 ? '+' : ''}${sum.totalPnlCny.toFixed(0)}`,
        totalPnlCny: sum.totalPnlCny,
        cashStr: Math.round(sum.cashCny).toLocaleString(),
        mvStr: Math.round(sum.marketValueCny).toLocaleString(),
      },
      maxBuyShares: q ? paper.getMaxPaperBuyShares(acc.cashCny, q) : 0,
      sellableShares: q ? paper.getPaperSellableShares(pos, q.tradingDate) : 0,
      posList,
      pendingList: acc.pendingOrders,
      tradeList,
    });
  },

  manualRefresh() {
    this._refreshAll();
  },

  onSearchInput(e) {
    const val = e.detail.value || '';
    this.setData({ searchQuery: val, matchedSectors: matchSectors(val) });
    if (this._searchTimer) clearTimeout(this._searchTimer);
    if (!val.trim()) {
      this.setData({ searchResults: [] });
      return;
    }
    this._searchTimer = setTimeout(async () => {
      try {
        const res = await marketApi.searchMarket(val.trim());
        this.setData({ searchResults: res.items || [] });
      } catch {
        this.setData({ searchResults: [] });
      }
    }, 260);
  },

  toggleSector(e) {
    const id = e.currentTarget.dataset.id;
    if (this.data.activeSectorId === id) {
      this.setData({ activeSectorId: '', activeSector: null, activeSectorCards: [] });
      return;
    }
    const sec = SECTORS.find((s) => s.id === id) || null;
    this.setData({ activeSectorId: id, activeSector: sec }, () => this._fetchQuotes());
  },

  openSector(e) {
    const id = e.currentTarget.dataset.id;
    const sec = SECTORS.find((s) => s.id === id) || null;
    this.setData({ activeSectorId: id, activeSector: sec, searchQuery: '', matchedSectors: [], searchResults: [] }, () =>
      this._fetchQuotes(),
    );
  },

  closeSector() {
    this.setData({ activeSectorId: '', activeSector: null, activeSectorCards: [] });
  },

  addSectorToWatch() {
    const sec = this.data.activeSector;
    if (!sec) return;
    const list = [...this._account.watchlist];
    for (const c of sec.companies) {
      if (!list.includes(c.symbol)) list.push(c.symbol);
    }
    this._account = { ...this._account, watchlist: list };
    paper.savePaperAccount(this._account);
    this._fetchQuotes();
    wx.showToast({ title: '已加入自选', icon: 'success' });
  },

  onPickSymbol(e) {
    const sym = e.currentTarget.dataset.symbol;
    if (!sym) return;
    if (!this._account.watchlist.includes(sym)) {
      this._account = { ...this._account, watchlist: [sym, ...this._account.watchlist] };
      paper.savePaperAccount(this._account);
    }
    this.setData(
      {
        selectedSymbol: sym,
        searchQuery: '',
        matchedSectors: [],
        searchResults: [],
        feedbackOk: '',
        feedbackErr: '',
      },
      () => this._refreshAll(),
    );
  },

  onChangePeriod(e) {
    const p = e.currentTarget.dataset.p;
    const opts = SPAN_MAP[p] || SPAN_MAP.day;
    const defCount = (opts[1] || opts[0]).count;
    this.setData({ period: p, spanOptions: opts, spanCount: defCount }, () => this._fetchKline());
  },

  onChangeSpan(e) {
    const c = Number(e.currentTarget.dataset.count) || 250;
    this.setData({ spanCount: c }, () => this._fetchKline());
  },

  toggleMA() {
    this.setData({ showMA: !this.data.showMA });
  },

  onTapBookPrice(e) {
    const px = Number(e.currentTarget.dataset.px);
    if (px > 0) {
      this.setData({ orderType: 'LIMIT', limitPriceInput: px.toFixed(this.data.priceDecimals) });
    }
  },

  onChangeSide(e) {
    this.setData({ side: e.currentTarget.dataset.side, feedbackOk: '', feedbackErr: '' });
  },

  onChangeOrderType(e) {
    const ot = e.currentTarget.dataset.ot;
    const q = this._quotesMap[this.data.selectedSymbol];
    this.setData({
      orderType: ot,
      limitPriceInput: ot === 'LIMIT' && q ? q.price.toFixed(this.data.priceDecimals) : this.data.limitPriceInput,
    });
  },

  onLimitInput(e) {
    this.setData({ limitPriceInput: e.detail.value });
  },

  onSharesInput(e) {
    this.setData({ shares: Math.max(0, Math.floor(Number(e.detail.value) || 0)) });
  },

  applyRatio(e) {
    const r = Number(e.currentTarget.dataset.r);
    const q = this._quotesMap[this.data.selectedSymbol];
    if (!q) return;
    const lot = paper.getPaperRules(q.market, q.isEtf).lotSize;
    if (this.data.side === 'BUY') {
      const maxSh = this.data.maxBuyShares;
      const qty = r >= 1 ? maxSh : Math.floor((maxSh * r) / lot) * lot;
      this.setData({ shares: qty });
    } else {
      const s = this.data.sellableShares;
      const qty = r >= 1 ? s : Math.floor((s * r) / lot) * lot || s;
      this.setData({ shares: qty });
    }
  },

  onPlaceOrder() {
    const q = this._quotesMap[this.data.selectedSymbol];
    if (!q) return;
    const res = paper.placePaperOrder(this._account, q, {
      side: this.data.side,
      shares: Number(this.data.shares) || 0,
      orderType: this.data.orderType,
      limitPrice: this.data.orderType === 'LIMIT' ? Number(this.data.limitPriceInput) : undefined,
    });
    if (!res.ok) {
      this.setData({ feedbackErr: res.error, feedbackOk: '' });
      return;
    }
    this._account = res.state;
    paper.savePaperAccount(this._account);
    this.setData({ feedbackOk: res.message, feedbackErr: '' });
    this._syncUI();
  },

  onCancelOrder(e) {
    const id = e.currentTarget.dataset.id;
    this._account = {
      ...this._account,
      pendingOrders: this._account.pendingOrders.filter((o) => o.id !== id),
    };
    paper.savePaperAccount(this._account);
    this._syncUI();
  },

  onResetAccount() {
    wx.showModal({
      title: '重置虚拟资金',
      content: '确认将模拟账户重置为 ¥100,000 并清空当前实盘持仓吗？',
      success: (res) => {
        if (res.confirm) {
          this._account = paper.createInitialPaperAccount(100000, this._account.watchlist);
          paper.savePaperAccount(this._account);
          this.setData({ feedbackOk: '虚拟账户已重置为 ¥100,000', feedbackErr: '' });
          this._syncUI();
        }
      },
    });
  },

  onBottomTab(e) {
    this.setData({ bottomTab: e.currentTarget.dataset.t });
  },

  async onImportBlind() {
    const q = this._quotesMap[this.data.selectedSymbol];
    if (!q) return;
    wx.showLoading({ title: '载入历史K线...' });
    try {
      const res = await marketApi.fetchKline(q.symbol, 'day', 140);
      const candles = (res.candles || []).filter((c) => /^\d{4}-\d{2}-\d{2}$/.test(String(c.time)));
      if (candles.length < 60) {
        wx.showToast({ title: '历史K线不足60天', icon: 'none' });
        return;
      }
      const warmUpBars = Math.min(35, Math.floor(candles.length * 0.3));
      const customScenario = {
        id: `real-${q.symbol}-${Date.now()}`,
        codeAlias: `真实历史盲测 · ${q.market === 'CN_A' ? 'A股' : q.market}`,
        realNameReveal: `真实股票揭晓：${q.name} (${q.code})`,
        title: `盲测:${q.name}`,
        shortTitle: `真:${q.name.slice(0, 4)}`,
        difficulty: '实战',
        marketRule: q.market === 'CN_A' ? 'CN_A' : 'US_ETF',
        initialCash: 100000,
        warmUpBars,
        hints: [{ offsetBar: 0, title: '真实历史行情已载入', content: '100% 真实前复权日K线，按「下一交易日」逐日盲测！' }],
        candles,
      };
      const app = getApp();
      app.globalData.pendingBlindScenario = customScenario;
      wx.switchTab({ url: '/pages/dojo/index' });
    } catch {
      wx.showToast({ title: '历史K线拉取失败', icon: 'none' });
    } finally {
      wx.hideLoading();
    }
  },
});

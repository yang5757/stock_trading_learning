import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Compass,
  FlaskConical,
  Layers,
  Loader2,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  matchSectors,
  SECTORS,
  type SectorCompany,
  type SectorInfo,
} from '../data/sectors';
import type {
  EtfHoldingsResponse,
  KlinePeriod,
  LiveCandle,
  LiveQuote,
  SearchItem,
} from '../engine/liveTypes';
import {
  cancelPendingOrder,
  computePaperPortfolioSummary,
  createInitialPaperAccount,
  DEFAULT_WATCHLIST,
  FX_TO_CNY,
  getEffectiveFillPrice,
  getMaxPaperBuyShares,
  getPaperLockedShares,
  getPaperMarketRules,
  getPaperSellableShares,
  isQuoteSealedLimitDown,
  isQuoteSealedLimitUp,
  loadPaperAccount,
  placePaperOrder,
  processLiveQuotesTick,
  savePaperAccount,
  updatePaperStopLoss,
  type PaperAccountState,
} from '../engine/paperAccount';
import { round2 } from '../engine/tradingEngine';
import type { OrderSide, TradeRecord } from '../engine/types';
import type { ChartPalette } from '../theme/appearance';
import { CandlestickChart } from './CandlestickChart';

interface LivePaperTradingProps {
  cnColors: boolean;
  palette: ChartPalette;
  fontSizePx: number;
  onImportToBlindDojo: (quote: LiveQuote, dailyCandles: LiveCandle[]) => void;
}

function fmtCompact(n: number): string {
  if (n >= 1e8) return `${(n / 1e8).toFixed(2)}亿`;
  if (n >= 1e4) return `${(n / 1e4).toFixed(1)}万`;
  return n.toLocaleString();
}

interface SpanOption {
  label: string;
  count: number;
}

const SPAN_OPTIONS_BY_PERIOD: Record<KlinePeriod, SpanOption[]> = {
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

function getDefaultSpanCount(period: KlinePeriod): number {
  const opts = SPAN_OPTIONS_BY_PERIOD[period];
  return opts[1]?.count ?? opts[0].count;
}

export function LivePaperTrading({
  cnColors,
  palette,
  fontSizePx,
  onImportToBlindDojo,
}: LivePaperTradingProps) {
  const [account, setAccount] = useState<PaperAccountState>(() =>
    loadPaperAccount(),
  );
  const [selectedSymbol, setSelectedSymbol] = useState<string>(
    () => loadPaperAccount().watchlist[0] || DEFAULT_WATCHLIST[0],
  );
  const [period, setPeriod] = useState<KlinePeriod>('day');
  const [spanCount, setSpanCount] = useState<number>(() => getDefaultSpanCount('day'));
  const [showMA, setShowMA] = useState(true);
  const [showBoll, setShowBoll] = useState(false);

  const [quotesMap, setQuotesMap] = useState<Record<string, LiveQuote>>({});
  const [klineState, setKlineState] = useState<{
    symbol: string;
    period: KlinePeriod;
    count: number;
    candles: LiveCandle[];
  }>({ symbol: '', period: 'day', count: 250, candles: [] });
  const [loadingKline, setLoadingKline] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [lastSyncTime, setLastSyncTime] = useState<string>('--:--:--');
  const [autoRefresh, setAutoRefresh] = useState(true);

  // Search & Sector discovery state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeSectorId, setActiveSectorId] = useState<string | null>(null);
  const searchRef = useRef<HTMLDivElement | null>(null);

  const matchedSectors = useMemo(
    () => matchSectors(searchQuery),
    [searchQuery],
  );
  const activeSector: SectorInfo | null = useMemo(
    () => SECTORS.find((s) => s.id === activeSectorId) ?? null,
    [activeSectorId],
  );

  // Order entry state
  const [side, setSide] = useState<OrderSide>('BUY');
  const [orderType, setOrderType] = useState<'MARKET' | 'LIMIT'>('MARKET');
  const [shares, setShares] = useState<number>(100);
  const [limitPriceInput, setLimitPriceInput] = useState<string>('');
  const [slInput, setSlInput] = useState<string>('');
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Bottom portfolio tab & reset dialog
  const [bottomTab, setBottomTab] = useState<'positions' | 'pending' | 'trades'>(
    'positions',
  );
  const [showResetBox, setShowResetBox] = useState(false);
  const [resetCashInput, setResetCashInput] = useState('100000');
  const [importingDojo, setImportingDojo] = useState(false);

  // ETF Top-10 constituents state
  const [etfHoldings, setEtfHoldings] = useState<EtfHoldingsResponse | null>(
    null,
  );
  const [loadingHoldings, setLoadingHoldings] = useState(false);
  const [holdingsError, setHoldingsError] = useState<string | null>(null);

  // Persist account automatically
  useEffect(() => {
    savePaperAccount(account);
  }, [account]);

  // All symbols we need live quotes for (watchlist + held positions + pending orders + selected + opened sector)
  const trackedSymbols = useMemo(() => {
    const set = new Set<string>([
      selectedSymbol,
      ...account.watchlist,
      ...Object.keys(account.positions),
      ...account.pendingOrders.map((o) => o.symbol),
      ...(activeSector ? activeSector.companies.map((c) => c.symbol) : []),
    ]);
    return Array.from(set).filter(Boolean);
  }, [
    selectedSymbol,
    account.watchlist,
    account.positions,
    account.pendingOrders,
    activeSector,
  ]);

  const fetchAllQuotes = useCallback(async () => {
    if (trackedSymbols.length === 0) return;
    try {
      const res = await fetch(
        `/api/market/quotes?symbols=${encodeURIComponent(trackedSymbols.join(','))}`,
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        quotes?: LiveQuote[];
        error?: string;
      };
      if (data.error) throw new Error(data.error);
      const nextMap: Record<string, LiveQuote> = {};
      for (const q of data.quotes ?? []) {
        nextMap[q.symbol] = q;
      }
      setQuotesMap((prev) => ({ ...prev, ...nextMap }));
      setAccount((prev) => processLiveQuotesTick(prev, nextMap));
      setLastSyncTime(
        new Date().toLocaleTimeString('zh-CN', { hour12: false }),
      );
      setApiError(null);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : '行情刷新失败');
    }
  }, [trackedSymbols]);

  const fetchSelectedKline = useCallback(
    async (silent = false) => {
      if (!selectedSymbol) return;
      const reqSymbol = selectedSymbol;
      const reqPeriod = period;
      const reqCount = spanCount;
      if (!silent) {
        setLoadingKline(true);
        setKlineState((prev) =>
          prev.symbol === reqSymbol &&
          prev.period === reqPeriod &&
          prev.count === reqCount
            ? prev
            : { symbol: reqSymbol, period: reqPeriod, count: reqCount, candles: [] },
        );
      }
      try {
        const res = await fetch(
          `/api/market/kline?symbol=${encodeURIComponent(reqSymbol)}&period=${reqPeriod}&count=${reqCount}`,
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as {
          candles?: LiveCandle[];
          error?: string;
        };
        if (data.error) throw new Error(data.error);
        setKlineState({
          symbol: reqSymbol,
          period: reqPeriod,
          count: reqCount,
          candles: data.candles ?? [],
        });
        setApiError(null);
      } catch (err) {
        setApiError(err instanceof Error ? err.message : 'K线加载失败');
      } finally {
        if (!silent) setLoadingKline(false);
      }
    },
    [selectedSymbol, period, spanCount],
  );

  // Initial load + reload on symbol/period/span change
  useEffect(() => {
    void fetchAllQuotes();
    void fetchSelectedKline(false);
  }, [selectedSymbol, period, spanCount]);

  // 3-second real-time quote polling (+ 15s intraday kline refresh)
  useEffect(() => {
    if (!autoRefresh) return;
    const quoteTimer = window.setInterval(() => {
      void fetchAllQuotes();
    }, 3000);
    const klineTimer = window.setInterval(() => {
      void fetchSelectedKline(true);
    }, 15000);
    return () => {
      window.clearInterval(quoteTimer);
      window.clearInterval(klineTimer);
    };
  }, [autoRefresh, fetchAllQuotes, fetchSelectedKline]);

  // Fetch live quotes promptly whenever an explored sector opens
  useEffect(() => {
    if (activeSector) {
      void fetchAllQuotes();
    }
  }, [activeSectorId]);

  // Debounced stock search
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      return;
    }
    setSearchOpen(true);
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(
          `/api/market/search?q=${encodeURIComponent(q)}`,
        );
        const data = (await res.json()) as { items?: SearchItem[] };
        setSearchResults(data.items ?? []);
        setSearchOpen(true);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 240);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  // Close search dropdown on outside click
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const currentQuote = quotesMap[selectedSymbol] ?? null;
  const currentPos = account.positions[selectedSymbol];
  const isCurrentEtf = useMemo(() => {
    if (!currentQuote) return false;
    if (currentQuote.isEtf) return true;
    if (currentQuote.name.toUpperCase().includes('ETF')) return true;
    const core = currentQuote.code.split('.')[0].toUpperCase();
    return ['QQQ', 'SPY', 'VOO'].includes(core);
  }, [currentQuote]);

  // Fetch official ETF Top-10 constituent companies whenever an ETF is selected
  useEffect(() => {
    if (!isCurrentEtf || !selectedSymbol) {
      setEtfHoldings(null);
      setHoldingsError(null);
      setLoadingHoldings(false);
      return;
    }
    let cancelled = false;
    setLoadingHoldings(true);
    setHoldingsError(null);
    fetch(`/api/market/etf-holdings?symbol=${encodeURIComponent(selectedSymbol)}`)
      .then(async (res) => {
        const data = (await res.json()) as EtfHoldingsResponse & {
          error?: string;
        };
        if (!res.ok || data.error) {
          throw new Error(data.error || `HTTP ${res.status}`);
        }
        if (!cancelled) {
          setEtfHoldings(data);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setEtfHoldings(null);
          setHoldingsError(
            err instanceof Error ? err.message : '拉取 ETF 重仓成分股失败',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingHoldings(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isCurrentEtf, selectedSymbol]);
  const rules = currentQuote
    ? getPaperMarketRules(currentQuote.market, currentQuote.isEtf)
    : getPaperMarketRules('CN_A', false);
  const priceDecimals = currentQuote?.isEtf ? 3 : 2;

  // Reset sensible default shares when switching stock or side
  useEffect(() => {
    if (!currentQuote) return;
    const r = getPaperMarketRules(currentQuote.market, currentQuote.isEtf);
    if (side === 'BUY') {
      const maxSh = getMaxPaperBuyShares(account.cashCny, currentQuote);
      const quarter = Math.floor(maxSh / 4 / r.lotSize) * r.lotSize;
      setShares(quarter > 0 ? quarter : Math.min(maxSh, r.lotSize));
    } else {
      setShares(getPaperSellableShares(currentPos, currentQuote.tradingDate));
    }
    setLimitPriceInput(currentQuote.price.toFixed(currentQuote.isEtf ? 3 : 2));
    setFeedback(null);
  }, [selectedSymbol, side]);

  // Merge latest live quote into the rightmost daily candle ONLY when symbol & period match
  const displayCandles = useMemo(() => {
    if (
      klineState.symbol !== selectedSymbol ||
      klineState.period !== period ||
      klineState.count !== spanCount ||
      klineState.candles.length === 0
    ) {
      return [];
    }
    const base = klineState.candles;
    if (!currentQuote || currentQuote.price <= 0 || period !== 'day') {
      return base;
    }
    const copy = [...base];
    const last = copy[copy.length - 1];
    if (String(last.time) === currentQuote.tradingDate) {
      copy[copy.length - 1] = {
        ...last,
        open: currentQuote.open || last.open,
        high: Math.max(last.high, currentQuote.high || currentQuote.price),
        low: Math.min(last.low, currentQuote.low || currentQuote.price),
        close: currentQuote.price,
        volume: Math.max(last.volume, currentQuote.volumeShares),
      };
    }
    return copy;
  }, [klineState, selectedSymbol, currentQuote, period, spanCount]);

  // Convert paper trades for this symbol into CandlestickChart markers (daily view)
  const chartTradeMarkers = useMemo<TradeRecord[]>(() => {
    if (period !== 'day') return [];
    return account.trades
      .filter((t) => t.symbol === selectedSymbol)
      .map((t, i) => ({
        id: t.id,
        barIndex: i,
        time: t.tradingDate,
        side: t.side,
        price: t.priceNative,
        shares: t.shares,
        grossAmount: t.grossCny,
        fees: {
          commission: t.totalFeeCny,
          stampDuty: 0,
          transferFee: 0,
          totalFee: t.totalFeeCny,
        },
        netCashFlow: t.side === 'BUY' ? -t.grossCny : t.grossCny,
        realizedPnl: t.realizedPnlCny,
        realizedPnlPct: t.realizedPnlPct,
        holdBars: null,
        isStopLossAuto: t.orderType === 'STOP_LOSS',
      }));
  }, [account.trades, selectedSymbol, period]);

  const summary = useMemo(
    () => computePaperPortfolioSummary(account, quotesMap),
    [account, quotesMap],
  );

  const upText = cnColors ? 'text-rose-400' : 'text-emerald-400';
  const downText = cnColors ? 'text-emerald-400' : 'text-rose-400';

  const handleSelectSearch = (item: Pick<SearchItem, 'symbol'>) => {
    setSelectedSymbol(item.symbol);
    setAccount((prev) => ({
      ...prev,
      watchlist: prev.watchlist.includes(item.symbol)
        ? prev.watchlist
        : [item.symbol, ...prev.watchlist],
    }));
    setSearchQuery('');
    setSearchOpen(false);
  };

  const handleAddSectorToWatchlist = (sector: SectorInfo) => {
    setAccount((prev) => {
      const merged = [...prev.watchlist];
      for (const comp of sector.companies) {
        if (!merged.includes(comp.symbol)) {
          merged.push(comp.symbol);
        }
      }
      return { ...prev, watchlist: merged };
    });
    setFeedback({
      type: 'ok',
      text: `已将「${sector.name}」的 ${sector.companies.length} 只代表标的加入自选股`,
    });
  };

  const handleSelectSectorCompany = (comp: SectorCompany) => {
    handleSelectSearch({ symbol: comp.symbol });
  };

  const handleRemoveWatch = (sym: string) => {
    if (account.positions[sym]) return;
    setAccount((prev) => ({
      ...prev,
      watchlist: prev.watchlist.filter((s) => s !== sym),
    }));
    if (selectedSymbol === sym) {
      const next = account.watchlist.find((s) => s !== sym);
      if (next) setSelectedSymbol(next);
    }
  };

  const handleApplyRatio = (ratio: number) => {
    if (!currentQuote) return;
    const refPx =
      orderType === 'LIMIT' && Number(limitPriceInput) > 0
        ? Number(limitPriceInput)
        : undefined;
    if (side === 'BUY') {
      const maxSh = getMaxPaperBuyShares(account.cashCny, currentQuote, refPx);
      if (ratio >= 1) {
        setShares(maxSh);
      } else {
        const qty =
          Math.floor((maxSh * ratio) / rules.lotSize) * rules.lotSize;
        setShares(qty);
      }
    } else {
      const sellable = getPaperSellableShares(
        currentPos,
        currentQuote.tradingDate,
      );
      if (ratio >= 1) {
        setShares(sellable);
      } else {
        const qty =
          Math.floor((sellable * ratio) / rules.lotSize) * rules.lotSize;
        setShares(qty > 0 ? qty : sellable);
      }
    }
  };

  const handlePlaceOrder = () => {
    if (!currentQuote) return;
    const parsedLimit =
      orderType === 'LIMIT' ? Number(limitPriceInput) : undefined;
    const parsedSl =
      slInput.trim() === '' ? undefined : Number(slInput.trim());

    const res = placePaperOrder(account, currentQuote, {
      side,
      shares,
      orderType,
      limitPrice: parsedLimit,
      stopLossPrice:
        parsedSl && Number.isFinite(parsedSl) && parsedSl > 0
          ? parsedSl
          : undefined,
    });
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error });
      return;
    }
    setAccount(res.state);
    setFeedback({ type: 'ok', text: res.message });
  };

  const handleImportDojo = async () => {
    if (!currentQuote) return;
    setImportingDojo(true);
    try {
      const blindCount = period === 'day' ? Math.min(500, Math.max(150, spanCount)) : 250;
      const res = await fetch(
        `/api/market/kline?symbol=${encodeURIComponent(currentQuote.symbol)}&period=day&count=${blindCount}`,
      );
      const data = (await res.json()) as { candles?: LiveCandle[] };
      if (!data.candles || data.candles.length < 65) {
        setFeedback({
          type: 'err',
          text: '该股票历史日K数据不足 65 天，暂不适合盲测。',
        });
        return;
      }
      onImportToBlindDojo(currentQuote, data.candles);
    } catch {
      setFeedback({ type: 'err', text: '拉取历史日K失败，请稍后重试。' });
    } finally {
      setImportingDojo(false);
    }
  };

  const maxBuyShares = currentQuote
    ? getMaxPaperBuyShares(
        account.cashCny,
        currentQuote,
        orderType === 'LIMIT' && Number(limitPriceInput) > 0
          ? Number(limitPriceInput)
          : undefined,
      )
    : 0;
  const sellableShares = currentQuote
    ? getPaperSellableShares(currentPos, currentQuote.tradingDate)
    : 0;
  const lockedShares = currentQuote
    ? getPaperLockedShares(currentPos, currentQuote.tradingDate)
    : 0;
  const effectivePrice = currentQuote
    ? orderType === 'LIMIT' && Number(limitPriceInput) > 0
      ? Number(limitPriceInput)
      : getEffectiveFillPrice(side, currentQuote)
    : 0;
  const estOrderCny = currentQuote
    ? round2(effectivePrice * shares * FX_TO_CNY[currentQuote.market])
    : 0;

  const limitUpSealed = currentQuote ? isQuoteSealedLimitUp(currentQuote) : false;
  const limitDownSealed = currentQuote ? isQuoteSealedLimitDown(currentQuote) : false;

  const maxBookVol = useMemo(() => {
    if (!currentQuote) return 1;
    const all = [
      ...currentQuote.bids.map((b) => b.volumeLots),
      ...currentQuote.asks.map((a) => a.volumeLots),
    ];
    return Math.max(1, ...all);
  }, [currentQuote]);

  return (
    <main className="max-w-[1440px] w-full mx-auto p-3 sm:p-4 space-y-3 flex-1">
      {/* Top Search & Live Feed Status Bar */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        {/* Live Search Box (Supports BOTH Sector/Industry Themes & Individual Stocks) */}
        <div ref={searchRef} className="relative flex-1 min-w-[260px] max-w-lg">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() =>
                (searchResults.length > 0 || matchedSectors.length > 0) &&
                setSearchOpen(true)
              }
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜领域或股票：如 人工智能、芯片、新能源、医药、600519、AAPL"
              className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-9 pr-8 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
            />
            {searching && (
              <Loader2 className="w-3.5 h-3.5 text-sky-400 animate-spin absolute right-3" />
            )}
          </div>
          {searchOpen && (matchedSectors.length > 0 || searchResults.length > 0) && (
            <div className="absolute left-0 right-0 mt-1.5 z-40 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl overflow-hidden max-h-[420px] overflow-y-auto">
              {/* Matched Industry Sectors */}
              {matchedSectors.length > 0 && (
                <div className="border-b border-slate-800 bg-sky-950/20">
                  <div className="px-3 py-1.5 text-[0.68rem] font-semibold text-sky-300 flex items-center gap-1.5 border-b border-slate-800/70">
                    <Sparkles className="w-3.5 h-3.5" />
                    相关领域与代表公司提示
                  </div>
                  {matchedSectors.map((sector) => (
                    <div
                      key={sector.id}
                      className="p-2.5 border-b border-slate-800/60 last:border-0 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-slate-100">
                            {sector.name}
                          </div>
                          <p className="text-[0.68rem] text-slate-400 mt-0.5 leading-snug">
                            {sector.summary}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSectorId(sector.id);
                            setSearchOpen(false);
                          }}
                          className="shrink-0 text-[0.68rem] px-2 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white font-medium"
                        >
                          展开全览
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {sector.companies.slice(0, 6).map((comp) => (
                          <button
                            key={comp.symbol}
                            type="button"
                            onClick={() => handleSelectSectorCompany(comp)}
                            className="text-left px-2.5 py-1.5 rounded-lg bg-slate-950/80 hover:bg-slate-800 border border-slate-800/80 flex items-center justify-between gap-2 transition"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 text-xs">
                                <span
                                  className={`text-[0.6rem] px-1 py-0.2 rounded font-semibold shrink-0 ${
                                    comp.market === 'CN_A'
                                      ? 'bg-sky-500/15 text-sky-300'
                                      : comp.market === 'HK'
                                        ? 'bg-amber-500/15 text-amber-300'
                                        : 'bg-purple-500/15 text-purple-300'
                                  }`}
                                >
                                  {comp.market === 'CN_A'
                                    ? 'A股'
                                    : comp.market === 'HK'
                                      ? '港股'
                                      : '美股'}
                                </span>
                                <span className="font-semibold text-slate-100 truncate">
                                  {comp.name}
                                </span>
                              </div>
                              <div className="text-[0.65rem] text-slate-400 truncate mt-0.5">
                                {comp.role}
                              </div>
                            </div>
                            <span className="font-mono text-[0.68rem] text-slate-500 shrink-0">
                              {comp.code}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Exact Stock Matches */}
              {searchResults.length > 0 && (
                <div>
                  <div className="px-3 py-1.5 text-[0.68rem] font-semibold text-slate-400 border-b border-slate-800/70">
                    全市场个股匹配
                  </div>
                  {searchResults.map((item) => (
                    <button
                      key={item.symbol}
                      type="button"
                      onClick={() => handleSelectSearch(item)}
                      className="w-full px-3 py-2 text-left hover:bg-slate-800 flex items-center justify-between gap-2 text-xs border-b border-slate-800/60 last:border-0"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`text-[0.65rem] px-1.5 py-0.5 rounded font-semibold shrink-0 ${
                            item.market === 'CN_A'
                              ? 'bg-sky-500/15 text-sky-300'
                              : item.market === 'HK'
                                ? 'bg-amber-500/15 text-amber-300'
                                : 'bg-purple-500/15 text-purple-300'
                          }`}
                        >
                          {item.market === 'CN_A'
                            ? 'A股'
                            : item.market === 'HK'
                              ? '港股'
                              : '美股'}
                        </span>
                        <span className="font-semibold text-slate-100 truncate">
                          {item.name}
                        </span>
                      </div>
                      <span className="font-mono text-slate-400 shrink-0">
                        {item.code}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Live Polling Controls */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800">
            <Radio
              className={`w-3.5 h-3.5 ${
                currentQuote?.isTradingHours
                  ? 'text-emerald-400 animate-pulse'
                  : 'text-amber-400'
              }`}
            />
            <span className="text-slate-300">
              {currentQuote?.isTradingHours
                ? '盘中实时行情'
                : '当前休市 · 最新真实收盘'}
            </span>
            <span className="text-slate-500 font-mono text-[0.7rem] flex items-center gap-1 ml-1">
              <Clock className="w-3 h-3" /> {lastSyncTime}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            className={`px-2.5 py-1 rounded-lg border text-xs transition ${
              autoRefresh
                ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300'
                : 'border-slate-700 bg-slate-950 text-slate-400'
            }`}
          >
            {autoRefresh ? '3s自动刷新: 开' : '3s自动刷新: 关'}
          </button>

          <button
            type="button"
            onClick={() => {
              void fetchAllQuotes();
              void fetchSelectedKline(false);
            }}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" /> 立即同步
          </button>
        </div>
      </div>

      {/* Sector Discovery Ribbon */}
      <div className="bg-slate-900/70 border border-slate-800 rounded-xl px-3.5 py-2 space-y-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <span className="text-[0.7rem] font-semibold text-slate-400 flex items-center gap-1 shrink-0 mr-1">
            <Compass className="w-3.5 h-3.5 text-sky-400" /> 按领域找股：
          </span>
          {SECTORS.map((sector) => {
            const active = sector.id === activeSectorId;
            return (
              <button
                key={sector.id}
                type="button"
                onClick={() =>
                  setActiveSectorId((cur) => (cur === sector.id ? null : sector.id))
                }
                className={`shrink-0 px-2.5 py-1 rounded-full text-[0.7rem] font-medium border transition ${
                  active
                    ? 'bg-sky-600 border-sky-500 text-white shadow'
                    : 'bg-slate-950/80 border-slate-800 text-slate-300 hover:border-slate-600'
                }`}
              >
                {sector.shortName}
              </button>
            );
          })}
        </div>

        {/* Expanded Live Sector Explorer Panel */}
        {activeSector && (
          <div className="border-t border-slate-800 pt-2.5 space-y-2.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1 max-w-3xl">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-100">
                    {activeSector.name}
                  </span>
                  <span className="text-[0.65rem] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300">
                    {activeSector.companies.length} 只代表公司 / ETF
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {activeSector.summary}
                </p>
                <p className="text-[0.7rem] text-amber-300">
                  风控提示：{activeSector.riskTip}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleAddSectorToWatchlist(activeSector)}
                  className="text-xs px-2.5 py-1 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/50 text-sky-300 flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> 全部加入自选
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSectorId(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                  aria-label="收起领域面板"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-2">
              {activeSector.companies.map((comp) => {
                const q = quotesMap[comp.symbol];
                const isSelected = selectedSymbol === comp.symbol;
                const chg = q?.changePct ?? 0;
                return (
                  <button
                    key={comp.symbol}
                    type="button"
                    onClick={() => handleSelectSectorCompany(comp)}
                    className={`text-left p-2.5 rounded-xl border transition flex flex-col justify-between gap-1.5 ${
                      isSelected
                        ? 'bg-sky-950/50 border-sky-500'
                        : 'bg-slate-950/80 border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold text-slate-100 truncate">
                          {comp.name}
                        </span>
                        <span
                          className={`text-[0.6rem] px-1 rounded shrink-0 ${
                            comp.market === 'CN_A'
                              ? 'bg-sky-500/15 text-sky-300'
                              : comp.market === 'HK'
                                ? 'bg-amber-500/15 text-amber-300'
                                : 'bg-purple-500/15 text-purple-300'
                          }`}
                        >
                          {comp.market === 'CN_A'
                            ? 'A股'
                            : comp.market === 'HK'
                              ? '港股'
                              : '美股'}
                        </span>
                      </div>
                      <div className="text-[0.65rem] text-slate-400 mt-0.5 line-clamp-1">
                        {comp.role}
                      </div>
                    </div>
                    <div className="flex items-baseline justify-between font-mono text-[0.7rem] pt-1 border-t border-slate-800/70">
                      <span className="text-slate-200 font-semibold">
                        {q
                          ? `${q.currencySymbol}${q.price.toFixed(q.isEtf ? 3 : 2)}`
                          : comp.code}
                      </span>
                      {q && (
                        <span className={chg >= 0 ? upText : downText}>
                          {chg >= 0 ? '+' : ''}
                          {chg.toFixed(2)}%
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {apiError && (
        <div className="rounded-xl px-4 py-2.5 bg-rose-950/50 border border-rose-800 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{apiError}</span>
        </div>
      )}

      {/* Auto-executed events toast banner */}
      {account.lastEvents.length > 0 && (
        <div className="rounded-xl px-4 py-2 bg-sky-950/40 border border-sky-800/70 text-xs text-sky-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0" />
            <span>{account.lastEvents[0]}</span>
          </div>
          <button
            type="button"
            onClick={() => setAccount((prev) => ({ ...prev, lastEvents: [] }))}
            className="text-slate-400 hover:text-slate-200"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main 3-Column Live Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* Left: Live Watchlist (2 cols) */}
        <div className="lg:col-span-2 bg-slate-900/80 border border-slate-800 rounded-xl p-2.5 flex flex-col gap-1.5 max-h-[680px] overflow-y-auto">
          <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-800 text-xs">
            <span className="font-semibold text-slate-200">真实自选股</span>
            <span className="text-[0.65rem] text-slate-500">
              {account.watchlist.length} 只
            </span>
          </div>
          {account.watchlist.map((sym) => {
            const q = quotesMap[sym];
            const active = sym === selectedSymbol;
            const held = Boolean(account.positions[sym]);
            const chg = q?.changePct ?? 0;
            return (
              <div
                key={sym}
                onClick={() => setSelectedSymbol(sym)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && setSelectedSymbol(sym)}
                className={`group rounded-lg p-2 cursor-pointer border transition ${
                  active
                    ? 'bg-sky-950/50 border-sky-500/70'
                    : 'bg-slate-950/60 border-slate-800/70 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold text-slate-100 truncate">
                    {q?.name ?? sym}
                  </span>
                  {!held && account.watchlist.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveWatch(sym);
                      }}
                      className="opacity-0 group-hover:opacity-100 text-slate-500 hover:text-rose-400"
                      title="移出自选"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <div className="flex items-center justify-between mt-1 font-mono text-[0.7rem]">
                  <span className="text-slate-400 flex items-center gap-1">
                    {q?.code ?? sym}
                    {held && (
                      <span className="text-[0.6rem] px-1 rounded bg-sky-500/20 text-sky-300">
                        持
                      </span>
                    )}
                  </span>
                  <div className="text-right">
                    <span className="text-slate-200 font-semibold mr-1">
                      {q ? q.price.toFixed(q.isEtf ? 3 : 2) : '--'}
                    </span>
                    <span className={chg >= 0 ? upText : downText}>
                      {q ? `${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%` : ''}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Center: Live K-Line Chart + Real 5-Level Order Book (6 cols) */}
        <div className="lg:col-span-6 flex flex-col gap-3">
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl overflow-hidden flex flex-col">
            {/* Quote Header */}
            <div className="px-4 py-3 border-b border-slate-800 bg-slate-900 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <h2 className="text-base font-bold text-slate-100">
                    {currentQuote?.name ?? selectedSymbol}
                  </h2>
                  <span className="text-xs font-mono text-slate-400">
                    {currentQuote?.symbol}
                  </span>
                  {currentQuote && (
                    <>
                      <span
                        className={`text-xl font-black font-mono ${
                          currentQuote.change >= 0 ? upText : downText
                        }`}
                      >
                        {currentQuote.currencySymbol}
                        {currentQuote.price.toFixed(priceDecimals)}
                      </span>
                      <span
                        className={`text-xs font-mono font-semibold px-1.5 py-0.5 rounded ${
                          currentQuote.change >= 0
                            ? cnColors
                              ? 'bg-rose-500/15 text-rose-400'
                              : 'bg-emerald-500/15 text-emerald-400'
                            : cnColors
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : 'bg-rose-500/15 text-rose-400'
                        }`}
                      >
                        {currentQuote.change >= 0 ? '+' : ''}
                        {currentQuote.change.toFixed(priceDecimals)} (
                        {currentQuote.changePct >= 0 ? '+' : ''}
                        {currentQuote.changePct.toFixed(2)}%)
                      </span>
                    </>
                  )}
                  {limitUpSealed && (
                    <span className="text-[0.65rem] font-bold px-1.5 py-0.5 rounded bg-rose-600 text-white">
                      封涨停
                    </span>
                  )}
                  {limitDownSealed && (
                    <span className="text-[0.65rem] font-bold px-1.5 py-0.5 rounded bg-emerald-600 text-white">
                      封跌停
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={!currentQuote || importingDojo}
                  onClick={() => void handleImportDojo()}
                  className="text-xs px-2.5 py-1.5 rounded-lg bg-sky-600/15 hover:bg-sky-600/25 border border-sky-500/50 text-sky-300 flex items-center gap-1.5 transition disabled:opacity-40"
                  title="把这只真实股票的真实历史日K线导入到训练室进行盲测复盘"
                >
                  <FlaskConical className="w-3.5 h-3.5" />
                  {importingDojo ? '导入中...' : '用此股历史盲测'}
                </button>
              </div>

              {/* Real OHLCV & Valuation Metrics Strip */}
              {currentQuote && (
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[0.7rem] font-mono text-slate-400">
                  <span>今开 {currentQuote.open.toFixed(priceDecimals)}</span>
                  <span>
                    最高{' '}
                    <strong className={upText}>
                      {currentQuote.high.toFixed(priceDecimals)}
                    </strong>
                  </span>
                  <span>
                    最低{' '}
                    <strong className={downText}>
                      {currentQuote.low.toFixed(priceDecimals)}
                    </strong>
                  </span>
                  <span>成交量 {fmtCompact(currentQuote.volumeShares)}股</span>
                  <span>
                    成交额 {currentQuote.currencySymbol}
                    {fmtCompact(currentQuote.turnoverAmount)}
                  </span>
                  {currentQuote.turnoverRatePct !== null && (
                    <span>换手 {currentQuote.turnoverRatePct}%</span>
                  )}
                  {currentQuote.pe !== null && (
                    <span>PE {currentQuote.pe}</span>
                  )}
                  {currentQuote.limitUp !== null &&
                    currentQuote.limitDown !== null && (
                      <span>
                        涨跌停 {currentQuote.limitDown.toFixed(priceDecimals)}/
                        {currentQuote.limitUp.toFixed(priceDecimals)}
                      </span>
                    )}
                </div>
              )}

              {/* Period, Historical Span & Indicator Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: 'm5', label: '5分' },
                      { id: 'm15', label: '15分' },
                      { id: 'm60', label: '60分' },
                      { id: 'day', label: '日K' },
                      { id: 'week', label: '周K' },
                      { id: 'month', label: '月K' },
                    ] as { id: KlinePeriod; label: string }[]
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setPeriod(p.id);
                        setSpanCount(getDefaultSpanCount(p.id));
                      }}
                      className={`px-2 py-1 rounded-md text-xs font-medium transition ${
                        period === p.id
                          ? 'bg-sky-600 text-white'
                          : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}

                  <span className="text-slate-700 mx-0.5">|</span>

                  {/* Selectable Time Span */}
                  {SPAN_OPTIONS_BY_PERIOD[period].map((opt) => (
                    <button
                      key={opt.count}
                      type="button"
                      onClick={() => setSpanCount(opt.count)}
                      className={`px-2 py-1 rounded-md text-[0.7rem] font-medium transition ${
                        spanCount === opt.count
                          ? 'bg-sky-500/20 border border-sky-500/70 text-sky-300'
                          : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5 text-[0.7rem]">
                  {displayCandles.length > 0 && (
                    <span className="text-[0.65rem] font-mono text-slate-500 hidden xl:inline">
                      {displayCandles.length}根 ({displayCandles[0].label.slice(0, 10)}~
                      {displayCandles[displayCandles.length - 1].label.slice(0, 10)})
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowMA((v) => !v)}
                    className={`px-2 py-1 rounded border transition ${
                      showMA
                        ? 'border-sky-500/60 bg-sky-500/15 text-sky-300'
                        : 'border-slate-700 text-slate-400'
                    }`}
                  >
                    MA5/20/60
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowBoll((v) => !v)}
                    className={`px-2 py-1 rounded border transition ${
                      showBoll
                        ? 'border-slate-400 bg-slate-700/60 text-slate-100'
                        : 'border-slate-700 text-slate-400'
                    }`}
                  >
                    布林带
                  </button>
                </div>
              </div>
            </div>

            {/* Real Candlestick Chart */}
            <div className="h-[360px] sm:h-[390px] w-full relative">
              {loadingKline && displayCandles.length === 0 ? (
                <div className="w-full h-full flex items-center justify-center text-xs text-slate-400 gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
                  正在拉取真实 K 线数据...
                </div>
              ) : (
                <CandlestickChart
                  candles={displayCandles}
                  trades={chartTradeMarkers}
                  avgCost={currentPos?.avgCostNative ?? 0}
                  shares={currentPos?.shares ?? 0}
                  stopLossPrice={currentPos?.stopLossPrice ?? null}
                  showMA={showMA}
                  showBoll={showBoll}
                  cnColors={cnColors}
                  currencySymbol={currentQuote?.currencySymbol ?? '¥'}
                  palette={palette}
                  fontSizePx={fontSizePx}
                  isIntraday={period === 'm5' || period === 'm15' || period === 'm60'}
                  priceDecimals={priceDecimals}
                />
              )}
            </div>
          </div>

          {/* ETF Top-10 Constituent Companies Panel (auto-shown whenever an ETF is selected) */}
          {isCurrentEtf && (
            <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <Layers className="w-4 h-4 text-sky-400 shrink-0" />
                  <span className="font-bold text-slate-100">
                    ETF 前十大重仓组成公司
                  </span>
                  {etfHoldings?.reportDate && (
                    <span className="text-[0.65rem] px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-400 font-mono">
                      季报截止 {etfHoldings.reportDate}
                    </span>
                  )}
                </div>
                {etfHoldings && etfHoldings.top10WeightPct > 0 && (
                  <span className="text-[0.7rem] text-sky-300 font-mono">
                    前十合计占比 {etfHoldings.top10WeightPct.toFixed(2)}%
                  </span>
                )}
              </div>

              {etfHoldings?.note && (
                <div className="text-[0.7rem] text-amber-300 bg-amber-950/30 border border-amber-800/50 rounded-lg px-2.5 py-1.5">
                  {etfHoldings.note}
                </div>
              )}

              {loadingHoldings && (
                <div className="flex items-center justify-center gap-2 py-5 text-xs text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
                  正在拉取该 ETF 最新季报披露的前十大重仓股与实时报价...
                </div>
              )}

              {holdingsError && !loadingHoldings && (
                <div className="text-xs text-rose-300 py-3 text-center">
                  {holdingsError}
                </div>
              )}

              {!loadingHoldings &&
                !holdingsError &&
                etfHoldings &&
                etfHoldings.holdings.length > 0 && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {etfHoldings.holdings.map((h) => {
                        const maxW = Math.max(
                          1,
                          etfHoldings.holdings[0]?.weightPct ?? 10,
                        );
                        const chg = h.changePct ?? 0;
                        return (
                          <button
                            key={`${h.rank}-${h.code}`}
                            type="button"
                            onClick={() => handleSelectSearch({ symbol: h.symbol })}
                            className="relative overflow-hidden text-left bg-slate-950/80 hover:bg-slate-800 border border-slate-800/80 rounded-lg px-2.5 py-2 transition flex items-center justify-between gap-2"
                            title={`点击查看 ${h.name} (${h.code}) 实时 K 线`}
                          >
                            <div
                              className="absolute inset-y-0 left-0 bg-sky-500/12 pointer-events-none"
                              style={{
                                width: `${Math.min(100, (h.weightPct / maxW) * 100)}%`,
                              }}
                            />
                            <div className="relative flex items-center gap-2 min-w-0">
                              <span className="w-4 text-[0.65rem] font-mono text-slate-500 text-center shrink-0">
                                {h.rank}
                              </span>
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-100 truncate">
                                  {h.name}
                                </div>
                                <div className="text-[0.65rem] font-mono text-slate-400">
                                  {h.code}
                                </div>
                              </div>
                            </div>
                            <div className="relative text-right font-mono shrink-0">
                              <div className="text-xs font-bold text-sky-400">
                                {h.weightPct.toFixed(2)}%
                              </div>
                              <div className="text-[0.65rem] text-slate-300">
                                {h.price !== null ? (
                                  <>
                                    {h.currencySymbol}
                                    {h.price.toFixed(2)}{' '}
                                    <span className={chg >= 0 ? upText : downText}>
                                      {chg >= 0 ? '+' : ''}
                                      {chg.toFixed(2)}%
                                    </span>
                                  </>
                                ) : (
                                  <span className="text-slate-500">点击看K线</span>
                                )}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <div className="text-[0.65rem] text-slate-500 flex items-center justify-between pt-0.5">
                      <span>数据来源：基金最新披露季报前十大重仓股</span>
                      <span>点击任意组成公司即可跳转实时 K 线</span>
                    </div>
                  </>
                )}
            </div>
          )}

          {/* Real 5-Level Order Book */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-semibold text-slate-200">
                真实五档盘口（点击价格自动填入限价）
              </span>
              <span className="text-[0.7rem] text-slate-500 font-mono">
                行情时间 {currentQuote?.quoteTime ?? '--'}
              </span>
            </div>
            {currentQuote &&
            (currentQuote.bids.length > 0 || currentQuote.asks.length > 0) ? (
              <div className="grid grid-cols-2 gap-3 text-xs font-mono">
                {/* Bids */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[0.68rem] text-slate-500 px-1">
                    <span>买盘</span>
                    <span>价格 / 挂单(手)</span>
                  </div>
                  {currentQuote.bids.map((b, i) => (
                    <button
                      key={`bid-${i}`}
                      type="button"
                      onClick={() => {
                        setOrderType('LIMIT');
                        setLimitPriceInput(b.price.toFixed(priceDecimals));
                      }}
                      className="relative w-full flex items-center justify-between px-2 py-1 rounded overflow-hidden bg-slate-950/70 hover:bg-slate-800 transition text-left"
                    >
                      <div
                        className="absolute inset-y-0 left-0 bg-emerald-500/15 pointer-events-none"
                        style={{
                          width: `${Math.min(100, (b.volumeLots / maxBookVol) * 100)}%`,
                        }}
                      />
                      <span className="relative text-slate-400">买{i + 1}</span>
                      <span
                        className={`relative font-semibold ${
                          b.price >= currentQuote.prevClose ? upText : downText
                        }`}
                      >
                        {b.price.toFixed(priceDecimals)}
                      </span>
                      <span className="relative text-slate-300">
                        {b.volumeLots.toLocaleString()}
                      </span>
                    </button>
                  ))}
                </div>

                {/* Asks */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[0.68rem] text-slate-500 px-1">
                    <span>卖盘</span>
                    <span>价格 / 挂单(手)</span>
                  </div>
                  {currentQuote.asks.map((a, i) => (
                    <button
                      key={`ask-${i}`}
                      type="button"
                      onClick={() => {
                        setOrderType('LIMIT');
                        setLimitPriceInput(a.price.toFixed(priceDecimals));
                      }}
                      className="relative w-full flex items-center justify-between px-2 py-1 rounded overflow-hidden bg-slate-950/70 hover:bg-slate-800 transition text-left"
                    >
                      <div
                        className="absolute inset-y-0 right-0 bg-rose-500/15 pointer-events-none"
                        style={{
                          width: `${Math.min(100, (a.volumeLots / maxBookVol) * 100)}%`,
                        }}
                      />
                      <span className="relative text-slate-400">卖{i + 1}</span>
                      <span
                        className={`relative font-semibold ${
                          a.price >= currentQuote.prevClose ? upText : downText
                        }`}
                      >
                        {a.price.toFixed(priceDecimals)}
                      </span>
                      <span className="relative text-slate-300">
                        {a.volumeLots.toLocaleString()}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="text-xs text-slate-500 py-3 text-center">
                当前标的暂无五档盘口深度数据（美股/休市期间仅展示最新报价）。
              </div>
            )}
          </div>
        </div>

        {/* Right: Virtual Money Account + Order Form + Positions/Orders/Trades (4 cols) */}
        <div className="lg:col-span-4 flex flex-col gap-3">
          {/* Virtual Account KPI Card */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs text-slate-400 flex items-center gap-1.5">
                  虚拟资金总资产（人民币折算）
                </div>
                <div className="text-2xl font-black font-mono text-slate-100 mt-0.5">
                  ¥
                  {summary.totalEquityCny.toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </div>
              </div>
              <div className="text-right">
                <button
                  type="button"
                  onClick={() => setShowResetBox((v) => !v)}
                  className="text-[0.7rem] text-slate-400 hover:text-sky-400 flex items-center gap-1 ml-auto"
                >
                  <RotateCcw className="w-3 h-3" /> 重置资金
                </button>
                <div
                  className={`text-base font-bold font-mono mt-1 ${
                    summary.totalPnlCny >= 0 ? upText : downText
                  }`}
                >
                  {summary.totalPnlCny >= 0 ? '+' : ''}
                  {summary.totalReturnPct.toFixed(2)}%
                </div>
              </div>
            </div>

            {showResetBox && (
              <div className="bg-slate-950 border border-slate-700 rounded-lg p-2.5 space-y-2 text-xs">
                <div className="text-slate-300 font-medium">
                  重置虚拟本金（将清空当前实盘仿真持仓与记录）
                </div>
                <div className="flex gap-1.5">
                  {['50000', '100000', '500000', '1000000'].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setResetCashInput(amt)}
                      className={`flex-1 py-1 rounded text-[0.7rem] border ${
                        resetCashInput === amt
                          ? 'bg-sky-600 border-sky-500 text-white'
                          : 'bg-slate-900 border-slate-700 text-slate-300'
                      }`}
                    >
                      {Number(amt) / 10000}万
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={10000}
                    step={10000}
                    value={resetCashInput}
                    onChange={(e) => setResetCashInput(e.target.value)}
                    className="flex-1 bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const amt = Math.max(
                        10000,
                        Number(resetCashInput) || 100000,
                      );
                      setAccount(
                        createInitialPaperAccount(amt, account.watchlist),
                      );
                      setShowResetBox(false);
                      setFeedback({
                        type: 'ok',
                        text: `虚拟账户已重置为 ¥${amt.toLocaleString()}`,
                      });
                    }}
                    className="px-3 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-semibold"
                  >
                    确认重置
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800 text-xs">
              <div className="bg-slate-950/70 rounded-lg p-2">
                <div className="text-[0.68rem] text-slate-500">可用现金</div>
                <div className="font-mono font-semibold text-slate-200 mt-0.5">
                  ¥{summary.cashCny.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                </div>
              </div>
              <div className="bg-slate-950/70 rounded-lg p-2">
                <div className="text-[0.68rem] text-slate-500">持仓市值</div>
                <div className="font-mono font-semibold text-slate-200 mt-0.5">
                  ¥{summary.marketValueCny.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                </div>
              </div>
              <div className="bg-slate-950/70 rounded-lg p-2">
                <div className="text-[0.68rem] text-slate-500">总盈亏额</div>
                <div
                  className={`font-mono font-semibold mt-0.5 ${
                    summary.totalPnlCny >= 0 ? upText : downText
                  }`}
                >
                  {summary.totalPnlCny >= 0 ? '+' : ''}¥
                  {summary.totalPnlCny.toFixed(0)}
                </div>
              </div>
            </div>
          </div>

          {/* Paper Order Entry Panel */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="grid grid-cols-2 gap-1.5 bg-slate-950 p-1 rounded-lg border border-slate-800">
              <button
                type="button"
                onClick={() => setSide('BUY')}
                className={`py-1.5 rounded-md text-xs font-semibold flex items-center justify-center gap-1 transition ${
                  side === 'BUY'
                    ? 'bg-sky-600 text-white shadow'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <TrendingUp className="w-3.5 h-3.5" /> 模拟买入
              </button>
              <button
                type="button"
                onClick={() => setSide('SELL')}
                className={`py-1.5 rounded-md text-xs font-semibold flex items-center justify-center gap-1 transition ${
                  side === 'SELL'
                    ? 'bg-amber-600 text-white shadow'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <TrendingDown className="w-3.5 h-3.5" /> 模拟卖出
              </button>
            </div>

            {/* Market vs Limit Order Toggle */}
            <div className="flex items-center justify-between text-xs gap-2">
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setOrderType('MARKET')}
                  className={`px-2.5 py-1 rounded text-[0.7rem] font-medium border ${
                    orderType === 'MARKET'
                      ? 'bg-sky-600/20 border-sky-500 text-sky-300'
                      : 'bg-slate-950 border-slate-800 text-slate-400'
                  }`}
                >
                  市价即时成交
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOrderType('LIMIT');
                    if (currentQuote) {
                      setLimitPriceInput(currentQuote.price.toFixed(priceDecimals));
                    }
                  }}
                  className={`px-2.5 py-1 rounded text-[0.7rem] font-medium border ${
                    orderType === 'LIMIT'
                      ? 'bg-sky-600/20 border-sky-500 text-sky-300'
                      : 'bg-slate-950 border-slate-800 text-slate-400'
                  }`}
                >
                  限价委托挂单
                </button>
              </div>
              <span className="text-[0.68rem] text-slate-400">
                {rules.label.split(' ')[0]}
              </span>
            </div>

            {/* Price row */}
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">
                {orderType === 'MARKET'
                  ? side === 'BUY'
                    ? '卖一成交价'
                    : '买一成交价'
                  : '限价委托价'}
              </span>
              {orderType === 'MARKET' ? (
                <span className="font-mono font-bold text-slate-100">
                  {currentQuote
                    ? `${currentQuote.currencySymbol}${effectivePrice.toFixed(priceDecimals)}`
                    : '--'}
                </span>
              ) : (
                <input
                  type="number"
                  step={currentQuote?.isEtf ? '0.001' : '0.01'}
                  value={limitPriceInput}
                  onChange={(e) => setLimitPriceInput(e.target.value)}
                  className="w-32 bg-slate-950 border border-slate-700 rounded px-2 py-1 text-right font-mono text-slate-100 focus:outline-none focus:border-sky-500"
                />
              )}
            </div>

            {/* Quantity & Quick Ratios */}
            <div>
              <div className="flex justify-between text-[0.7rem] text-slate-400 mb-1">
                <span>委托股数（步长 {rules.lotSize} 股）</span>
                {side === 'BUY' ? (
                  <span>
                    最多可买 <strong className="text-sky-400">{maxBuyShares}</strong> 股
                  </span>
                ) : (
                  <span>
                    可卖 <strong className="text-amber-400">{sellableShares}</strong> 股
                    {lockedShares > 0 && (
                      <span className="text-rose-400 ml-1">
                        (T+1锁 {lockedShares})
                      </span>
                    )}
                  </span>
                )}
              </div>
              <input
                type="number"
                min={0}
                step={rules.lotSize}
                value={shares}
                onChange={(e) =>
                  setShares(Math.max(0, Math.floor(Number(e.target.value) || 0)))
                }
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-sm font-mono text-slate-100 focus:outline-none focus:border-sky-500"
              />
              <div className="grid grid-cols-4 gap-1.5 mt-1.5">
                {[
                  { label: '1/4', r: 0.25 },
                  { label: '半仓', r: 0.5 },
                  { label: '3/4', r: 0.75 },
                  { label: side === 'BUY' ? '满仓' : '全清', r: 1 },
                ].map((b) => (
                  <button
                    key={b.label}
                    type="button"
                    onClick={() => handleApplyRatio(b.r)}
                    className="text-[0.7rem] py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Optional Auto Stop-Loss */}
            {side === 'BUY' && currentQuote && (
              <div className="bg-slate-950/80 border border-slate-800 rounded-lg p-2.5 space-y-1.5">
                <div className="flex items-center justify-between text-[0.7rem]">
                  <span className="text-slate-300 flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-orange-400" />
                    盘中自动止损价
                  </span>
                  <div className="flex gap-1">
                    {[0.05, 0.08, 0.1].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() =>
                          setSlInput(
                            (effectivePrice * (1 - d)).toFixed(priceDecimals),
                          )
                        }
                        className="px-1.5 py-0.5 rounded bg-slate-800 text-orange-300"
                      >
                        -{(d * 100).toFixed(0)}%
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="number"
                  step="0.01"
                  value={slInput}
                  onChange={(e) => setSlInput(e.target.value)}
                  placeholder="可选，跌破该价自动触发卖出"
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-mono text-orange-300 focus:outline-none focus:border-orange-500"
                />
              </div>
            )}

            {/* Estimated Amount & FX note */}
            <div className="flex items-center justify-between text-[0.7rem] text-slate-400">
              <span>
                预计金额：
                <strong className="font-mono text-slate-200 ml-1">
                  ¥{estOrderCny.toLocaleString()}
                </strong>
              </span>
              {currentQuote && currentQuote.market !== 'CN_A' && (
                <span>
                  参考汇率 1{currentQuote.currencySymbol}≈¥
                  {FX_TO_CNY[currentQuote.market]}
                </span>
              )}
              {currentQuote?.isEtf && (
                <span className="text-emerald-400">ETF 免印花税</span>
              )}
            </div>

            {feedback && (
              <div
                className={`text-xs rounded-lg px-3 py-2 border flex items-start gap-2 ${
                  feedback.type === 'ok'
                    ? 'bg-emerald-950/40 border-emerald-700/60 text-emerald-200'
                    : 'bg-rose-950/50 border-rose-800/80 text-rose-200'
                }`}
              >
                {feedback.type === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            <button
              type="button"
              disabled={!currentQuote || shares <= 0}
              onClick={handlePlaceOrder}
              className={`w-full py-2.5 rounded-lg text-sm font-bold transition disabled:opacity-40 ${
                side === 'BUY'
                  ? 'bg-sky-600 hover:bg-sky-500 text-white'
                  : 'bg-amber-600 hover:bg-amber-500 text-white'
              }`}
            >
              {orderType === 'MARKET'
                ? side === 'BUY'
                  ? `市价买入 ${shares} 股`
                  : `市价卖出 ${shares} 股`
                : side === 'BUY'
                  ? `挂限价买单 ${shares} 股`
                  : `挂限价卖单 ${shares} 股`}
            </button>
          </div>

          {/* Bottom Portfolio Tabs: Positions / Pending / Trades */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 flex-1 flex flex-col min-h-[195px] max-h-[280px]">
            <div className="grid grid-cols-3 gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800 mb-2 text-[0.7rem]">
              {[
                {
                  id: 'positions' as const,
                  label: `持仓 (${Object.keys(account.positions).length})`,
                },
                {
                  id: 'pending' as const,
                  label: `挂单 (${account.pendingOrders.length})`,
                },
                {
                  id: 'trades' as const,
                  label: `成交 (${account.trades.length})`,
                },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setBottomTab(t.id)}
                  className={`py-1 rounded font-medium transition ${
                    bottomTab === t.id
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="overflow-y-auto space-y-1.5 flex-1 pr-1">
              {bottomTab === 'positions' &&
                (Object.keys(account.positions).length === 0 ? (
                  <div className="text-xs text-slate-500 text-center py-8">
                    暂无持仓。在上方搜索任意真实股票并虚拟买入体验。
                  </div>
                ) : (
                  Object.values(account.positions).map((pos) => {
                    const q = quotesMap[pos.symbol];
                    const fx = FX_TO_CNY[pos.market];
                    const curPx = q?.price ?? pos.avgCostNative;
                    const pnlCny = round2(
                      (curPx * fx - pos.avgCostCny) * pos.shares,
                    );
                    const pnlPct =
                      pos.avgCostCny > 0
                        ? round2(
                            ((curPx * fx - pos.avgCostCny) / pos.avgCostCny) *
                              100,
                          )
                        : 0;
                    const locked = q
                      ? getPaperLockedShares(pos, q.tradingDate)
                      : 0;
                    return (
                      <div
                        key={pos.symbol}
                        onClick={() => setSelectedSymbol(pos.symbol)}
                        className="bg-slate-950/80 border border-slate-800 hover:border-slate-700 rounded-lg p-2 text-[0.7rem] cursor-pointer space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-100">
                            {pos.name}{' '}
                            <span className="text-slate-400 font-mono">
                              {pos.shares}股
                            </span>
                            {locked > 0 && (
                              <span className="text-rose-400 ml-1">
                                (锁{locked})
                              </span>
                            )}
                          </span>
                          <span
                            className={`font-mono font-bold ${
                              pnlCny >= 0 ? upText : downText
                            }`}
                          >
                            {pnlCny >= 0 ? '+' : ''}¥{pnlCny.toFixed(0)} (
                            {pnlPct >= 0 ? '+' : ''}
                            {pnlPct}%)
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[0.65rem] text-slate-400 font-mono">
                          <span>
                            成本 {pos.currencySymbol}
                            {pos.avgCostNative.toFixed(pos.isEtf ? 3 : 2)} / 现价{' '}
                            {pos.currencySymbol}
                            {curPx.toFixed(pos.isEtf ? 3 : 2)}
                          </span>
                          {pos.stopLossPrice ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setAccount((prev) =>
                                  updatePaperStopLoss(prev, pos.symbol, null),
                                );
                              }}
                              className="text-orange-400 hover:underline"
                            >
                              止损 {pos.stopLossPrice} ×
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setAccount((prev) =>
                                  updatePaperStopLoss(
                                    prev,
                                    pos.symbol,
                                    round2(curPx * 0.94),
                                  ),
                                );
                              }}
                              className="text-sky-400 hover:underline"
                            >
                              +设 -6% 止损
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                ))}

              {bottomTab === 'pending' &&
                (account.pendingOrders.length === 0 ? (
                  <div className="text-xs text-slate-500 text-center py-8">
                    暂无未成交的限价委托单。
                  </div>
                ) : (
                  account.pendingOrders.map((o) => (
                    <div
                      key={o.id}
                      className="bg-slate-950/80 border border-slate-800 rounded-lg p-2 text-[0.7rem] flex items-center justify-between gap-2"
                    >
                      <div>
                        <span
                          className={`px-1.5 py-0.5 rounded font-bold mr-1.5 ${
                            o.side === 'BUY'
                              ? 'bg-sky-500/20 text-sky-300'
                              : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {o.side === 'BUY' ? '限价买' : '限价卖'}
                        </span>
                        <span className="font-semibold text-slate-100">
                          {o.name}
                        </span>
                        <div className="text-[0.65rem] text-slate-400 font-mono mt-0.5">
                          {o.shares}股 @ {o.limitPrice.toFixed(o.isEtf ? 3 : 2)}{' '}
                          · {o.createdAt}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setAccount((prev) => cancelPendingOrder(prev, o.id))
                        }
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-rose-600/30 text-rose-300 text-[0.68rem]"
                      >
                        撤单
                      </button>
                    </div>
                  ))
                ))}

              {bottomTab === 'trades' &&
                (account.trades.length === 0 ? (
                  <div className="text-xs text-slate-500 text-center py-8">
                    暂无模拟成交记录。
                  </div>
                ) : (
                  [...account.trades].reverse().map((t) => (
                    <div
                      key={t.id}
                      className="bg-slate-950/80 border border-slate-800 rounded-lg p-2 text-[0.7rem] flex items-center justify-between gap-2"
                    >
                      <div>
                        <span
                          className={`px-1.5 py-0.5 rounded font-bold mr-1.5 ${
                            t.side === 'BUY'
                              ? 'bg-sky-500/20 text-sky-300'
                              : t.orderType === 'STOP_LOSS'
                                ? 'bg-orange-500/20 text-orange-300'
                                : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {t.side === 'BUY'
                            ? '买入'
                            : t.orderType === 'STOP_LOSS'
                              ? '止损'
                              : '卖出'}
                        </span>
                        <span className="font-semibold text-slate-100">
                          {t.name}
                        </span>
                        <div className="text-[0.65rem] text-slate-400 font-mono mt-0.5">
                          {t.shares}股 @ {t.currencySymbol}
                          {t.priceNative.toFixed(2)} · 费¥
                          {t.totalFeeCny.toFixed(1)}
                        </div>
                      </div>
                      <div className="text-right font-mono">
                        {t.realizedPnlCny !== null ? (
                          <span
                            className={`font-bold ${
                              t.realizedPnlCny >= 0 ? upText : downText
                            }`}
                          >
                            {t.realizedPnlCny >= 0 ? '+' : ''}¥
                            {t.realizedPnlCny.toFixed(0)}
                          </span>
                        ) : (
                          <span className="text-slate-400">
                            -¥{t.grossCny.toFixed(0)}
                          </span>
                        )}
                      </div>
                    </div>
                  ))
                ))}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}

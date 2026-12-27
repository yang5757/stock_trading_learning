import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Calculator,
  CheckCircle2,
  FastForward,
  Flag,
  GraduationCap,
  Lightbulb,
  Pause,
  Play,
  Radio,
  RotateCcw,
  SkipForward,
  SlidersHorizontal,
} from 'lucide-react';
import { SCENARIOS } from './data/scenarios';
import {
  advanceDay,
  createInitialPortfolio,
  executeOrder,
  generateReviewReport,
  getLimitPrices,
  getMarketRules,
  getTotalEquity,
  isSealedLimitDown,
  isSealedLimitUp,
  precomputeComparisonSeries,
  round2,
} from './engine/tradingEngine';
import type { OrderSide, PortfolioState, Scenario } from './engine/types';
import { CandlestickChart } from './components/CandlestickChart';
import { EquityChart } from './components/EquityChart';
import { OrderPanel } from './components/OrderPanel';
import { ReviewModal } from './components/ReviewModal';
import { DcaMathLab } from './components/DcaMathLab';
import { FieldGuide } from './components/FieldGuide';
import { LivePaperTrading } from './components/LivePaperTrading';
import { AppearanceControl } from './components/AppearanceControl';
import type { LiveCandle, LiveQuote } from './engine/liveTypes';
import {
  applyAppearanceToDocument,
  getChartPalette,
  loadAppearance,
  saveAppearance,
  type AppearanceSettings,
} from './theme/appearance';

type MainTab = 'dojo' | 'live' | 'lab' | 'guide';

export function App() {
  const [appearance, setAppearance] = useState<AppearanceSettings>(() => {
    const loaded = loadAppearance();
    applyAppearanceToDocument(loaded);
    return loaded;
  });

  useEffect(() => {
    applyAppearanceToDocument(appearance);
    saveAppearance(appearance);
  }, [appearance]);

  const chartPalette = useMemo(() => getChartPalette(appearance), [appearance]);

  const [activeTab, setActiveTab] = useState<MainTab>('dojo');
  const [scenarios, setScenarios] = useState<Scenario[]>(() => SCENARIOS);
  const [scenarioIdx, setScenarioIdx] = useState(0);
  const scenario: Scenario = scenarios[scenarioIdx] ?? scenarios[0];
  const rules = useMemo(() => getMarketRules(scenario.marketRule), [scenario.marketRule]);

  const compSeries = useMemo(
    () =>
      precomputeComparisonSeries(
        scenario.candles,
        scenario.warmUpBars,
        scenario.initialCash,
        rules,
        5,
      ),
    [scenario, rules],
  );

  const [barIndex, setBarIndex] = useState<number>(scenario.warmUpBars);
  const [portfolio, setPortfolio] = useState<PortfolioState>(() =>
    createInitialPortfolio(
      scenario.initialCash,
      scenario.candles[scenario.warmUpBars],
      scenario.warmUpBars,
      compSeries,
    ),
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [playSpeedMs, setPlaySpeedMs] = useState<number>(850);
  const [showMA, setShowMA] = useState(true);
  const [showBoll, setShowBoll] = useState(false);
  const [showMaStrategy, setShowMaStrategy] = useState(false);
  const [cnColors, setCnColors] = useState(true); // A股默认红涨绿跌
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showReview, setShowReview] = useState(false);
  const [completedIds, setCompletedIds] = useState<string[]>([]);

  const lastPlayableIndex = scenario.candles.length - 1;
  const isFinished = barIndex >= lastPlayableIndex;
  const playableTotal = lastPlayableIndex - scenario.warmUpBars + 1;
  const currentDayNum = barIndex - scenario.warmUpBars + 1;

  // Reset state whenever scenario changes
  const resetScenario = useCallback(
    (targetIdx: number, listOverride?: Scenario[]) => {
      const list = listOverride ?? scenarios;
      const target = list[targetIdx];
      if (!target) return;
      const targetRules = getMarketRules(target.marketRule);
      const targetComp = precomputeComparisonSeries(
        target.candles,
        target.warmUpBars,
        target.initialCash,
        targetRules,
        5,
      );
      setScenarioIdx(targetIdx);
      setBarIndex(target.warmUpBars);
      setPortfolio(
        createInitialPortfolio(
          target.initialCash,
          target.candles[target.warmUpBars],
          target.warmUpBars,
          targetComp,
        ),
      );
      setIsPlaying(false);
      setErrorMsg(null);
      setShowReview(false);
    },
    [scenarios],
  );

  const handleImportRealStockToDojo = useCallback(
    (quote: LiveQuote, dailyCandles: LiveCandle[]) => {
      const cleanCandles = dailyCandles
        .filter((c) => typeof c.time === 'string')
        .map((c) => ({
          time: String(c.time),
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
          volume: Math.max(1, c.volume),
        }));
      if (cleanCandles.length < 65) return;

      const warmUpBars = Math.min(35, Math.floor(cleanCandles.length * 0.3));
      const startDate = cleanCandles[warmUpBars].time;
      const endDate = cleanCandles[cleanCandles.length - 1].time;
      const customScenario: Scenario = {
        id: `real-${quote.symbol}-${Date.now()}`,
        codeAlias: `真实历史盲测 · ${quote.market === 'CN_A' ? 'A股' : quote.market}`,
        realNameReveal: `真实股票揭晓：${quote.name} (${quote.code}) · 真实区间 ${startDate} ~ ${endDate}`,
        title: `真实盲测：${quote.name}`,
        subtitle: `真实历史日K线 (${cleanCandles.length - warmUpBars} 交易日)`,
        difficulty: '实战',
        marketRule: quote.market === 'CN_A' ? 'CN_A' : 'US_ETF',
        tag: '真实行情',
        initialCash: 100000,
        warmUpBars,
        learningObjectives: [
          '在真实股票历史日K线上检验你的趋势识别、仓位控制与止损纪律',
          '对比自己的手动操作与“一直持有 / 无脑定投 / MA5-20均线”的真实差距',
        ],
        hints: [
          {
            offsetBar: 0,
            title: '真实历史行情已载入',
            content:
              '这组 K 线与成交量 100% 来自真实市场历史前复权数据。按空格键逐日推进，打完后揭晓完整复盘对比！',
            type: 'lesson',
          },
        ],
        revealSummary: `你刚刚完成了 ${quote.name} (${quote.code}) 从 ${startDate} 至 ${endDate} 的真实前复权日K线盲测。复盘看看在真实波动中，你的止损和持盈是否经受住了考验。`,
        candles: cleanCandles,
      };

      const baseScenarios = scenarios.filter((s) => !s.id.startsWith('real-'));
      const nextList = [...baseScenarios, customScenario];
      setScenarios(nextList);
      resetScenario(nextList.length - 1, nextList);
      setActiveTab('dojo');
    },
    [scenarios, resetScenario],
  );

  const stepOneDay = useCallback(() => {
    setErrorMsg(null);
    setBarIndex((prevIdx) => {
      if (prevIdx >= lastPlayableIndex) {
        setIsPlaying(false);
        return prevIdx;
      }
      const nextIdx = prevIdx + 1;
      setPortfolio((prevState) =>
        advanceDay(
          prevState,
          scenario.candles[nextIdx],
          scenario.candles[prevIdx],
          nextIdx,
          rules,
          compSeries,
        ),
      );
      if (nextIdx >= lastPlayableIndex) {
        setIsPlaying(false);
        setShowReview(true);
        setCompletedIds((ids) =>
          ids.includes(scenario.id) ? ids : [...ids, scenario.id],
        );
      }
      return nextIdx;
    });
  }, [lastPlayableIndex, scenario, rules, compSeries]);

  const stepMultipleDays = (count: number) => {
    setIsPlaying(false);
    setErrorMsg(null);
    let idx = barIndex;
    let st = portfolio;
    for (let i = 0; i < count && idx < lastPlayableIndex; i++) {
      const nextIdx = idx + 1;
      st = advanceDay(
        st,
        scenario.candles[nextIdx],
        scenario.candles[idx],
        nextIdx,
        rules,
        compSeries,
      );
      idx = nextIdx;
      // Pause fast-forward if stop-loss fired so user sees what happened
      if (st.lastStopLossEvent) break;
    }
    setBarIndex(idx);
    setPortfolio(st);
    if (idx >= lastPlayableIndex) {
      setShowReview(true);
      setCompletedIds((ids) =>
        ids.includes(scenario.id) ? ids : [...ids, scenario.id],
      );
    }
  };

  // Autoplay loop
  useEffect(() => {
    if (!isPlaying || isFinished) return;
    const timer = window.setInterval(() => {
      stepOneDay();
    }, playSpeedMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, isFinished, playSpeedMs, stepOneDay]);

  // Keyboard shortcut: Space -> next day
  useEffect(() => {
    if (activeTab !== 'dojo' || showReview) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'Space') {
        e.preventDefault();
        stepOneDay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, showReview, stepOneDay]);

  const visibleCandles = useMemo(
    () => scenario.candles.slice(0, barIndex + 1),
    [scenario.candles, barIndex],
  );
  const currentCandle = scenario.candles[barIndex];
  const prevCandle = barIndex > 0 ? scenario.candles[barIndex - 1] : null;
  const dailyChangePct = prevCandle
    ? round2(((currentCandle.close - prevCandle.close) / prevCandle.close) * 100)
    : 0;
  const limitUpSealed = isSealedLimitUp(
    currentCandle,
    prevCandle ? prevCandle.close : null,
    rules,
  );
  const limitDownSealed = isSealedLimitDown(
    currentCandle,
    prevCandle ? prevCandle.close : null,
    rules,
  );
  const limits = getLimitPrices(prevCandle ? prevCandle.close : null, rules);

  const handleOrder = (
    side: OrderSide,
    shares: number,
    stopLossPrice?: number | null,
  ) => {
    setErrorMsg(null);
    const res = executeOrder(
      portfolio,
      { side, shares, stopLossPrice },
      currentCandle,
      prevCandle,
      barIndex,
      rules,
    );
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setPortfolio(res.state);
  };

  const handleUpdateStopLoss = (newSl: number | null) => {
    setPortfolio((prev) => ({ ...prev, stopLossPrice: newSl }));
  };

  // Determine active coach hint for current progress
  const activeHint = useMemo(() => {
    const offset = barIndex - scenario.warmUpBars;
    const eligible = scenario.hints.filter((h) => h.offsetBar <= offset);
    return eligible.length > 0 ? eligible[eligible.length - 1] : null;
  }, [scenario, barIndex]);

  const totalEquity = getTotalEquity(portfolio, currentCandle.close);
  const totalReturnPct = round2(
    ((totalEquity - portfolio.initialCash) / portfolio.initialCash) * 100,
  );
  const unrealizedPnl =
    portfolio.shares > 0
      ? round2((currentCandle.close - portfolio.avgCost) * portfolio.shares)
      : 0;
  const unrealizedPnlPct =
    portfolio.shares > 0 && portfolio.avgCost > 0
      ? round2(((currentCandle.close - portfolio.avgCost) / portfolio.avgCost) * 100)
      : 0;
  const latestDrawdown =
    portfolio.equityCurve[portfolio.equityCurve.length - 1]?.drawdownPct ?? 0;

  const reviewReport = useMemo(
    () => generateReviewReport(portfolio, playableTotal),
    [portfolio, playableTotal],
  );

  const upText = cnColors ? 'text-rose-400' : 'text-emerald-400';
  const downText = cnColors ? 'text-emerald-400' : 'text-rose-400';

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 bg-slate-950/90 backdrop-blur border-b border-slate-800 px-4 py-2.5">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-sky-500 to-indigo-600 flex items-center justify-center shadow">
              <Activity className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="font-bold text-sm tracking-tight text-slate-100 flex items-center gap-2">
                StockDojo
                <span className="text-[0.65rem] font-medium px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30">
                  模拟投资训练室
                </span>
              </div>
              <div className="text-[0.7rem] text-slate-400">
                无未来函数历史盲测 · 风控习惯训练 · 边练边学
              </div>
            </div>
          </div>

          {/* Main Tabs */}
          <nav className="flex items-center gap-1 bg-slate-900 p-1 rounded-xl border border-slate-800">
            {[
              { id: 'dojo' as const, label: '模拟交易训练室', icon: GraduationCap },
              { id: 'live' as const, label: '实盘仿真大厅', icon: Radio },
              { id: 'lab' as const, label: '复利与风控实验室', icon: Calculator },
              { id: 'guide' as const, label: '新手速查手册', icon: BookOpen },
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition ${
                    activeTab === tab.id
                      ? 'bg-sky-600 text-white shadow'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Right Quick Controls */}
          <div className="flex items-center gap-2">
            <AppearanceControl
              settings={appearance}
              onChange={setAppearance}
            />
            <button
              type="button"
              onClick={() => setCnColors((v) => !v)}
              className="text-xs px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 hover:border-slate-700 text-slate-300 flex items-center gap-1.5"
              title="切换涨跌配色"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
              {cnColors ? '红涨绿跌' : '绿涨红跌'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      {activeTab === 'live' && (
        <LivePaperTrading
          cnColors={cnColors}
          palette={chartPalette}
          fontSizePx={appearance.fontSizePx}
          onImportToBlindDojo={handleImportRealStockToDojo}
        />
      )}
      {activeTab === 'lab' && <DcaMathLab />}
      {activeTab === 'guide' && <FieldGuide />}

      {activeTab === 'dojo' && (
        <main className="max-w-[1440px] w-full mx-auto p-3 sm:p-4 space-y-3 flex-1">
          {/* Scenario Selector Ribbon */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
            {scenarios.map((sc, idx) => {
              const active = idx === scenarioIdx;
              const done = completedIds.includes(sc.id);
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => resetScenario(idx)}
                  className={`text-left p-2.5 rounded-xl border transition ${
                    active
                      ? 'bg-sky-950/50 border-sky-500/70 shadow-sm'
                      : 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-[0.65rem]">
                    <span
                      className={`px-1.5 py-0.5 rounded font-medium ${
                        sc.difficulty === '入门'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : sc.difficulty === '进阶'
                            ? 'bg-amber-500/15 text-amber-300'
                            : 'bg-purple-500/15 text-purple-300'
                      }`}
                    >
                      {sc.difficulty} · {sc.tag}
                    </span>
                    {done && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
                  </div>
                  <div className="text-xs font-semibold text-slate-100 mt-1.5 line-clamp-1">
                    {sc.title}
                  </div>
                  <div className="text-[0.7rem] text-slate-400 mt-0.5 line-clamp-1">
                    {sc.subtitle}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Coach Hint & Stop-Loss Alert Bar */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            {activeHint && (
              <div
                className={`lg:col-span-8 rounded-xl px-4 py-2.5 border text-xs flex items-start gap-2.5 ${
                  activeHint.type === 'warning'
                    ? 'bg-amber-950/30 border-amber-700/60 text-amber-100'
                    : 'bg-sky-950/30 border-sky-800/60 text-sky-100'
                }`}
              >
                <Lightbulb
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    activeHint.type === 'warning' ? 'text-amber-400' : 'text-sky-400'
                  }`}
                />
                <div>
                  <span className="font-semibold mr-2">[{activeHint.title}]</span>
                  <span className="text-slate-300">{activeHint.content}</span>
                </div>
              </div>
            )}
            <div className="lg:col-span-4 bg-slate-900/80 border border-slate-800 rounded-xl px-3.5 py-2.5 text-[0.7rem] flex items-center justify-between text-slate-300">
              <span>{rules.label}</span>
              <span className="font-mono text-sky-400">
                进度 {currentDayNum}/{playableTotal} 日
              </span>
            </div>
          </div>

          {/* Auto Stop-Loss Triggered Notification */}
          {portfolio.lastStopLossEvent && (
            <div
              className={`rounded-xl px-4 py-2.5 border text-xs flex items-center gap-2 ${
                portfolio.lastStopLossEvent.blockedByLimitDown
                  ? 'bg-rose-950/70 border-rose-600 text-rose-100'
                  : 'bg-orange-950/60 border-orange-600/80 text-orange-100'
              }`}
            >
              <AlertTriangle className="w-4 h-4 shrink-0 text-orange-400" />
              {portfolio.lastStopLossEvent.blockedByLimitDown ? (
                <span>
                  <strong>一字跌停板流动性危机！</strong>今日开盘即封死跌停，尽管你设定了{' '}
                  {rules.currencySymbol}
                  {portfolio.lastStopLossEvent.triggerPrice.toFixed(2)}{' '}
                  止损单，但因盘口无买盘<strong>未能成交</strong>！请牢记个股分散与轻仓的重要性。
                </span>
              ) : (
                <span>
                  <strong>自动止损已触发！</strong>以 {rules.currencySymbol}
                  {portfolio.lastStopLossEvent.fillPrice.toFixed(2)} 卖出{' '}
                  {portfolio.lastStopLossEvent.shares} 股，实现盈亏{' '}
                  <strong className="font-mono">
                    {portfolio.lastStopLossEvent.pnl >= 0 ? '+' : ''}
                    {rules.currencySymbol}
                    {portfolio.lastStopLossEvent.pnl.toFixed(2)}
                  </strong>
                  （如遇低开跳空，按开盘价真实成交）。
                </span>
              )}
            </div>
          )}

          {/* Main Workbench Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            {/* Left Column: Chart + Controls + Equity Curve */}
            <div className="lg:col-span-8 flex flex-col gap-3">
              {/* Chart Card */}
              <div className="bg-slate-900/80 border border-slate-800 rounded-xl overflow-hidden flex flex-col">
                {/* Market HUD Header */}
                <div className="px-4 py-2.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-900">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-bold text-sm text-slate-100">
                      {scenario.codeAlias}
                    </span>
                    <span
                      className={`text-lg font-black font-mono ${
                        dailyChangePct >= 0 ? upText : downText
                      }`}
                    >
                      {rules.currencySymbol}
                      {currentCandle.close.toFixed(2)}
                    </span>
                    <span
                      className={`text-xs font-mono font-semibold px-1.5 py-0.5 rounded ${
                        dailyChangePct >= 0
                          ? cnColors
                            ? 'bg-rose-500/15 text-rose-400'
                            : 'bg-emerald-500/15 text-emerald-400'
                          : cnColors
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-rose-500/15 text-rose-400'
                      }`}
                    >
                      {dailyChangePct >= 0 ? '+' : ''}
                      {dailyChangePct.toFixed(2)}%
                    </span>
                    {limitUpSealed && (
                      <span className="text-[0.7rem] font-bold px-2 py-0.5 rounded bg-rose-600 text-white">
                        涨停板 (不可买入)
                      </span>
                    )}
                    {limitDownSealed && (
                      <span className="text-[0.7rem] font-bold px-2 py-0.5 rounded bg-emerald-600 text-white">
                        跌停板 (不可卖出)
                      </span>
                    )}
                    <span className="text-[0.7rem] text-slate-400 hidden sm:inline font-mono">
                      开 {currentCandle.open.toFixed(2)} · 高 {currentCandle.high.toFixed(2)} · 低{' '}
                      {currentCandle.low.toFixed(2)}
                      {limits.limitUp !== null && limits.limitDown !== null && (
                        <> · 涨跌停 {limits.limitDown.toFixed(2)}/{limits.limitUp.toFixed(2)}</>
                      )}
                    </span>
                  </div>

                  {/* Indicator switches */}
                  <div className="flex items-center gap-1.5 text-[0.7rem]">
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

                {/* Candlestick Chart Canvas */}
                <div className="h-[370px] sm:h-[400px] w-full">
                  <CandlestickChart
                    candles={visibleCandles}
                    trades={portfolio.trades}
                    avgCost={portfolio.avgCost}
                    shares={portfolio.shares}
                    stopLossPrice={portfolio.stopLossPrice}
                    showMA={showMA}
                    showBoll={showBoll}
                    cnColors={cnColors}
                    currencySymbol={rules.currencySymbol}
                    palette={chartPalette}
                    fontSizePx={appearance.fontSizePx}
                  />
                </div>

                {/* Playback Toolbar */}
                <div className="px-4 py-2.5 border-t border-slate-800 bg-slate-900 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isFinished}
                      onClick={stepOneDay}
                      className="px-3.5 py-2 rounded-lg text-xs font-bold bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white flex items-center gap-1.5 transition"
                      title="快捷键：空格键 Space"
                    >
                      <SkipForward className="w-4 h-4" /> 下一交易日
                    </button>
                    <button
                      type="button"
                      disabled={isFinished}
                      onClick={() => setIsPlaying((p) => !p)}
                      className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition disabled:opacity-40 ${
                        isPlaying
                          ? 'bg-amber-600/20 border-amber-500 text-amber-300'
                          : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                      }`}
                    >
                      {isPlaying ? (
                        <>
                          <Pause className="w-3.5 h-3.5" /> 暂停
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" /> 自动推进
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={isFinished}
                      onClick={() => stepMultipleDays(5)}
                      className="px-2.5 py-2 rounded-lg text-xs bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 flex items-center gap-1"
                    >
                      <FastForward className="w-3.5 h-3.5" /> +5日
                    </button>
                    <select
                      value={playSpeedMs}
                      onChange={(e) => setPlaySpeedMs(Number(e.target.value))}
                      className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-300"
                      aria-label="自动播放速度"
                    >
                      <option value={1400}>慢速</option>
                      <option value={850}>标准</option>
                      <option value={380}>快速</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => resetScenario(scenarioIdx)}
                      className="px-2.5 py-2 rounded-lg text-xs bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center gap-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> 重玩
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsPlaying(false);
                        setShowReview(true);
                      }}
                      className="px-3 py-2 rounded-lg text-xs font-semibold bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/50 text-emerald-300 flex items-center gap-1"
                    >
                      <Flag className="w-3.5 h-3.5" /> 结束并复盘
                    </button>
                  </div>
                </div>
              </div>

              {/* Equity Comparison Chart */}
              <EquityChart
                points={portfolio.equityCurve}
                initialCash={portfolio.initialCash}
                showMA={showMaStrategy}
                onToggleMA={() => setShowMaStrategy((v) => !v)}
                palette={chartPalette}
              />
            </div>

            {/* Right Column: Account Summary + Order Panel + Ledger */}
            <div className="lg:col-span-4 flex flex-col gap-3">
              {/* Portfolio KPI Card */}
              <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-baseline justify-between">
                  <div>
                    <div className="text-xs text-slate-400">总资产净值</div>
                    <div className="text-2xl font-black font-mono text-slate-100 mt-0.5">
                      {rules.currencySymbol}
                      {totalEquity.toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-slate-400">累计收益率</div>
                    <div
                      className={`text-lg font-bold font-mono ${
                        totalReturnPct >= 0 ? upText : downText
                      }`}
                    >
                      {totalReturnPct >= 0 ? '+' : ''}
                      {totalReturnPct.toFixed(2)}%
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800 text-xs">
                  <div className="bg-slate-950/70 rounded-lg p-2">
                    <div className="text-slate-500 text-[0.7rem]">可用现金</div>
                    <div className="font-mono font-semibold text-slate-200 mt-0.5">
                      {rules.currencySymbol}
                      {portfolio.cash.toLocaleString(undefined, {
                        maximumFractionDigits: 0,
                      })}
                    </div>
                  </div>
                  <div className="bg-slate-950/70 rounded-lg p-2">
                    <div className="text-slate-500 text-[0.7rem]">持仓 / 成本</div>
                    <div className="font-mono font-semibold text-slate-200 mt-0.5">
                      {portfolio.shares} 股
                      {portfolio.shares > 0 && (
                        <span className="text-slate-400 text-[0.65rem] ml-1">
                          @{portfolio.avgCost.toFixed(2)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="bg-slate-950/70 rounded-lg p-2">
                    <div className="text-slate-500 text-[0.7rem]">持仓浮盈</div>
                    <div
                      className={`font-mono font-semibold mt-0.5 ${
                        unrealizedPnl >= 0 ? upText : downText
                      }`}
                    >
                      {portfolio.shares > 0
                        ? `${unrealizedPnl >= 0 ? '+' : ''}${rules.currencySymbol}${unrealizedPnl.toFixed(0)} (${unrealizedPnlPct >= 0 ? '+' : ''}${unrealizedPnlPct}%)`
                        : '--'}
                    </div>
                  </div>
                  <div className="bg-slate-950/70 rounded-lg p-2">
                    <div className="text-slate-500 text-[0.7rem]">当前回撤</div>
                    <div className="font-mono font-semibold text-amber-300 mt-0.5">
                      {latestDrawdown.toFixed(2)}%
                    </div>
                  </div>
                </div>
              </div>

              {/* Order Entry & Risk Calculator */}
              <OrderPanel
                state={portfolio}
                candle={currentCandle}
                rules={rules}
                isFinished={isFinished}
                onOrder={handleOrder}
                onUpdateStopLoss={handleUpdateStopLoss}
                errorMsg={errorMsg}
              />

              {/* Trade Ledger */}
              <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 flex-1 flex flex-col min-h-[175px] max-h-[260px]">
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-semibold text-slate-200">
                    成交明细 ({portfolio.trades.length})
                  </span>
                  <span className="text-[0.7rem] text-slate-500">
                    按空格键 Space 快速下一日
                  </span>
                </div>
                {portfolio.trades.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center text-xs text-slate-500 px-4">
                    <p>暂无成交记录。</p>
                    <p className="mt-1 text-[0.7rem]">
                      先观察左侧 K 线与 MA20 位置，决定买入或按「下一交易日」空仓等待。
                    </p>
                  </div>
                ) : (
                  <div className="overflow-y-auto space-y-1.5 pr-1">
                    {[...portfolio.trades].reverse().map((t) => (
                      <div
                        key={t.id}
                        className="bg-slate-950/80 border border-slate-800/80 rounded-lg px-2.5 py-2 text-[0.7rem] flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`font-bold px-1.5 py-0.5 rounded text-[0.65rem] ${
                                t.side === 'BUY'
                                  ? 'bg-sky-500/20 text-sky-300'
                                  : t.isStopLossAuto
                                    ? 'bg-orange-500/20 text-orange-300'
                                    : 'bg-amber-500/20 text-amber-300'
                              }`}
                            >
                              {t.side === 'BUY'
                                ? '买入'
                                : t.isStopLossAuto
                                  ? '自动止损'
                                  : '卖出'}
                            </span>
                            <span className="font-mono text-slate-200">
                              {t.shares}股 @ {rules.currencySymbol}
                              {t.price.toFixed(2)}
                            </span>
                          </div>
                          <div className="text-[0.65rem] text-slate-500 mt-0.5">
                            第 {t.barIndex - scenario.warmUpBars + 1} 日 · 费用{' '}
                            {rules.currencySymbol}
                            {t.fees.totalFee.toFixed(1)}
                          </div>
                        </div>
                        <div className="text-right font-mono">
                          {t.realizedPnl !== null ? (
                            <div
                              className={`font-semibold ${
                                t.realizedPnl >= 0 ? upText : downText
                              }`}
                            >
                              {t.realizedPnl >= 0 ? '+' : ''}
                              {rules.currencySymbol}
                              {t.realizedPnl.toFixed(0)}
                              <div className="text-[0.65rem]">
                                ({t.realizedPnlPct !== null && t.realizedPnlPct >= 0 ? '+' : ''}
                                {t.realizedPnlPct}%)
                              </div>
                            </div>
                          ) : (
                            <div className="text-slate-400">
                              -{rules.currencySymbol}
                              {Math.abs(t.netCashFlow).toFixed(0)}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </main>
      )}

      {/* Review Modal */}
      {showReview && (
        <ReviewModal
          scenario={scenario}
          report={reviewReport}
          rules={rules}
          hasNextScenario={scenarioIdx < scenarios.length - 1}
          onClose={() => setShowReview(false)}
          onReplay={() => resetScenario(scenarioIdx)}
          onNextScenario={() => resetScenario(scenarioIdx + 1)}
        />
      )}
    </div>
  );
}
export default App;

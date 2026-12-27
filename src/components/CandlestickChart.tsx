import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ColorType,
  CrosshairMode,
  LineStyle,
  createChart,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type SeriesMarker,
  type Time,
} from 'lightweight-charts';
import { calcBollinger, calcSMA } from '../engine/indicators';
import type { TradeRecord } from '../engine/types';
import type { ChartPalette } from '../theme/appearance';

export interface ChartCandleInput {
  time: string | number;
  label?: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface CandlestickChartProps {
  candles: ChartCandleInput[];
  trades: TradeRecord[];
  avgCost: number;
  shares: number;
  stopLossPrice: number | null;
  showMA: boolean;
  showBoll: boolean;
  cnColors: boolean; // true = 红涨绿跌 (A股习惯), false = 绿涨红跌 (国际习惯)
  currencySymbol: string;
  palette: ChartPalette;
  fontSizePx: number;
  isIntraday?: boolean;
  priceDecimals?: number;
}

interface BarSnapshot {
  index: number;
  candle: ChartCandleInput;
  displayTime: string;
  prevClose: number | null;
  ma5?: number;
  ma20?: number;
  ma60?: number;
  bollUpper?: number;
  bollMiddle?: number;
  bollLower?: number;
  trades: TradeRecord[];
}

interface HoverState {
  x: number;
  y: number;
  containerW: number;
  containerH: number;
  snapshot: BarSnapshot;
}

function formatVolume(vol: number): string {
  if (vol >= 1e8) return `${(vol / 1e8).toFixed(2)}亿`;
  if (vol >= 1e4) return `${(vol / 1e4).toFixed(1)}万`;
  return String(Math.round(vol));
}

export function CandlestickChart({
  candles,
  trades,
  avgCost,
  shares,
  stopLossPrice,
  showMA,
  showBoll,
  cnColors,
  currencySymbol,
  palette,
  fontSizePx,
  isIntraday = false,
  priceDecimals = 2,
}: CandlestickChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const ma5Ref = useRef<ISeriesApi<'Line'> | null>(null);
  const ma20Ref = useRef<ISeriesApi<'Line'> | null>(null);
  const ma60Ref = useRef<ISeriesApi<'Line'> | null>(null);
  const bollUpRef = useRef<ISeriesApi<'Line'> | null>(null);
  const bollLowRef = useRef<ISeriesApi<'Line'> | null>(null);
  const costLineRef = useRef<IPriceLine | null>(null);
  const slLineRef = useRef<IPriceLine | null>(null);

  // Precompute indicators & bar lookup table synchronously so frame 1 and crosshair hover are always in sync
  const { ma5Data, ma20Data, ma60Data, bollData, barLookup } = useMemo(() => {
    const asCandles = candles.map((c) => ({ ...c, time: String(c.time) }));
    const ma5 = calcSMA(asCandles, 5);
    const ma20 = calcSMA(asCandles, 20);
    const ma60 = calcSMA(asCandles, 60);
    const boll = calcBollinger(asCandles, 20, 2);

    const ma5Map = new Map(ma5.map((p) => [p.time, p.value]));
    const ma20Map = new Map(ma20.map((p) => [p.time, p.value]));
    const ma60Map = new Map(ma60.map((p) => [p.time, p.value]));
    const bollMap = new Map(boll.map((p) => [p.time, p]));
    const tradesByTime = new Map<string, TradeRecord[]>();
    for (const t of trades) {
      const list = tradesByTime.get(t.time) ?? [];
      list.push(t);
      tradesByTime.set(t.time, list);
    }

    const lookup = new Map<string, BarSnapshot>();
    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      const key = String(c.time);
      const b = bollMap.get(key);
      lookup.set(key, {
        index: i,
        candle: c,
        displayTime: c.label ?? key,
        prevClose: i > 0 ? candles[i - 1].close : null,
        ma5: ma5Map.get(key),
        ma20: ma20Map.get(key),
        ma60: ma60Map.get(key),
        bollUpper: b?.upper,
        bollMiddle: b?.middle,
        bollLower: b?.lower,
        trades: tradesByTime.get(key) ?? [],
      });
    }
    return {
      ma5Data: ma5,
      ma20Data: ma20,
      ma60Data: ma60,
      bollData: boll,
      barLookup: lookup,
    };
  }, [candles, trades]);

  // Lookup map kept in a ref so the crosshair handler always reads fresh bar/indicator data without remounting
  const barLookupRef = useRef<Map<string, BarSnapshot>>(barLookup);
  barLookupRef.current = barLookup;
  const [hover, setHover] = useState<HoverState | null>(null);

  const upColor = cnColors ? '#ef4444' : '#22c55e';
  const downColor = cnColors ? '#22c55e' : '#ef4444';
  const upTextClass = cnColors ? 'text-rose-400' : 'text-emerald-400';
  const downTextClass = cnColors ? 'text-emerald-400' : 'text-rose-400';

  // Mount chart once
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: '#0b1120' },
        textColor: '#94a3b8',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: '#1e293b' },
        horzLines: { color: '#1e293b' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: '#64748b',
          labelBackgroundColor: '#1e293b',
          style: LineStyle.Dashed,
        },
        horzLine: {
          color: '#64748b',
          labelBackgroundColor: '#1e293b',
          style: LineStyle.Dashed,
        },
      },
      rightPriceScale: {
        borderColor: '#1e293b',
        scaleMargins: { top: 0.1, bottom: 0.24 },
      },
      timeScale: {
        borderColor: '#1e293b',
        rightOffset: 6,
        barSpacing: 9,
      },
      width: el.clientWidth,
      height: el.clientHeight || 400,
    });

    const candleSeries = chart.addCandlestickSeries({
      upColor,
      downColor,
      borderVisible: false,
      wickUpColor: upColor,
      wickDownColor: downColor,
    });

    const volumeSeries = chart.addHistogramSeries({
      priceFormat: { type: 'volume' },
      priceScaleId: '',
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.8, bottom: 0 },
    });

    const ma5 = chart.addLineSeries({
      color: '#f59e0b',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
    });
    const ma20 = chart.addLineSeries({
      color: '#38bdf8',
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
    });
    const ma60 = chart.addLineSeries({
      color: '#c084fc',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    const bollUp = chart.addLineSeries({
      color: 'rgba(148, 163, 184, 0.55)',
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      priceLineVisible: false,
      lastValueVisible: false,
    });
    const bollLow = chart.addLineSeries({
      color: 'rgba(148, 163, 184, 0.55)',
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;
    ma5Ref.current = ma5;
    ma20Ref.current = ma20;
    ma60Ref.current = ma60;
    bollUpRef.current = bollUp;
    bollLowRef.current = bollLow;

    // Crosshair hover subscription for live K-line coordinate tooltip
    chart.subscribeCrosshairMove((param) => {
      if (
        !param.point ||
        !param.time ||
        param.point.x < 0 ||
        param.point.y < 0 ||
        param.point.x > el.clientWidth ||
        param.point.y > el.clientHeight
      ) {
        setHover(null);
        return;
      }

      const key =
        typeof param.time === 'string'
          ? param.time
          : typeof param.time === 'object' && 'year' in param.time
            ? `${param.time.year}-${String(param.time.month).padStart(2, '0')}-${String(param.time.day).padStart(2, '0')}`
            : String(param.time);

      const snapshot = barLookupRef.current.get(key);
      if (!snapshot) {
        setHover(null);
        return;
      }

      setHover({
        x: param.point.x,
        y: param.point.y,
        containerW: el.clientWidth,
        containerH: el.clientHeight,
        snapshot,
      });
    });

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          chart.applyOptions({ width, height });
        }
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
    };
  }, []);

  // Update chart layout colors & axis font size dynamically when theme or font size changes
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: palette.background },
        textColor: palette.text,
        fontSize: Math.max(10, Math.round(fontSizePx * 0.72)),
      },
      grid: {
        vertLines: { color: palette.grid },
        horzLines: { color: palette.grid },
      },
      crosshair: {
        vertLine: {
          color: palette.crosshair,
          labelBackgroundColor: palette.crosshairLabelBg,
        },
        horzLine: {
          color: palette.crosshair,
          labelBackgroundColor: palette.crosshairLabelBg,
        },
      },
      rightPriceScale: { borderColor: palette.border },
      timeScale: {
        borderColor: palette.border,
        timeVisible: isIntraday,
        secondsVisible: false,
      },
    });
  }, [palette, fontSizePx, isIntraday]);

  // Update color convention & price precision (2 for stocks, 3 for ETFs) when toggled
  useEffect(() => {
    if (!candleSeriesRef.current) return;
    candleSeriesRef.current.applyOptions({
      upColor,
      downColor,
      wickUpColor: upColor,
      wickDownColor: downColor,
      priceFormat: {
        type: 'price',
        precision: priceDecimals,
        minMove: priceDecimals === 3 ? 0.001 : 0.01,
      },
    });
  }, [upColor, downColor, priceDecimals]);

  // Update series data, indicators, markers, and price lines
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    const volumeSeries = volumeSeriesRef.current;
    if (!candleSeries || !volumeSeries) return;

    candleSeries.setData(
      candles.map((c) => ({
        time: c.time as Time,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      })),
    );

    volumeSeries.setData(
      candles.map((c) => ({
        time: c.time as Time,
        value: c.volume,
        color:
          c.close >= c.open
            ? cnColors
              ? 'rgba(239, 68, 68, 0.35)'
              : 'rgba(34, 197, 94, 0.35)'
            : cnColors
              ? 'rgba(34, 197, 94, 0.35)'
              : 'rgba(239, 68, 68, 0.35)',
      })),
    );

    const toChartTime = (raw: string | number): Time => {
      if (typeof raw === 'number') return raw as Time;
      if (/^\d+$/.test(raw)) return Number(raw) as Time;
      return raw as Time;
    };

    if (showMA) {
      ma5Ref.current?.setData(
        ma5Data.map((p) => ({ time: toChartTime(p.time), value: p.value })),
      );
      ma20Ref.current?.setData(
        ma20Data.map((p) => ({ time: toChartTime(p.time), value: p.value })),
      );
      ma60Ref.current?.setData(
        ma60Data.map((p) => ({ time: toChartTime(p.time), value: p.value })),
      );
    } else {
      ma5Ref.current?.setData([]);
      ma20Ref.current?.setData([]);
      ma60Ref.current?.setData([]);
    }

    if (showBoll) {
      bollUpRef.current?.setData(
        bollData.map((p) => ({ time: toChartTime(p.time), value: p.upper })),
      );
      bollLowRef.current?.setData(
        bollData.map((p) => ({ time: toChartTime(p.time), value: p.lower })),
      );
    } else {
      bollUpRef.current?.setData([]);
      bollLowRef.current?.setData([]);
    }

    // Trade markers
    const visibleTimes = new Set(candles.map((c) => String(c.time)));
    const markers: SeriesMarker<Time>[] = trades
      .filter((t) => visibleTimes.has(t.time))
      .map((t) => ({
        time: toChartTime(t.time),
        position: t.side === 'BUY' ? 'belowBar' : 'aboveBar',
        color:
          t.side === 'BUY'
            ? '#38bdf8'
            : t.isStopLossAuto
              ? '#f97316'
              : '#eab308',
        shape: t.side === 'BUY' ? 'arrowUp' : 'arrowDown',
        text: t.side === 'BUY' ? '买' : t.isStopLossAuto ? '止损' : '卖',
      }));
    candleSeries.setMarkers(markers);

    // Position cost & stop-loss price lines
    if (costLineRef.current) {
      candleSeries.removePriceLine(costLineRef.current);
      costLineRef.current = null;
    }
    if (shares > 0 && avgCost > 0) {
      costLineRef.current = candleSeries.createPriceLine({
        price: avgCost,
        color: '#38bdf8',
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: true,
        title: `成本 ${currencySymbol}${avgCost.toFixed(2)}`,
      });
    }

    if (slLineRef.current) {
      candleSeries.removePriceLine(slLineRef.current);
      slLineRef.current = null;
    }
    if (shares > 0 && stopLossPrice !== null && stopLossPrice > 0) {
      slLineRef.current = candleSeries.createPriceLine({
        price: stopLossPrice,
        color: '#f97316',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: `止损 ${currencySymbol}${stopLossPrice.toFixed(2)}`,
      });
    }
  }, [candles, trades, ma5Data, ma20Data, ma60Data, bollData, avgCost, shares, stopLossPrice, showMA, showBoll, cnColors, currencySymbol]);

  // Top-left live indicator bar (shows hovered bar or latest bar)
  const latestCandle = candles[candles.length - 1];
  const activeSnap =
    hover?.snapshot ??
    (latestCandle ? barLookup.get(String(latestCandle.time)) ?? null : null);

  // Floating tooltip position clamped cleanly inside the chart canvas
  const tooltipWidth = 216;
  const tooltipEstHeight = 205;
  let tooltipLeft = 12;
  let tooltipTop = 12;
  if (hover) {
    const placeLeft = hover.x + tooltipWidth + 24 > hover.containerW;
    tooltipLeft = placeLeft
      ? Math.max(8, hover.x - tooltipWidth - 16)
      : hover.x + 16;
    tooltipTop = Math.min(
      Math.max(32, hover.y - 24),
      Math.max(32, hover.containerH - tooltipEstHeight - 12),
    );
  }

  const renderHoverTooltip = () => {
    if (!hover) return null;
    const { candle, prevClose, ma5, ma20, ma60, bollUpper, bollMiddle, bollLower, trades: barTrades } =
      hover.snapshot;
    const changeAmt = prevClose !== null ? candle.close - prevClose : candle.close - candle.open;
    const changePct =
      prevClose !== null && prevClose > 0
        ? (changeAmt / prevClose) * 100
        : candle.open > 0
          ? ((candle.close - candle.open) / candle.open) * 100
          : 0;
    const amplitudePct =
      prevClose !== null && prevClose > 0
        ? ((candle.high - candle.low) / prevClose) * 100
        : ((candle.high - candle.low) / Math.max(0.01, candle.open)) * 100;
    const isUp = changeAmt >= 0;
    const colorCls = isUp ? upTextClass : downTextClass;

    return (
      <div
        className="pointer-events-none absolute z-20 w-[14rem] rounded-xl border border-slate-700/90 bg-slate-950/92 backdrop-blur-md px-3 py-2.5 text-[0.72rem] shadow-2xl transition-[left,top] duration-75"
        style={{ left: `${tooltipLeft}px`, top: `${tooltipTop}px` }}
      >
        {/* Date & Change */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-1.5 mb-1.5">
          <span className="font-mono font-semibold text-slate-200">
            {hover.snapshot.displayTime}
          </span>
          <span className={`font-mono font-bold ${colorCls}`}>
            {changePct >= 0 ? '+' : ''}
            {changePct.toFixed(2)}%
          </span>
        </div>

        {/* OHLC Grid */}
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono">
          <div className="flex justify-between">
            <span className="text-slate-500">开盘</span>
            <span className="text-slate-200">
              {currencySymbol}
              {candle.open.toFixed(priceDecimals)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">收盘</span>
            <span className={`font-semibold ${colorCls}`}>
              {currencySymbol}
              {candle.close.toFixed(priceDecimals)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">最高</span>
            <span className={upTextClass}>
              {currencySymbol}
              {candle.high.toFixed(priceDecimals)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">最低</span>
            <span className={downTextClass}>
              {currencySymbol}
              {candle.low.toFixed(priceDecimals)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">涨跌</span>
            <span className={colorCls}>
              {changeAmt >= 0 ? '+' : ''}
              {changeAmt.toFixed(priceDecimals)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">振幅</span>
            <span className="text-slate-300">{amplitudePct.toFixed(2)}%</span>
          </div>
        </div>

        {/* Volume */}
        <div className="mt-1.5 pt-1.5 border-t border-slate-800/80 flex justify-between font-mono">
          <span className="text-slate-500">成交量</span>
          <span className="text-slate-200">{formatVolume(candle.volume)}</span>
        </div>

        {/* MA Values */}
        {showMA && (ma5 !== undefined || ma20 !== undefined || ma60 !== undefined) && (
          <div className="mt-1.5 pt-1.5 border-t border-slate-800/80 flex flex-wrap gap-x-2.5 gap-y-0.5 font-mono text-[0.65rem]">
            {ma5 !== undefined && (
              <span className="text-amber-400">MA5 {ma5.toFixed(2)}</span>
            )}
            {ma20 !== undefined && (
              <span className="text-sky-400">MA20 {ma20.toFixed(2)}</span>
            )}
            {ma60 !== undefined && (
              <span className="text-purple-400">MA60 {ma60.toFixed(2)}</span>
            )}
          </div>
        )}

        {/* Bollinger Values */}
        {showBoll && bollUpper !== undefined && bollMiddle !== undefined && bollLower !== undefined && (
          <div className="mt-1 pt-1 border-t border-slate-800/80 flex flex-wrap gap-x-2 gap-y-0.5 font-mono text-[0.65rem] text-slate-300">
            <span>上 {bollUpper.toFixed(2)}</span>
            <span>中 {bollMiddle.toFixed(2)}</span>
            <span>下 {bollLower.toFixed(2)}</span>
          </div>
        )}

        {/* Trade executions on this candle */}
        {barTrades.length > 0 && (
          <div className="mt-1.5 pt-1.5 border-t border-slate-800/80 space-y-0.5">
            {barTrades.map((t) => (
              <div
                key={t.id}
                className={`text-[0.65rem] font-medium ${
                  t.side === 'BUY'
                    ? 'text-sky-300'
                    : t.isStopLossAuto
                      ? 'text-orange-300'
                      : 'text-amber-300'
                }`}
              >
                {t.side === 'BUY' ? '▲ 买入' : t.isStopLossAuto ? '▼ 自动止损' : '▼ 卖出'}{' '}
                {t.shares}股 @ {currencySymbol}
                {t.price.toFixed(2)}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="relative w-full h-full min-h-[340px]">
      {/* Compact top-left live OHLC & MA legend strip */}
      {activeSnap && (
        <div className="pointer-events-none absolute top-1.5 left-2.5 z-10 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[0.68rem] font-mono bg-slate-950/70 backdrop-blur-sm px-2 py-0.5 rounded border border-slate-800/70">
          <span className="text-slate-400">{activeSnap.displayTime}</span>
          <span className="text-slate-300">
            开 {activeSnap.candle.open.toFixed(priceDecimals)}
          </span>
          <span className={upTextClass}>
            高 {activeSnap.candle.high.toFixed(priceDecimals)}
          </span>
          <span className={downTextClass}>
            低 {activeSnap.candle.low.toFixed(priceDecimals)}
          </span>
          <span className="text-slate-100">
            收 {activeSnap.candle.close.toFixed(priceDecimals)}
          </span>
          <span className="text-slate-400">
            量 {formatVolume(activeSnap.candle.volume)}
          </span>
          {showMA && activeSnap.ma5 !== undefined && (
            <span className="text-amber-400">MA5:{activeSnap.ma5.toFixed(priceDecimals)}</span>
          )}
          {showMA && activeSnap.ma20 !== undefined && (
            <span className="text-sky-400">MA20:{activeSnap.ma20.toFixed(priceDecimals)}</span>
          )}
          {showMA && activeSnap.ma60 !== undefined && (
            <span className="text-purple-400">MA60:{activeSnap.ma60.toFixed(priceDecimals)}</span>
          )}
        </div>
      )}

      {/* Floating Crosshair Coordinate Tooltip */}
      {renderHoverTooltip()}

      {/* Chart Canvas Container */}
      <div ref={containerRef} className="w-full h-full min-h-[340px]" />
    </div>
  );
}

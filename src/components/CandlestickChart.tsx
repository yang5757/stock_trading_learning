import { useEffect, useRef } from 'react';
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
import type { Candle, TradeRecord } from '../engine/types';

interface CandlestickChartProps {
  candles: Candle[];
  trades: TradeRecord[];
  avgCost: number;
  shares: number;
  stopLossPrice: number | null;
  showMA: boolean;
  showBoll: boolean;
  cnColors: boolean; // true = 红涨绿跌 (A股习惯), false = 绿涨红跌 (国际习惯)
  currencySymbol: string;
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

  const upColor = cnColors ? '#ef4444' : '#22c55e';
  const downColor = cnColors ? '#22c55e' : '#ef4444';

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
        vertLine: { color: '#475569', labelBackgroundColor: '#334155' },
        horzLine: { color: '#475569', labelBackgroundColor: '#334155' },
      },
      rightPriceScale: {
        borderColor: '#1e293b',
        scaleMargins: { top: 0.08, bottom: 0.24 },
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

  // Update color convention when toggled
  useEffect(() => {
    if (!candleSeriesRef.current) return;
    candleSeriesRef.current.applyOptions({
      upColor,
      downColor,
      wickUpColor: upColor,
      wickDownColor: downColor,
    });
  }, [upColor, downColor]);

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

    if (showMA) {
      ma5Ref.current?.setData(
        calcSMA(candles, 5).map((p) => ({ time: p.time as Time, value: p.value })),
      );
      ma20Ref.current?.setData(
        calcSMA(candles, 20).map((p) => ({ time: p.time as Time, value: p.value })),
      );
      ma60Ref.current?.setData(
        calcSMA(candles, 60).map((p) => ({ time: p.time as Time, value: p.value })),
      );
    } else {
      ma5Ref.current?.setData([]);
      ma20Ref.current?.setData([]);
      ma60Ref.current?.setData([]);
    }

    if (showBoll) {
      const boll = calcBollinger(candles, 20, 2);
      bollUpRef.current?.setData(
        boll.map((p) => ({ time: p.time as Time, value: p.upper })),
      );
      bollLowRef.current?.setData(
        boll.map((p) => ({ time: p.time as Time, value: p.lower })),
      );
    } else {
      bollUpRef.current?.setData([]);
      bollLowRef.current?.setData([]);
    }

    // Trade markers
    const visibleTimes = new Set(candles.map((c) => c.time));
    const markers: SeriesMarker<Time>[] = trades
      .filter((t) => visibleTimes.has(t.time))
      .map((t) => ({
        time: t.time as Time,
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
  }, [candles, trades, avgCost, shares, stopLossPrice, showMA, showBoll, cnColors, currencySymbol]);

  return <div ref={containerRef} className="w-full h-full min-h-[340px]" />;
}

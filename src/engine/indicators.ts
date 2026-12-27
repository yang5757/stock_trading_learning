import type { Candle } from './types';

export interface IndicatorPoint {
  time: string;
  value: number;
}

export interface BollingerPoint {
  time: string;
  upper: number;
  middle: number;
  lower: number;
}

export interface MacdPoint {
  time: string;
  dif: number;
  dea: number;
  hist: number;
}

export function calcSMA(candles: Candle[], period: number): IndicatorPoint[] {
  const result: IndicatorPoint[] = [];
  if (period <= 0 || candles.length < period) return result;
  let sum = 0;
  for (let i = 0; i < candles.length; i++) {
    sum += candles[i].close;
    if (i >= period) {
      sum -= candles[i - period].close;
    }
    if (i >= period - 1) {
      result.push({
        time: candles[i].time,
        value: Number((sum / period).toFixed(3)),
      });
    }
  }
  return result;
}

export function calcEMAValues(values: number[], period: number): number[] {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const ema: number[] = [values[0]];
  for (let i = 1; i < values.length; i++) {
    ema.push(values[i] * k + ema[i - 1] * (1 - k));
  }
  return ema;
}

export function calcBollinger(
  candles: Candle[],
  period = 20,
  mult = 2,
): BollingerPoint[] {
  const result: BollingerPoint[] = [];
  if (candles.length < period) return result;
  for (let i = period - 1; i < candles.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) {
      sum += candles[j].close;
    }
    const mean = sum / period;
    let variance = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const diff = candles[j].close - mean;
      variance += diff * diff;
    }
    const std = Math.sqrt(variance / period);
    result.push({
      time: candles[i].time,
      middle: Number(mean.toFixed(3)),
      upper: Number((mean + mult * std).toFixed(3)),
      lower: Number((mean - mult * std).toFixed(3)),
    });
  }
  return result;
}

export function calcMACD(
  candles: Candle[],
  fast = 12,
  slow = 26,
  signal = 9,
): MacdPoint[] {
  if (candles.length === 0) return [];
  const closes = candles.map((c) => c.close);
  const emaFast = calcEMAValues(closes, fast);
  const emaSlow = calcEMAValues(closes, slow);
  const difSeries = closes.map((_, i) => emaFast[i] - emaSlow[i]);
  const deaSeries = calcEMAValues(difSeries, signal);

  return candles.map((c, i) => ({
    time: c.time,
    dif: Number(difSeries[i].toFixed(4)),
    dea: Number(deaSeries[i].toFixed(4)),
    hist: Number(((difSeries[i] - deaSeries[i]) * 2).toFixed(4)),
  }));
}

export function calcRSI(candles: Candle[], period = 14): IndicatorPoint[] {
  const result: IndicatorPoint[] = [];
  if (candles.length <= period) return result;

  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const delta = candles[i].close - candles[i - 1].close;
    if (delta >= 0) avgGain += delta;
    else avgLoss += Math.abs(delta);
  }
  avgGain /= period;
  avgLoss /= period;

  const firstRsi = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  result.push({ time: candles[period].time, value: Number(firstRsi.toFixed(2)) });

  for (let i = period + 1; i < candles.length; i++) {
    const delta = candles[i].close - candles[i - 1].close;
    const gain = delta > 0 ? delta : 0;
    const loss = delta < 0 ? Math.abs(delta) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    const rsi = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    result.push({ time: candles[i].time, value: Number(rsi.toFixed(2)) });
  }
  return result;
}

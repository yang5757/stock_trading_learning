import { useEffect, useState } from 'react';
import { AlertTriangle, ShieldCheck, TrendingDown, TrendingUp } from 'lucide-react';
import {
  estimateOrderRisk,
  getMaxBuyableShares,
  getSellableShares,
  getTotalEquity,
  round2,
} from '../engine/tradingEngine';
import type { Candle, MarketRules, OrderSide, PortfolioState } from '../engine/types';

interface OrderPanelProps {
  state: PortfolioState;
  candle: Candle;
  rules: MarketRules;
  isFinished: boolean;
  onOrder: (side: OrderSide, shares: number, stopLossPrice?: number | null) => void;
  onUpdateStopLoss: (stopLossPrice: number | null) => void;
  errorMsg: string | null;
}

export function OrderPanel({
  state,
  candle,
  rules,
  isFinished,
  onOrder,
  onUpdateStopLoss,
  errorMsg,
}: OrderPanelProps) {
  const [side, setSide] = useState<OrderSide>('BUY');
  const [shares, setShares] = useState<number>(0);
  const [slInput, setSlInput] = useState<string>('');

  const price = candle.close;
  const totalEquity = getTotalEquity(state, price);
  const maxBuy = getMaxBuyableShares(state.cash, price, rules);
  const sellable = getSellableShares(state, rules);

  // Keep sensible default shares when price/side changes
  useEffect(() => {
    if (side === 'BUY') {
      const quarter =
        Math.floor(maxBuy / 4 / rules.lotSize) * rules.lotSize;
      setShares(quarter > 0 ? quarter : maxBuy);
    } else {
      setShares(sellable);
    }
  }, [side, rules.lotSize]); // intentionally don't reset on every bar unless user clicks ratio

  const parsedSl =
    slInput.trim() === '' ? null : Number(slInput.trim());
  const validSl =
    parsedSl !== null && Number.isFinite(parsedSl) && parsedSl > 0
      ? parsedSl
      : null;

  const risk = estimateOrderRisk(
    totalEquity,
    price,
    side === 'BUY' ? shares : 0,
    validSl,
    rules,
  );

  const applyBuyRatio = (ratio: number) => {
    if (ratio >= 1) {
      setShares(maxBuy);
      return;
    }
    const targetBudget = state.cash * ratio;
    const qty = getMaxBuyableShares(targetBudget, price, rules);
    setShares(qty);
  };

  const applySellRatio = (ratio: number) => {
    if (ratio >= 1) {
      setShares(sellable);
      return;
    }
    const qty = Math.floor((sellable * ratio) / rules.lotSize) * rules.lotSize;
    setShares(qty > 0 ? qty : sellable);
  };

  const applyStopPct = (dropPct: number) => {
    setSlInput(round2(price * (1 - dropPct)).toFixed(2));
  };

  const handleSubmit = () => {
    if (isFinished) return;
    if (side === 'BUY') {
      onOrder('BUY', shares, validSl);
    } else {
      onOrder('SELL', shares);
    }
  };

  const riskBadgeColor =
    risk.riskOfEquityPct === null
      ? 'text-slate-400'
      : risk.riskOfEquityPct <= 2
        ? 'text-emerald-400'
        : risk.riskOfEquityPct <= 5
          ? 'text-amber-400'
          : 'text-rose-400';

  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 flex flex-col gap-3">
      {/* Buy / Sell Tabs */}
      <div className="grid grid-cols-2 gap-1.5 bg-slate-950 p-1 rounded-lg border border-slate-800">
        <button
          type="button"
          onClick={() => setSide('BUY')}
          className={`py-2 rounded-md text-sm font-semibold flex items-center justify-center gap-1.5 transition ${
            side === 'BUY'
              ? 'bg-sky-600 text-white shadow'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <TrendingUp className="w-4 h-4" /> 买入建仓
        </button>
        <button
          type="button"
          onClick={() => setSide('SELL')}
          className={`py-2 rounded-md text-sm font-semibold flex items-center justify-center gap-1.5 transition ${
            side === 'SELL'
              ? 'bg-amber-600 text-white shadow'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <TrendingDown className="w-4 h-4" /> 卖出减仓
        </button>
      </div>

      {/* Price & Available info */}
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>
          参考收盘价：
          <strong className="text-slate-100 ml-1">
            {rules.currencySymbol}
            {price.toFixed(2)}
          </strong>
        </span>
        {side === 'BUY' ? (
          <span>
            最多可买：<strong className="text-sky-400">{maxBuy}</strong> 股
          </span>
        ) : (
          <span>
            可卖：<strong className="text-amber-400">{sellable}</strong> 股
            {state.lockedShares > 0 && (
              <span className="text-rose-400 ml-1">
                (T+1锁 {state.lockedShares})
              </span>
            )}
          </span>
        )}
      </div>

      {/* Quantity input */}
      <div>
        <label className="text-xs text-slate-400 block mb-1">
          委托股数（步长 {rules.lotSize} 股）
        </label>
        <input
          type="number"
          min={0}
          step={rules.lotSize}
          value={shares}
          onChange={(e) => setShares(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm font-mono text-slate-100 focus:outline-none focus:border-sky-500"
        />
        <div className="grid grid-cols-4 gap-1.5 mt-2">
          {side === 'BUY' ? (
            <>
              {[
                { label: '1/4 仓', r: 0.25 },
                { label: '半仓', r: 0.5 },
                { label: '3/4 仓', r: 0.75 },
                { label: '满仓', r: 1 },
              ].map((b) => (
                <button
                  key={b.label}
                  type="button"
                  onClick={() => applyBuyRatio(b.r)}
                  className="text-xs py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
                >
                  {b.label}
                </button>
              ))}
            </>
          ) : (
            <>
              {[
                { label: '1/4', r: 0.25 },
                { label: '一半', r: 0.5 },
                { label: '3/4', r: 0.75 },
                { label: '全部清仓', r: 1 },
              ].map((b) => (
                <button
                  key={b.label}
                  type="button"
                  onClick={() => applySellRatio(b.r)}
                  className="text-xs py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
                >
                  {b.label}
                </button>
              ))}
            </>
          )}
        </div>
      </div>

      {/* Stop-loss discipline box */}
      {side === 'BUY' && (
        <div className="bg-slate-950/90 border border-slate-800 rounded-lg p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-300 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-orange-400" />
              自动止损价（强烈建议）
            </span>
            <div className="flex gap-1">
              {[0.05, 0.08, 0.1].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => applyStopPct(d)}
                  className="text-[0.7rem] px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-orange-300"
                >
                  -{(d * 100).toFixed(0)}%
                </button>
              ))}
              {slInput && (
                <button
                  type="button"
                  onClick={() => setSlInput('')}
                  className="text-[0.7rem] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400"
                >
                  清除
                </button>
              )}
            </div>
          </div>

          <input
            type="number"
            step="0.01"
            placeholder={`留空不设，例如 ${(price * 0.92).toFixed(2)}`}
            value={slInput}
            onChange={(e) => setSlInput(e.target.value)}
            className="w-full bg-slate-900 border border-slate-700 rounded-md px-2.5 py-1.5 text-xs font-mono text-orange-300 focus:outline-none focus:border-orange-500"
          />

          {/* Pre-trade Risk Meter */}
          <div className="grid grid-cols-2 gap-2 pt-1 text-[0.7rem] border-t border-slate-800/80">
            <div>
              <span className="text-slate-500 block">本笔投入 / 仓位</span>
              <span className="text-slate-200 font-mono">
                {rules.currencySymbol}
                {risk.positionAmount.toLocaleString()} ({risk.positionWeightPct}%)
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">预计止损亏损 (风控2%铁律)</span>
              <span className={`font-mono font-semibold ${riskBadgeColor}`}>
                {risk.riskAmount !== null
                  ? `-${rules.currencySymbol}${risk.riskAmount.toFixed(0)} (-${risk.riskOfEquityPct}%)`
                  : '未设止损（风险敞口无限）'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Existing holding stop-loss quick adjuster */}
      {state.shares > 0 && side === 'SELL' && (
        <div className="bg-slate-950/90 border border-slate-800 rounded-lg p-3 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300">
              当前自动止损线：
              <strong className="text-orange-400 ml-1">
                {state.stopLossPrice
                  ? `${rules.currencySymbol}${state.stopLossPrice.toFixed(2)}`
                  : '未设置'}
              </strong>
            </span>
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => onUpdateStopLoss(round2(state.avgCost))}
              className="flex-1 text-[0.7rem] py-1 rounded bg-slate-800 hover:bg-slate-700 text-sky-300"
            >
              移至成本保本
            </button>
            <button
              type="button"
              onClick={() => onUpdateStopLoss(round2(price * 0.94))}
              className="flex-1 text-[0.7rem] py-1 rounded bg-slate-800 hover:bg-slate-700 text-orange-300"
            >
              跟踪现价 -6%
            </button>
            <button
              type="button"
              onClick={() => onUpdateStopLoss(null)}
              className="text-[0.7rem] px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-400"
            >
              取消
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="text-xs text-rose-300 bg-rose-950/60 border border-rose-800/80 rounded-lg px-3 py-2 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      <button
        type="button"
        disabled={isFinished || shares <= 0}
        onClick={handleSubmit}
        className={`w-full py-2.5 rounded-lg text-sm font-bold transition disabled:opacity-40 disabled:cursor-not-allowed ${
          side === 'BUY'
            ? 'bg-sky-600 hover:bg-sky-500 text-white'
            : 'bg-amber-600 hover:bg-amber-500 text-white'
        }`}
      >
        {isFinished
          ? '本局已结束'
          : side === 'BUY'
            ? `确认买入 ${shares} 股`
            : `确认卖出 ${shares} 股`}
      </button>
    </div>
  );
}

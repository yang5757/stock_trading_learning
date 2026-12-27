import { useState } from 'react';
import {
  Award,
  CheckCircle2,
  Copy,
  RefreshCw,
  ArrowRight,
  AlertTriangle,
  XCircle,
  X,
} from 'lucide-react';
import type { MarketRules, ReviewReport, Scenario } from '../engine/types';

interface ReviewModalProps {
  scenario: Scenario;
  report: ReviewReport;
  rules: MarketRules;
  hasNextScenario: boolean;
  onClose: () => void;
  onReplay: () => void;
  onNextScenario: () => void;
}

export function ReviewModal({
  scenario,
  report,
  rules,
  hasNextScenario,
  onClose,
  onReplay,
  onNextScenario,
}: ReviewModalProps) {
  const [copied, setCopied] = useState(false);

  const gradeColors: Record<ReviewReport['grade'], string> = {
    S: 'from-amber-400 to-yellow-500 text-slate-950',
    A: 'from-emerald-400 to-teal-500 text-slate-950',
    B: 'from-sky-400 to-blue-500 text-white',
    C: 'from-slate-400 to-slate-500 text-slate-950',
    D: 'from-rose-500 to-red-600 text-white',
  };

  const fmtPct = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;

  const handleCopyForCoach = async () => {
    const summary = [
      `【StockDojo 模拟盘复盘】${scenario.title}`,
      `评级：${report.grade} | 总收益：${fmtPct(report.totalReturnPct)} | 一直持有基准：${fmtPct(report.benchmarkReturnPct)} | 超额收益：${fmtPct(report.alphaPct)}`,
      `无脑定投(DCA)：${fmtPct(report.dcaReturnPct)} | MA5/20趋势：${fmtPct(report.maReturnPct)}`,
      `最大回撤：-${report.maxDrawdownPct.toFixed(2)}% (基准 -${report.benchmarkMaxDrawdownPct.toFixed(2)}%)`,
      `交易次数：买${report.buyCount}次 / 卖${report.sellCount}次 | 胜率：${report.winRatePct}% | 盈亏比：${report.payoffRatio ?? 'N/A'} | 手续费损耗：${rules.currencySymbol}${report.totalFees.toFixed(2)}`,
      `行为诊断：${report.habits.map((h) => h.title).join('；')}`,
      `请作为我的投资教练，结合这份战绩指出我下一局最该改进的 1-2 个交易习惯。`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(summary);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-3xl w-full p-6 shadow-2xl space-y-5 my-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div
              className={`w-16 h-16 rounded-2xl bg-gradient-to-br ${gradeColors[report.grade]} flex flex-col items-center justify-center font-black text-3xl shadow-lg shrink-0`}
            >
              {report.grade}
            </div>
            <div>
              <div className="text-xs text-sky-400 font-medium flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5" /> 盲测揭晓 · 交易体检报告
              </div>
              <h2 className="text-xl font-bold text-slate-100 mt-0.5">
                {scenario.title}
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                {report.gradeComment}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-100 p-1 rounded-lg hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Blind Reveal Box */}
        <div className="bg-sky-950/40 border border-sky-800/60 rounded-xl p-3.5 text-xs space-y-1">
          <div className="font-semibold text-sky-300">
            {scenario.realNameReveal}
          </div>
          <p className="text-slate-300 leading-relaxed">
            {scenario.revealSummary}
          </p>
        </div>

        {/* 4-Way Strategy Scoreboard */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            {
              label: '你的最终收益',
              val: fmtPct(report.totalReturnPct),
              sub: `最大回撤 -${report.maxDrawdownPct.toFixed(1)}%`,
              highlight: true,
              positive: report.totalReturnPct >= 0,
            },
            {
              label: '一直持有 (基准)',
              val: fmtPct(report.benchmarkReturnPct),
              sub: `基准回撤 -${report.benchmarkMaxDrawdownPct.toFixed(1)}%`,
              highlight: false,
              positive: report.benchmarkReturnPct >= 0,
            },
            {
              label: '无脑定投 (DCA)',
              val: fmtPct(report.dcaReturnPct),
              sub: '每 5 日分批买入',
              highlight: false,
              positive: report.dcaReturnPct >= 0,
            },
            {
              label: 'MA5/20 均线策略',
              val: fmtPct(report.maReturnPct),
              sub: '纯机械趋势跟踪',
              highlight: false,
              positive: report.maReturnPct >= 0,
            },
          ].map((card) => (
            <div
              key={card.label}
              className={`rounded-xl p-3 border ${
                card.highlight
                  ? 'bg-slate-800/80 border-sky-500/50'
                  : 'bg-slate-950/60 border-slate-800'
              }`}
            >
              <div className="text-[0.7rem] text-slate-400">{card.label}</div>
              <div
                className={`text-lg font-bold font-mono mt-1 ${
                  card.positive ? 'text-rose-400' : 'text-emerald-400'
                }`}
              >
                {card.val}
              </div>
              <div className="text-[0.7rem] text-slate-500 mt-0.5">{card.sub}</div>
            </div>
          ))}
        </div>

        {/* Detailed Trading Stats */}
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 text-center bg-slate-950/70 border border-slate-800 rounded-xl p-3 text-xs">
          <div>
            <div className="text-slate-500">买卖次数</div>
            <div className="font-mono font-semibold text-slate-200 mt-0.5">
              {report.buyCount}买 / {report.sellCount}卖
            </div>
          </div>
          <div>
            <div className="text-slate-500">已平仓胜率</div>
            <div className="font-mono font-semibold text-slate-200 mt-0.5">
              {report.sellCount > 0 ? `${report.winRatePct}%` : '--'}
            </div>
          </div>
          <div>
            <div className="text-slate-500">盈亏比</div>
            <div className="font-mono font-semibold text-slate-200 mt-0.5">
              {report.payoffRatio !== null ? `${report.payoffRatio}:1` : '--'}
            </div>
          </div>
          <div>
            <div className="text-slate-500">盈/亏持仓天数</div>
            <div className="font-mono font-semibold text-slate-200 mt-0.5">
              {report.avgHoldBarsWin} / {report.avgHoldBarsLoss} 天
            </div>
          </div>
          <div>
            <div className="text-slate-500">佣金+印花税</div>
            <div className="font-mono font-semibold text-amber-300 mt-0.5">
              {rules.currencySymbol}
              {report.totalFees.toFixed(1)} ({report.feeDragPct}%)
            </div>
          </div>
        </div>

        {/* Habit Diagnosis */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-300">
            交易习惯体检诊断
          </div>
          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
            {report.habits.map((h, i) => (
              <div
                key={i}
                className={`rounded-lg p-3 border text-xs flex items-start gap-2.5 ${
                  h.level === 'good'
                    ? 'bg-emerald-950/30 border-emerald-800/60 text-emerald-200'
                    : h.level === 'warn'
                      ? 'bg-amber-950/30 border-amber-800/60 text-amber-200'
                      : 'bg-rose-950/30 border-rose-800/60 text-rose-200'
                }`}
              >
                {h.level === 'good' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : h.level === 'warn' ? (
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="font-semibold">{h.title}</div>
                  <p className="text-slate-300 mt-0.5 leading-relaxed">
                    {h.detail}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={handleCopyForCoach}
            className="px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-sky-300 flex items-center gap-1.5 transition"
          >
            <Copy className="w-3.5 h-3.5" />
            {copied ? '已复制！直接发给对话里的 AI 教练' : '复制战绩发给 AI 教练点评'}
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onReplay}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1.5 transition"
            >
              <RefreshCw className="w-3.5 h-3.5" /> 重玩本关
            </button>
            {hasNextScenario && (
              <button
                type="button"
                onClick={onNextScenario}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white flex items-center gap-1.5 transition"
              >
                挑战下一关 <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

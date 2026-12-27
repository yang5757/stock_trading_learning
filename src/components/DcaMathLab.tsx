import { useMemo, useState } from 'react';
import { Calculator, Flame, ShieldAlert } from 'lucide-react';

export function DcaMathLab() {
  // Compounding & DCA state
  const [initial, setInitial] = useState(50000);
  const [monthly, setMonthly] = useState(3000);
  const [annualRate, setAnnualRate] = useState(8);
  const [years, setYears] = useState(15);

  // Expectancy & Drawdown state
  const [drawdownPct, setDrawdownPct] = useState(30);
  const [winRate, setWinRate] = useState(45);
  const [payoff, setPayoff] = useState(2.0);

  const series = useMemo(() => {
    const r = annualRate / 100 / 12;
    const pts: { year: number; principal: number; total: number }[] = [
      { year: 0, principal: initial, total: initial },
    ];
    let balance = initial;
    let principal = initial;
    for (let y = 1; y <= years; y++) {
      for (let m = 0; m < 12; m++) {
        balance = balance * (1 + r) + monthly;
        principal += monthly;
      }
      pts.push({
        year: y,
        principal: Math.round(principal),
        total: Math.round(balance),
      });
    }
    return pts;
  }, [initial, monthly, annualRate, years]);

  const finalPoint = series[series.length - 1];
  const compoundProfit = finalPoint.total - finalPoint.principal;
  const multiple =
    finalPoint.principal > 0
      ? (finalPoint.total / finalPoint.principal).toFixed(2)
      : '1.00';

  const recoveryNeeded =
    drawdownPct >= 99
      ? 9900
      : Number(((1 / (1 - drawdownPct / 100) - 1) * 100).toFixed(1));

  const expectancyR = Number(
    ((winRate / 100) * payoff - (1 - winRate / 100) * 1).toFixed(2),
  );

  // SVG chart dimensions
  const W = 540;
  const H = 200;
  const padL = 56;
  const padR = 16;
  const padT = 16;
  const padB = 26;
  const maxY = Math.max(finalPoint.total * 1.05, 10000);

  const toX = (y: number) =>
    padL + (y / Math.max(1, years)) * (W - padL - padR);
  const toY = (v: number) =>
    padT + ((maxY - v) / maxY) * (H - padT - padB);

  const totalPath = series
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.year).toFixed(1)} ${toY(p.total).toFixed(1)}`)
    .join(' ');
  const totalArea = `${totalPath} L ${toX(years).toFixed(1)} ${toY(0).toFixed(1)} L ${toX(0).toFixed(1)} ${toY(0).toFixed(1)} Z`;

  const principalPath = series
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.year).toFixed(1)} ${toY(p.principal).toFixed(1)}`)
    .join(' ');

  const fmtWan = (v: number) =>
    v >= 10000 ? `¥${(v / 10000).toFixed(1)}万` : `¥${v.toLocaleString()}`;

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
      {/* Section 1: DCA & Compounding */}
      <section className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
              <Flame className="w-5 h-5 text-emerald-400" />
              复利与指数定投（DCA）可视化实验室
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              拖动滑块，亲眼看看“时间 + 稳定定投”如何让复利收益超过你投入的本金（标普500/沪深300历史长期年化约 7%~10%）。
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Sliders */}
          <div className="lg:col-span-5 space-y-4 bg-slate-950/70 border border-slate-800 rounded-xl p-4">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-400">初始本金</span>
                <span className="font-mono text-sky-400 font-semibold">
                  ¥{initial.toLocaleString()}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={500000}
                step={10000}
                value={initial}
                onChange={(e) => setInitial(Number(e.target.value))}
                className="w-full accent-sky-500"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-400">每月定投金额</span>
                <span className="font-mono text-sky-400 font-semibold">
                  ¥{monthly.toLocaleString()} / 月
                </span>
              </div>
              <input
                type="range"
                min={500}
                max={20000}
                step={500}
                value={monthly}
                onChange={(e) => setMonthly(Number(e.target.value))}
                className="w-full accent-sky-500"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-400">预期年化收益率</span>
                <span className="font-mono text-emerald-400 font-semibold">
                  {annualRate}% / 年
                </span>
              </div>
              <input
                type="range"
                min={2}
                max={18}
                step={0.5}
                value={annualRate}
                onChange={(e) => setAnnualRate(Number(e.target.value))}
                className="w-full accent-emerald-500"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-400">定投坚持年限</span>
                <span className="font-mono text-amber-400 font-semibold">
                  {years} 年
                </span>
              </div>
              <input
                type="range"
                min={3}
                max={30}
                step={1}
                value={years}
                onChange={(e) => setYears(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>
          </div>

          {/* Chart & Summary */}
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3">
                <div className="text-[0.7rem] text-slate-400">期末总资产</div>
                <div className="text-xl font-bold font-mono text-emerald-400 mt-1">
                  {fmtWan(finalPoint.total)}
                </div>
                <div className="text-[0.7rem] text-slate-500">
                  约为投入本金的 {multiple} 倍
                </div>
              </div>
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3">
                <div className="text-[0.7rem] text-slate-400">累计投入本金</div>
                <div className="text-xl font-bold font-mono text-slate-200 mt-1">
                  {fmtWan(finalPoint.principal)}
                </div>
                <div className="text-[0.7rem] text-slate-500">
                  含初始 + {years * 12} 期定投
                </div>
              </div>
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3">
                <div className="text-[0.7rem] text-slate-400">纯复利收益</div>
                <div className="text-xl font-bold font-mono text-sky-400 mt-1">
                  +{fmtWan(compoundProfit)}
                </div>
                <div className="text-[0.7rem] text-slate-500">
                  占总资产 {Math.round((compoundProfit / finalPoint.total) * 100)}%
                </div>
              </div>
            </div>

            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
              <div className="flex items-center gap-4 text-xs mb-2">
                <span className="flex items-center gap-1.5 text-emerald-400">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500/70 inline-block" />
                  复利总资产
                </span>
                <span className="flex items-center gap-1.5 text-slate-400">
                  <span className="w-3 h-0.5 bg-slate-400 inline-block border-b border-dashed" />
                  累计本金投入
                </span>
              </div>
              <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[190px]">
                <defs>
                  <linearGradient id="dcaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10b981" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#10b981" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                {[0.25, 0.5, 0.75, 1].map((frac) => {
                  const val = maxY * frac;
                  const y = toY(val);
                  return (
                    <g key={frac}>
                      <line
                        x1={padL}
                        x2={W - padR}
                        y1={y}
                        y2={y}
                        stroke="#1e293b"
                      />
                      <text x={4} y={y + 3} fill="#64748b" fontSize={10}>
                        {fmtWan(val)}
                      </text>
                    </g>
                  );
                })}
                <path d={totalArea} fill="url(#dcaGrad)" />
                <path d={totalPath} fill="none" stroke="#10b981" strokeWidth={2.5} />
                <path
                  d={principalPath}
                  fill="none"
                  stroke="#94a3b8"
                  strokeWidth={1.8}
                  strokeDasharray="4 4"
                />
                <text x={padL} y={H - 6} fill="#64748b" fontSize={10}>
                  第 0 年
                </text>
                <text x={W - padR} y={H - 6} fill="#64748b" fontSize={10} textAnchor="end">
                  第 {years} 年
                </text>
              </svg>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Drawdown Asymmetry & Expectancy */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Drawdown Math */}
        <section className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4">
          <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-rose-400" />
            回撤不对称性：为什么绝对不能大亏？
          </h3>
          <p className="text-xs text-slate-400">
            亏损和回本所需的涨幅是非线性的。拖动下方滑块感受本金保护的数学残酷性：
          </p>
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-400">假设账户亏损</span>
              <span className="font-mono text-rose-400 font-bold">
                -{drawdownPct}%
              </span>
            </div>
            <input
              type="range"
              min={5}
              max={85}
              step={5}
              value={drawdownPct}
              onChange={(e) => setDrawdownPct(Number(e.target.value))}
              className="w-full accent-rose-500"
            />
          </div>
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-400">想回到原来的本金，需要连涨</div>
              <div className="text-3xl font-black font-mono text-amber-400 mt-1">
                +{recoveryNeeded}%
              </div>
            </div>
            <div className="text-right text-xs text-slate-400 space-y-1">
              <div>亏 10% → 需涨 11.1%</div>
              <div>亏 30% → 需涨 42.9%</div>
              <div className="text-rose-400 font-semibold">亏 50% → 需涨 100%</div>
              <div className="text-rose-500 font-semibold">亏 80% → 需涨 400%</div>
            </div>
          </div>
        </section>

        {/* Expectancy Calculator */}
        <section className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4">
          <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
            <Calculator className="w-5 h-5 text-sky-400" />
            交易系统的数学期望：胜率 vs 盈亏比
          </h3>
          <p className="text-xs text-slate-400">
            公式：单笔期望 E = 胜率 × 盈亏比 − (1 − 胜率) × 1。哪怕胜率不到 50%，只要盈亏比够高就能长期赚钱！
          </p>

          <div className="space-y-3">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-400">交易胜率 (Win Rate)</span>
                <span className="font-mono text-sky-400 font-semibold">
                  {winRate}%
                </span>
              </div>
              <input
                type="range"
                min={20}
                max={85}
                step={5}
                value={winRate}
                onChange={(e) => setWinRate(Number(e.target.value))}
                className="w-full accent-sky-500"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-400">平均盈亏比 (Payoff Ratio)</span>
                <span className="font-mono text-amber-400 font-semibold">
                  {payoff.toFixed(1)} : 1
                </span>
              </div>
              <input
                type="range"
                min={0.4}
                max={4.0}
                step={0.1}
                value={payoff}
                onChange={(e) => setPayoff(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>
          </div>

          <div
            className={`rounded-xl p-4 border flex items-center justify-between ${
              expectancyR > 0.1
                ? 'bg-emerald-950/40 border-emerald-700/60'
                : expectancyR >= 0
                  ? 'bg-amber-950/40 border-amber-700/60'
                  : 'bg-rose-950/40 border-rose-700/60'
            }`}
          >
            <div>
              <div className="text-xs text-slate-300">每冒 1 元风险的数学期望</div>
              <div
                className={`text-3xl font-black font-mono mt-1 ${
                  expectancyR > 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {expectancyR >= 0 ? '+' : ''}
                {expectancyR} R
              </div>
            </div>
            <div className="text-xs max-w-[200px] text-slate-200 leading-relaxed">
              {expectancyR > 0.15
                ? '正期望系统！坚持执行足够多次，大数定律会站在你这边。'
                : expectancyR >= 0
                  ? '微弱正期望，扣除手续费和滑点后基本打平，需要提高盈亏比。'
                  : '负期望系统！交易次数越多亏得越快，请立即收紧止损或提高持盈耐心。'}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

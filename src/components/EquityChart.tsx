import type { EquityPoint } from '../engine/types';
import type { ChartPalette } from '../theme/appearance';

interface EquityChartProps {
  points: EquityPoint[];
  initialCash: number;
  showMA: boolean;
  onToggleMA: () => void;
  palette: ChartPalette;
}

export function EquityChart({
  points,
  initialCash,
  showMA,
  onToggleMA,
  palette,
}: EquityChartProps) {
  if (points.length === 0) return null;

  const width = 560;
  const height = 168;
  const padL = 44;
  const padR = 12;
  const padT = 12;
  const padB = 22;

  const allVals: number[] = [];
  for (const p of points) {
    allVals.push(p.equity, p.benchmarkEquity, p.dcaEquity);
    if (showMA) allVals.push(p.maEquity);
  }
  const minVal = Math.min(...allVals, initialCash * 0.96);
  const maxVal = Math.max(...allVals, initialCash * 1.04);
  const span = Math.max(1, maxVal - minVal);

  const toX = (idx: number) =>
    points.length <= 1
      ? padL
      : padL + (idx / (points.length - 1)) * (width - padL - padR);
  const toY = (val: number) =>
    padT + ((maxVal - val) / span) * (height - padT - padB);

  const buildPath = (getter: (p: EquityPoint) => number) =>
    points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(getter(p)).toFixed(1)}`)
      .join(' ');

  const last = points[points.length - 1];
  const pct = (v: number) => {
    const r = ((v - initialCash) / initialCash) * 100;
    return `${r >= 0 ? '+' : ''}${r.toFixed(1)}%`;
  };

  const baseY = toY(initialCash);

  return (
    <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-3 text-xs">
          <span className="font-semibold text-slate-200">净值对比曲线</span>
          <span className="flex items-center gap-1 text-sky-400">
            <span className="w-2.5 h-0.5 bg-sky-400 inline-block" />
            我的操作 {pct(last.equity)}
          </span>
          <span className="flex items-center gap-1 text-amber-400">
            <span className="w-2.5 h-0.5 bg-amber-400 inline-block border-b border-dashed" />
            一直持有 {pct(last.benchmarkEquity)}
          </span>
          <span className="flex items-center gap-1 text-emerald-400">
            <span className="w-2.5 h-0.5 bg-emerald-400 inline-block" />
            无脑定投 {pct(last.dcaEquity)}
          </span>
        </div>
        <button
          type="button"
          onClick={onToggleMA}
          className={`text-[0.7rem] px-2 py-0.5 rounded border transition ${
            showMA
              ? 'border-purple-500/60 bg-purple-500/15 text-purple-300'
              : 'border-slate-700 text-slate-400 hover:text-slate-200'
          }`}
        >
          MA5/20趋势 {showMA ? pct(last.maEquity) : ''}
        </button>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-[155px] overflow-visible"
      >
        {/* Initial cash baseline */}
        <line
          x1={padL}
          x2={width - padR}
          y1={baseY}
          y2={baseY}
          stroke={palette.border}
          strokeDasharray="3 3"
          strokeWidth={1}
        />
        <text x={4} y={toY(maxVal) + 8} fill={palette.text} fontSize={10}>
          {pct(maxVal)}
        </text>
        <text x={4} y={baseY + 3} fill={palette.text} fontSize={10}>
          0%
        </text>
        <text x={4} y={toY(minVal)} fill={palette.text} fontSize={10}>
          {pct(minVal)}
        </text>

        {/* Benchmark Buy & Hold */}
        <path
          d={buildPath((p) => p.benchmarkEquity)}
          fill="none"
          stroke="#f59e0b"
          strokeWidth={1.5}
          strokeDasharray="4 3"
          opacity={0.85}
        />

        {/* DCA */}
        <path
          d={buildPath((p) => p.dcaEquity)}
          fill="none"
          stroke="#10b981"
          strokeWidth={1.6}
          opacity={0.85}
        />

        {/* Optional MA5/20 */}
        {showMA && (
          <path
            d={buildPath((p) => p.maEquity)}
            fill="none"
            stroke="#c084fc"
            strokeWidth={1.5}
            opacity={0.8}
          />
        )}

        {/* User Equity */}
        <path
          d={buildPath((p) => p.equity)}
          fill="none"
          stroke={palette.accentLine}
          strokeWidth={2.4}
        />

        {/* Endpoint dot */}
        <circle
          cx={toX(points.length - 1)}
          cy={toY(last.equity)}
          r={3.5}
          fill={palette.accentLine}
        />

        {/* Bottom date labels */}
        <text x={padL} y={height - 4} fill={palette.text} fontSize={10}>
          第 1 天
        </text>
        <text
          x={width - padR}
          y={height - 4}
          fill={palette.text}
          fontSize={10}
          textAnchor="end"
        >
          第 {points.length} 天
        </text>
      </svg>
    </div>
  );
}

import { BookOpen, Scale, ShieldCheck, Brain, BarChart3 } from 'lucide-react';

export function FieldGuide() {
  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-6">
      <div className="bg-gradient-to-r from-sky-950/70 to-slate-900 border border-sky-800/50 rounded-2xl p-5">
        <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-sky-400" />
          新手投资与交易速查手册（零废话精华版）
        </h2>
        <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
          把最核心的规则、估值、量价与风控浓缩成 4 张核心卡片。建议每看懂一张卡片，就回到「模拟交易训练室」里实操一关印证。
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Card 1: Market Rules */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-3">
          <h3 className="text-base font-bold text-sky-300 flex items-center gap-2">
            <Scale className="w-4 h-4" /> 1. A股 vs 美股核心规则差异
          </h3>
          <div className="text-xs text-slate-300 space-y-2 leading-relaxed">
            <div className="bg-slate-950 rounded-lg p-3 border border-slate-800">
              <div className="font-semibold text-slate-100 mb-1">A股主板</div>
              <ul className="list-disc pl-4 space-y-1 text-slate-400">
                <li><strong>T+1 制度</strong>：今天买的股票，最早明天才能卖（防止日内冲动，但也带来隔夜跳空风险）。</li>
                <li><strong>涨跌停板</strong>：主板 ±10%，创业板/科创板 ±20%。封涨停买不进，一字跌停卖不出。</li>
                <li><strong>交易单位</strong>：买入必须 100 股（1手）整数倍；颜色习惯为<strong>红涨绿跌</strong>。</li>
                <li><strong>交易税费</strong>：佣金双向万2.5左右（最低5元），卖出单边印花税万5（0.05%）。</li>
              </ul>
            </div>
            <div className="bg-slate-950 rounded-lg p-3 border border-slate-800">
              <div className="font-semibold text-slate-100 mb-1">美股 / 宽基 ETF</div>
              <ul className="list-disc pl-4 space-y-1 text-slate-400">
                <li><strong>T+0 灵活买卖</strong>、1股起买、无涨跌停限制（单日波动可能极大）。</li>
                <li>对普通上班族，定投宽基 ETF（如沪深300、中证A500、标普500、纳指100）能天然分散个股暴雷风险。</li>
              </ul>
            </div>
          </div>
        </div>

        {/* Card 2: Risk Management */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-3">
          <h3 className="text-base font-bold text-emerald-300 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4" /> 2. 决定生死的风控“2% 铁律”
          </h3>
          <div className="text-xs text-slate-300 space-y-2.5 leading-relaxed">
            <p>
              专业交易员下单前问的第一个问题不是“这票能赚多少”，而是<strong>“如果我看错了，最多亏多少钱？”</strong>
            </p>
            <div className="bg-emerald-950/30 border border-emerald-800/50 rounded-lg p-3 font-mono text-[0.72rem] text-emerald-200">
              单笔最大亏损 = 总资金 × 2%<br />
              合理股数 = 最大亏损额 ÷ (买入价 − 止损价)
            </div>
            <ul className="list-disc pl-4 space-y-1.5 text-slate-400">
              <li><strong>举例</strong>：总资金 10 万，最多亏 2000 元。如果计划在 20 元买入、18 元止损（每股风险 2 元），那么你最多只应买 1000 股（2 万元，2成仓）。</li>
              <li><strong>永不摊平亏损单</strong>：下跌趋势里越跌越买（补仓拉低均价）是新手爆仓第一大杀手。</li>
            </ul>
          </div>
        </div>

        {/* Card 3: Price & Volume */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-3">
          <h3 className="text-base font-bold text-amber-300 flex items-center gap-2">
            <BarChart3 className="w-4 h-4" /> 3. 看懂 K 线、均线与成交量
          </h3>
          <ul className="text-xs text-slate-300 space-y-2 list-disc pl-4 leading-relaxed">
            <li>
              <strong>MA20（20日均线 / 生命线）</strong>：代表过去一个月市场的平均持仓成本。价格在 MA20 上方且均线向上，偏多头；有效跌破且均线拐头向下，优先防守。
            </li>
            <li>
              <strong>放量突破</strong>：横盘箱体被一根放量中大阳线突破，说明有增量资金进场，可信度远高于无量上涨。
            </li>
            <li>
              <strong>高位巨量滞涨</strong>：大涨一段时间后成交量突然暴增但股价涨不动（或收长上影线），往往是筹码派发警报。
            </li>
            <li>
              <strong>指标不是水晶球</strong>：MA、MACD、布林带全部是滞后指标，它们用于<strong>制定进出场纪律</strong>，而不是预测明天涨跌。
            </li>
          </ul>
        </div>

        {/* Card 4: Fundamentals & Psychology */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-3">
          <h3 className="text-base font-bold text-purple-300 flex items-center gap-2">
            <Brain className="w-4 h-4" /> 4. 基本面三剑客 & 心理陷阱
          </h3>
          <div className="text-xs text-slate-300 space-y-2 leading-relaxed">
            <div className="grid grid-cols-3 gap-2">
              <div className="bg-slate-950 p-2 rounded-lg border border-slate-800">
                <div className="font-bold text-slate-100">PE 市盈率</div>
                <div className="text-[0.7rem] text-slate-400 mt-0.5">按当前利润几年回本，须与同行业和历史分位比。</div>
              </div>
              <div className="bg-slate-950 p-2 rounded-lg border border-slate-800">
                <div className="font-bold text-slate-100">ROE 净资产收益率</div>
                <div className="text-[0.7rem] text-slate-400 mt-0.5">巴菲特最看重指标，长期 &gt;15% 代表赚钱机器。</div>
              </div>
              <div className="bg-slate-950 p-2 rounded-lg border border-slate-800">
                <div className="font-bold text-slate-100">自由现金流</div>
                <div className="text-[0.7rem] text-slate-400 mt-0.5">利润可以美化，但真金白银的现金流很难造假。</div>
              </div>
            </div>
            <div className="bg-rose-950/30 border border-rose-800/50 rounded-lg p-3 text-rose-200">
              <strong>最致命的心理陷阱——处置效应</strong>：账面浮盈 5% 怕回吐赶紧卖，账面浮亏 20% 不甘心一直死扛，最后变成“赚小钱、亏大钱”。在模拟室里，刻意练习反着做：<strong>小亏果断砍，浮盈用移动止损多拿一会！</strong>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

import type { Candle, Scenario } from '../engine/types';

/**
 * Deterministic PRNG (Mulberry32) so every training scenario is 100% reproducible.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface RegimeSegment {
  days: number;
  dailyDrift: number; // average daily return, e.g. 0.008 = +0.8%
  volatility: number; // daily sigma
  volumeMult: number; // relative volume multiplier
  forceLimitDownDays?: number; // simulate consecutive limit-down panic bars at segment start
  forceLimitUpDays?: number;
}

function generateTradingDates(startDate: string, count: number): string[] {
  const dates: string[] = [];
  const d = new Date(`${startDate}T00:00:00Z`);
  while (dates.length < count) {
    const day = d.getUTCDay();
    if (day !== 0 && day !== 6) {
      dates.push(d.toISOString().slice(0, 10));
    }
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return dates;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function buildScenarioCandles(
  seed: number,
  startDate: string,
  startPrice: number,
  baseVolume: number,
  limitPct: number | null,
  segments: RegimeSegment[],
): Candle[] {
  const rand = mulberry32(seed);
  const totalDays = segments.reduce((s, seg) => s + seg.days, 0);
  const dates = generateTradingDates(startDate, totalDays);
  const candles: Candle[] = [];

  const randNorm = () => {
    const u1 = Math.max(1e-7, rand());
    const u2 = rand();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  };

  let prevClose = startPrice;
  let idx = 0;

  for (const seg of segments) {
    for (let d = 0; d < seg.days; d++) {
      const time = dates[idx++];
      const limitUp = limitPct ? round2(prevClose * (1 + limitPct)) : Infinity;
      const limitDown = limitPct ? round2(prevClose * (1 - limitPct)) : 0.01;

      if (seg.forceLimitDownDays && d < seg.forceLimitDownDays && limitPct) {
        const px = limitDown;
        candles.push({
          time,
          open: px,
          high: px,
          low: px,
          close: px,
          volume: Math.round(baseVolume * 0.25 * (0.8 + rand() * 0.4)),
        });
        prevClose = px;
        continue;
      }

      if (seg.forceLimitUpDays && d < seg.forceLimitUpDays && limitPct) {
        const px = limitUp;
        candles.push({
          time,
          open: px,
          high: px,
          low: px,
          close: px,
          volume: Math.round(baseVolume * 0.45 * (0.8 + rand() * 0.4)),
        });
        prevClose = px;
        continue;
      }

      const gap = randNorm() * seg.volatility * 0.35;
      let open = round2(prevClose * (1 + gap));
      const ret = seg.dailyDrift + randNorm() * seg.volatility;
      let close = round2(prevClose * (1 + ret));

      if (limitPct) {
        open = Math.min(limitUp, Math.max(limitDown, open));
        close = Math.min(limitUp, Math.max(limitDown, close));
      } else {
        open = Math.max(0.5, open);
        close = Math.max(0.5, close);
      }

      const bodyTop = Math.max(open, close);
      const bodyBot = Math.min(open, close);
      const wickUp = Math.abs(randNorm()) * seg.volatility * 0.55 * prevClose;
      const wickDown = Math.abs(randNorm()) * seg.volatility * 0.55 * prevClose;

      let high = round2(bodyTop + wickUp);
      let low = round2(Math.max(0.1, bodyBot - wickDown));

      if (limitPct) {
        high = Math.min(limitUp, Math.max(high, bodyTop));
        low = Math.max(limitDown, Math.min(low, bodyBot));
      }

      const moveEnergy = 1 + Math.abs(close - prevClose) / prevClose * 14;
      const volume = Math.round(
        baseVolume * seg.volumeMult * moveEnergy * (0.72 + rand() * 0.56),
      );

      candles.push({ time, open, high, low, close, volume });
      prevClose = close;
    }
  }

  return candles;
}

export const SCENARIOS: Scenario[] = [
  {
    id: 'lesson-1-climax-top',
    codeAlias: 'A股盲测 · STOCK-01',
    realNameReveal: '原型：热门赛道主升浪与放量见顶派发（仿 2021 新能源/消费龙头周期）',
    title: '第 1 关：主升浪与放量见顶',
    subtitle: '学会识别情绪高潮与均线破位，戒掉“追高站岗”',
    difficulty: '入门',
    marketRule: 'CN_A',
    tag: '量价 & 止盈',
    initialCash: 100000,
    warmUpBars: 35,
    learningObjectives: [
      '观察成交量温和放大 + 价格站稳 MA20 时的顺势建仓机会',
      '警惕高位“巨量滞涨 / 长上影”与跌破 MA20 后的趋势反转',
      '练习在上涨中逐步移动止损保护利润，而不是高位满仓梭哈',
    ],
    hints: [
      {
        offsetBar: 0,
        title: '教练提示 · 先看结构再动手',
        content:
          '打开上方的 MA5/MA20 均线。当前刚经历完筑底震荡，不要急着一把满仓，试着用 30%~40% 仓位试探，并顺手设好止损价。',
        type: 'lesson',
      },
      {
        offsetBar: 18,
        title: '注意量价变化',
        content:
          '连续加速上涨后，如果出现明显放巨量但涨幅收窄（高位换手激增），往往是主力派发信号——此时应该收紧止损或分批止盈，切忌高位加仓。',
        type: 'warning',
      },
      {
        offsetBar: 36,
        title: '趋势反转考验',
        content:
          '当价格有效跌破 MA20 且 MA5 死叉 MA20 时，右侧下降趋势往往已经形成。此时最容易犯的错是“看着比最高点便宜了 15% 就去抄底”。',
        type: 'tip',
      },
    ],
    revealSummary:
      '本关模拟了 A 股最典型的“温和启动 → 情绪加速 → 巨量见顶 → 均线破位派发”完整周期。真正赚钱的秘诀不是卖在最高点，而是在跌破趋势防线时果断落袋，拒绝在下跌中把利润全吐回去。',
    candles: buildScenarioCandles(101, '2022-03-01', 22.5, 4200000, 0.1, [
      { days: 35, dailyDrift: 0.001, volatility: 0.017, volumeMult: 0.9 }, // warm-up base
      { days: 20, dailyDrift: 0.015, volatility: 0.022, volumeMult: 1.45 }, // steady uptrend
      { days: 10, dailyDrift: 0.018, volatility: 0.036, volumeMult: 2.6 }, // climax euphoria
      { days: 10, dailyDrift: -0.003, volatility: 0.032, volumeMult: 2.3 }, // distribution chop
      { days: 25, dailyDrift: -0.013, volatility: 0.025, volumeMult: 1.2 }, // markdown
    ]),
  },
  {
    id: 'lesson-2-slow-bear',
    codeAlias: 'A股盲测 · STOCK-02',
    realNameReveal: '原型：慢熊阴跌与多次诱多反抽（仿白马股杀估值周期）',
    title: '第 2 关：慢熊阴跌与止损生存战',
    subtitle: '体验“抄底抄在半山腰”的残酷，学会空仓也是操作',
    difficulty: '入门',
    marketRule: 'CN_A',
    tag: '风控 & 止损',
    initialCash: 100000,
    warmUpBars: 35,
    learningObjectives: [
      '理解为什么“空仓等待”在下跌趋势里本身就是极高胜率的策略',
      '对比“不设止损死扛”与“触发止损小亏离场”的最终资金差距',
      '记住亏损数学：亏 50% 需要后续大涨 100% 才能回本',
    ],
    hints: [
      {
        offsetBar: 0,
        title: '教练提示 · 识别空头排列',
        content:
          '看看均线位置：如果短期均线在长期均线下方且一路向下，不要因为“跌多了看着便宜”就重仓抄底。下跌趋势中可以全程空仓，也可以极小仓位抢反弹但必须严设止损。',
        type: 'lesson',
      },
      {
        offsetBar: 16,
        title: '警惕弱反弹诱多',
        content:
          '阴跌行情里经常出现 3~5 天的阳线反弹，让你以为“反转了”。观察是否站稳 MA20 并且放量；若受阻回落，必须果断离场。',
        type: 'warning',
      },
      {
        offsetBar: 45,
        title: '空仓的含金量',
        content:
          '如果此时你的账户几乎没有回撤，而“一直持有基准”已经大跌，恭喜你——你已经打败了 80% 在熊市里反复摊平成本的散户。',
        type: 'tip',
      },
    ],
    revealSummary:
      '本关全程是一个经典的杀估值慢熊行情，中间穿插了两次极具迷惑性的反弹。新手总以为“每时每刻都持有股票”才叫炒股，其实在没有胜算的下跌趋势里管住手、保住本金，才是活到牛市的前提。',
    candles: buildScenarioCandles(202, '2022-05-01', 48.0, 3100000, 0.1, [
      { days: 35, dailyDrift: -0.002, volatility: 0.019, volumeMult: 1.0 },
      { days: 18, dailyDrift: -0.011, volatility: 0.022, volumeMult: 1.15 },
      { days: 8, dailyDrift: 0.013, volatility: 0.021, volumeMult: 1.3 }, // bull trap 1
      { days: 22, dailyDrift: -0.012, volatility: 0.021, volumeMult: 0.9 },
      { days: 7, dailyDrift: 0.011, volatility: 0.023, volumeMult: 1.1 }, // bull trap 2
      { days: 15, dailyDrift: -0.009, volatility: 0.018, volumeMult: 0.75 },
    ]),
  },
  {
    id: 'lesson-3-trend-shakeout',
    codeAlias: 'A股盲测 · STOCK-03',
    realNameReveal: '原型：箱体突破 + 缩量洗盘 + 主升浪（成长股趋势跟踪）',
    title: '第 3 关：突破、洗盘与拿住大趋势',
    subtitle: '克服“赚一点就跑”的毛病，练习截断亏损、让利润奔跑',
    difficulty: '进阶',
    marketRule: 'CN_A',
    tag: '趋势 & 盈亏比',
    initialCash: 100000,
    warmUpBars: 35,
    learningObjectives: [
      '在长期横盘箱体被放量突破时敢于上车',
      '区分“正常回踩洗盘”与“真正趋势破位”，不要被一根中阴线吓跑',
      '追求高盈亏比（如单笔盈利 20%+ vs 单笔止损 5%），体会复利爆发力',
    ],
    hints: [
      {
        offsetBar: 0,
        title: '教练提示 · 耐心等待突破',
        content:
          '股票在窄幅箱体内震荡了很久，筹码高度集中。一旦放量阳线突破箱体上沿，就是经典的右侧启动信号。',
        type: 'lesson',
      },
      {
        offsetBar: 24,
        title: '洗盘心理战',
        content:
          '主升浪中途几乎必然出现回踩洗盘。如果你的止损放在关键均线（如 MA20）下方合理空间，只要没破趋势底线，试着多一点耐心。',
        type: 'tip',
      },
      {
        offsetBar: 48,
        title: '移动止损锁利润',
        content:
          '盈利拉开安全垫后，可以把止损价上移到成本价上方或近期波段低点，做到“进可攻，退可保盈利”。',
        type: 'lesson',
      },
    ],
    revealSummary:
      '很多散户在牛股上只赚了 5% 就开心离场，随后眼睁睁看着它翻倍。要拿到高盈亏比，关键是用“分批止盈 + 跟踪均线移动止损”代替凭感觉猜顶。',
    candles: buildScenarioCandles(309, '2022-07-01', 15.2, 2600000, 0.1, [
      { days: 35, dailyDrift: 0.0002, volatility: 0.014, volumeMult: 0.8 }, // tight box
      { days: 12, dailyDrift: 0.001, volatility: 0.015, volumeMult: 0.85 },
      { days: 14, dailyDrift: 0.017, volatility: 0.023, volumeMult: 1.9 }, // breakout
      { days: 10, dailyDrift: -0.009, volatility: 0.02, volumeMult: 0.95 }, // shakeout pullback
      { days: 24, dailyDrift: 0.014, volatility: 0.024, volumeMult: 1.7 }, // wave 2 rally
      { days: 10, dailyDrift: 0.001, volatility: 0.021, volumeMult: 1.2 },
    ]),
  },
  {
    id: 'lesson-4-smile-dca',
    codeAlias: '全球ETF盲测 · ETF-04',
    realNameReveal: '原型：宽基指数“微笑曲线”（仿纳斯达克100 / 标普500 深跌反弹周期）',
    title: '第 4 关：定投“微笑曲线”大对决',
    subtitle: '美股/ETF T+0 规则，检验你手动择时能否跑赢无脑定投',
    difficulty: '实战',
    marketRule: 'US_ETF',
    tag: '定投 & 长期投资',
    initialCash: 100000,
    warmUpBars: 30,
    learningObjectives: [
      '体验“先跌 30% → 长期磨底 → 走出新高”的经典指数微笑曲线',
      '在右侧净值曲线中实时对比：你的手动操作 vs 系统定时定投（DCA）',
      '理解为什么对绝大多数上班族而言，宽基 ETF 定投是风险收益比最高的起点',
    ],
    hints: [
      {
        offsetBar: 0,
        title: '教练提示 · 美股 ETF 规则已开启',
        content:
          '本关切换为美股/ETF 规则（T+0、1股起买、无涨跌停）。你可以尝试手动波段，也可以每 5 个交易日分批定投一份，最后对比系统的“无脑定投曲线”。',
        type: 'lesson',
      },
      {
        offsetBar: 25,
        title: '微笑曲线的底部是最难熬的',
        content:
          '指数深度回调后进入漫长磨底。很多人在底部最恐慌时割肉停投，恰恰错过了低位收集便宜筹码的黄金期。',
        type: 'warning',
      },
    ],
    revealSummary:
      '在“先跌后涨”的宽基指数微笑曲线里，一次性重仓买在开头会承受巨大回撤，而分批定投（DCA）通过在低位买到更多份额，往往只需指数反弹回起点附近就能实现丰厚盈利！',
    candles: buildScenarioCandles(404, '2022-01-03', 320.0, 18000000, null, [
      { days: 30, dailyDrift: 0.001, volatility: 0.012, volumeMult: 1.0 },
      { days: 24, dailyDrift: -0.011, volatility: 0.018, volumeMult: 1.4 }, // drawdown
      { days: 18, dailyDrift: 0.0005, volatility: 0.016, volumeMult: 1.1 }, // bottoming
      { days: 28, dailyDrift: 0.012, volatility: 0.015, volumeMult: 1.25 }, // recovery to new highs
    ]),
  },
  {
    id: 'lesson-5-limit-down-panic',
    codeAlias: 'A股盲测 · STOCK-05',
    realNameReveal: '原型：突发利空一字跌停 + 恐慌盘出清 + 流动性危机实战',
    title: '第 5 关：黑天鹅与跌停板危机',
    subtitle: '亲历 A 股“挂止损也卖不出去”的极端行情，学会敬畏仓位',
    difficulty: '实战',
    marketRule: 'CN_A',
    tag: '黑天鹅 & 仓位管理',
    initialCash: 100000,
    warmUpBars: 30,
    learningObjectives: [
      '亲身感受 A 股一字跌停板“想卖卖不掉”的真实流动性风险',
      '明白为什么任何单只个股都不能轻易满仓/加杠杆',
      '在恐慌释放、放量撬板并企稳后，理性评估风险与机会',
    ],
    hints: [
      {
        offsetBar: 0,
        title: '教练提示 · 永远为黑天鹅留后手',
        content:
          '看似平静温和的走势下，个股随时可能遭遇业绩爆雷或突发利空。切记控制单票仓位，别把所有身家押在一只票上！',
        type: 'warning',
      },
      {
        offsetBar: 14,
        title: '极端流动性危机来袭',
        content:
          '突发利空导致一字跌停！此时即便你提前挂了止损单，也会因为盘口毫无买盘而无法成交——这就是仓位管理比任何技术指标都更重要的原因。',
        type: 'warning',
      },
      {
        offsetBar: 22,
        title: '观察开板与恐慌出清',
        content:
          '连续跌停后出现巨量开板换手，恐慌盘集中释放。不要在刚撬板的剧烈波动里赌命，等 K 线收稳、波动收窄再判断。',
        type: 'lesson',
      },
    ],
    revealSummary:
      '黑天鹅无法靠技术指标提前预测，能保护你的只有两件事：分散配置（不把鸡蛋放一个篮子）与永不满仓杠杆。在模拟盘里亲历一次跌停板锁死，抵得上十本理论书。',
    candles: buildScenarioCandles(505, '2022-09-01', 36.5, 3800000, 0.1, [
      { days: 30, dailyDrift: 0.002, volatility: 0.016, volumeMult: 1.0 },
      { days: 14, dailyDrift: 0.004, volatility: 0.017, volumeMult: 1.05 }, // calm before storm
      { days: 3, dailyDrift: -0.1, volatility: 0.01, volumeMult: 0.3, forceLimitDownDays: 2 }, // 2 sealed limit-downs + gap open
      { days: 6, dailyDrift: -0.012, volatility: 0.042, volumeMult: 3.2 }, // huge panic turnover
      { days: 14, dailyDrift: 0.002, volatility: 0.021, volumeMult: 1.2 }, // stabilization
      { days: 23, dailyDrift: 0.008, volatility: 0.02, volumeMult: 1.35 }, // gradual repair
    ]),
  },
];

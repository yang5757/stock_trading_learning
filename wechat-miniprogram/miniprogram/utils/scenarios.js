'use strict';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateTradingDates(startDate, count) {
  const dates = [];
  const d = new Date(`${startDate}T00:00:00Z`);
  while (dates.length < count) {
    const day = d.getUTCDay();
    if (day !== 0 && day !== 6) dates.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return dates;
}

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function buildScenarioCandles(seed, startDate, startPrice, baseVolume, limitPct, segments) {
  const rand = mulberry32(seed);
  const totalDays = segments.reduce((s, seg) => s + seg.days, 0);
  const dates = generateTradingDates(startDate, totalDays);
  const candles = [];
  const randNorm = () => {
    const u1 = Math.max(1e-7, rand());
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * rand());
  };

  let prevClose = startPrice;
  let idx = 0;
  for (const seg of segments) {
    for (let d = 0; d < seg.days; d++) {
      const time = dates[idx++];
      const limitUp = limitPct ? round2(prevClose * (1 + limitPct)) : Infinity;
      const limitDown = limitPct ? round2(prevClose * (1 - limitPct)) : 0.01;
      if (seg.forceLimitDownDays && d < seg.forceLimitDownDays && limitPct) {
        candles.push({ time, label: time, open: limitDown, high: limitDown, low: limitDown, close: limitDown, volume: Math.round(baseVolume * 0.25) });
        prevClose = limitDown;
        continue;
      }
      let open = round2(prevClose * (1 + randNorm() * seg.volatility * 0.35));
      let close = round2(prevClose * (1 + seg.dailyDrift + randNorm() * seg.volatility));
      if (limitPct) {
        open = Math.min(limitUp, Math.max(limitDown, open));
        close = Math.min(limitUp, Math.max(limitDown, close));
      } else {
        open = Math.max(0.5, open);
        close = Math.max(0.5, close);
      }
      const top = Math.max(open, close);
      const bot = Math.min(open, close);
      let high = round2(top + Math.abs(randNorm()) * seg.volatility * 0.55 * prevClose);
      let low = round2(Math.max(0.1, bot - Math.abs(randNorm()) * seg.volatility * 0.55 * prevClose));
      if (limitPct) {
        high = Math.min(limitUp, Math.max(high, top));
        low = Math.max(limitDown, Math.min(low, bot));
      }
      const volume = Math.round(baseVolume * seg.volumeMult * (1 + (Math.abs(close - prevClose) / prevClose) * 14) * (0.72 + rand() * 0.56));
      candles.push({ time, label: time, open, high, low, close, volume });
      prevClose = close;
    }
  }
  return candles;
}

const SCENARIOS = [
  {
    id: 'lesson-1',
    codeAlias: 'A股盲测 · STOCK-01',
    realNameReveal: '原型：热门赛道主升浪与放量见顶派发',
    title: '第1关：主升浪与见顶',
    shortTitle: '1.主升见顶',
    difficulty: '入门',
    marketRule: 'CN_A',
    initialCash: 100000,
    warmUpBars: 35,
    hints: [
      { offsetBar: 0, title: '先看结构再动手', content: '站稳蓝色 MA20 可试探 1/4~半仓并挂止损。' },
      { offsetBar: 18, title: '警惕高位放巨量', content: '加速上涨后放巨量滞涨，建议分批止盈或收紧止损。' },
      { offsetBar: 36, title: '趋势破位考验', content: '跌破 MA20 后切忌觉得“便宜”就去抄底。' },
    ],
    candles: buildScenarioCandles(101, '2022-03-01', 22.5, 4200000, 0.1, [
      { days: 35, dailyDrift: 0.001, volatility: 0.017, volumeMult: 0.9 },
      { days: 20, dailyDrift: 0.015, volatility: 0.022, volumeMult: 1.45 },
      { days: 10, dailyDrift: 0.018, volatility: 0.036, volumeMult: 2.6 },
      { days: 10, dailyDrift: -0.003, volatility: 0.032, volumeMult: 2.3 },
      { days: 25, dailyDrift: -0.013, volatility: 0.025, volumeMult: 1.2 },
    ]),
  },
  {
    id: 'lesson-2',
    codeAlias: 'A股盲测 · STOCK-02',
    realNameReveal: '原型：慢熊阴跌与多次诱多反抽',
    title: '第2关：慢熊止损生存',
    shortTitle: '2.慢熊止损',
    difficulty: '入门',
    marketRule: 'CN_A',
    initialCash: 100000,
    warmUpBars: 35,
    hints: [
      { offsetBar: 0, title: '空仓也是操作', content: '空头排列时管住手，抢反弹须严设止损。' },
      { offsetBar: 16, title: '警惕弱反弹诱多', content: '未站稳 MA20 的反弹极易再创新低。' },
    ],
    candles: buildScenarioCandles(202, '2022-05-01', 48.0, 3100000, 0.1, [
      { days: 35, dailyDrift: -0.002, volatility: 0.019, volumeMult: 1.0 },
      { days: 18, dailyDrift: -0.011, volatility: 0.022, volumeMult: 1.15 },
      { days: 8, dailyDrift: 0.013, volatility: 0.021, volumeMult: 1.3 },
      { days: 22, dailyDrift: -0.012, volatility: 0.021, volumeMult: 0.9 },
      { days: 7, dailyDrift: 0.011, volatility: 0.023, volumeMult: 1.1 },
      { days: 15, dailyDrift: -0.009, volatility: 0.018, volumeMult: 0.75 },
    ]),
  },
  {
    id: 'lesson-3',
    codeAlias: 'A股盲测 · STOCK-03',
    realNameReveal: '原型：箱体突破 + 缩量洗盘 + 主升浪',
    title: '第3关：突破与持盈',
    shortTitle: '3.突破持盈',
    difficulty: '进阶',
    marketRule: 'CN_A',
    initialCash: 100000,
    warmUpBars: 35,
    hints: [
      { offsetBar: 0, title: '耐心等放量突破', content: '窄幅箱体突破时顺势上车，目标盈亏比 ≥ 1.8:1。' },
      { offsetBar: 24, title: '扛住正常回踩洗盘', content: '用移动止损代替恐慌手动清仓，让利润奔跑。' },
    ],
    candles: buildScenarioCandles(309, '2022-07-01', 15.2, 2600000, 0.1, [
      { days: 35, dailyDrift: 0.0002, volatility: 0.014, volumeMult: 0.8 },
      { days: 12, dailyDrift: 0.001, volatility: 0.015, volumeMult: 0.85 },
      { days: 14, dailyDrift: 0.017, volatility: 0.023, volumeMult: 1.9 },
      { days: 10, dailyDrift: -0.009, volatility: 0.02, volumeMult: 0.95 },
      { days: 24, dailyDrift: 0.014, volatility: 0.024, volumeMult: 1.7 },
      { days: 10, dailyDrift: 0.001, volatility: 0.021, volumeMult: 1.2 },
    ]),
  },
  {
    id: 'lesson-4',
    codeAlias: '全球ETF · ETF-04',
    realNameReveal: '原型：宽基指数“微笑曲线”定投周期',
    title: '第4关：定投微笑曲线',
    shortTitle: '4.微笑定投',
    difficulty: '实战',
    marketRule: 'US_ETF',
    initialCash: 100000,
    warmUpBars: 30,
    hints: [
      { offsetBar: 0, title: '美股/ETF T+0 规则', content: '先跌后涨的微笑曲线里，对比你和无脑定投谁收益更高。' },
    ],
    candles: buildScenarioCandles(404, '2022-01-03', 320.0, 18000000, null, [
      { days: 30, dailyDrift: 0.001, volatility: 0.012, volumeMult: 1.0 },
      { days: 24, dailyDrift: -0.011, volatility: 0.018, volumeMult: 1.4 },
      { days: 18, dailyDrift: 0.0005, volatility: 0.016, volumeMult: 1.1 },
      { days: 28, dailyDrift: 0.012, volatility: 0.015, volumeMult: 1.25 },
    ]),
  },
  {
    id: 'lesson-5',
    codeAlias: 'A股盲测 · STOCK-05',
    realNameReveal: '原型：黑天鹅一字跌停流动性危机',
    title: '第5关：跌停板危机',
    shortTitle: '5.跌停危机',
    difficulty: '实战',
    marketRule: 'CN_A',
    initialCash: 100000,
    warmUpBars: 30,
    hints: [
      { offsetBar: 0, title: '敬畏单票满仓', content: '突发利空一字跌停时，挂止损也卖不出去！' },
      { offsetBar: 14, title: '极端跌停封死', content: '切身感受流动性枯竭，永远给黑天鹅留后手。' },
    ],
    candles: buildScenarioCandles(505, '2022-09-01', 36.5, 3800000, 0.1, [
      { days: 30, dailyDrift: 0.002, volatility: 0.016, volumeMult: 1.0 },
      { days: 14, dailyDrift: 0.004, volatility: 0.017, volumeMult: 1.05 },
      { days: 3, dailyDrift: -0.1, volatility: 0.01, volumeMult: 0.3, forceLimitDownDays: 2 },
      { days: 6, dailyDrift: -0.012, volatility: 0.042, volumeMult: 3.2 },
      { days: 14, dailyDrift: 0.002, volatility: 0.021, volumeMult: 1.2 },
      { days: 23, dailyDrift: 0.008, volatility: 0.02, volumeMult: 1.35 },
    ]),
  },
];

module.exports = { SCENARIOS };

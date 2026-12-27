'use strict';

const themeUtil = require('../../utils/theme');

function fmtWan(v) {
  return v >= 10000 ? `¥${(v / 10000).toFixed(1)}万` : `¥${Math.round(v)}`;
}

Page({
  data: {
    rootClass: 'app-root',
    initial: 50000,
    monthly: 3000,
    annualRate: 8,
    years: 15,
    totalStr: '¥120.5万',
    principalStr: '¥59.0万',
    profitStr: '¥61.5万',
    drawdownPct: 30,
    recoveryNeeded: '42.9',
    winRate: 45,
    payoff10: 20,
    payoffStr: '2.0',
    expectancy: 0.35,
  },

  onLoad() {
    this._recalc();
  },

  onShow() {
    const appearance = themeUtil.loadAppearance();
    this.setData({ rootClass: themeUtil.buildRootClass(appearance) });
    themeUtil.applyNavBarTheme(appearance);
  },

  _recalc() {
    const { initial, monthly, annualRate, years, drawdownPct, winRate, payoff10 } = this.data;
    const r = annualRate / 100 / 12;
    let bal = initial;
    let prin = initial;
    for (let m = 0; m < years * 12; m++) {
      bal = bal * (1 + r) + monthly;
      prin += monthly;
    }
    const recovery = drawdownPct >= 99 ? 9900 : ((1 / (1 - drawdownPct / 100) - 1) * 100).toFixed(1);
    const payoff = payoff10 / 10;
    const exp = Number(((winRate / 100) * payoff - (1 - winRate / 100)).toFixed(2));
    this.setData({
      totalStr: fmtWan(bal),
      principalStr: fmtWan(prin),
      profitStr: fmtWan(Math.max(0, bal - prin)),
      recoveryNeeded: String(recovery),
      payoffStr: payoff.toFixed(1),
      expectancy: exp,
    });
  },

  onInitial(e) { this.setData({ initial: e.detail.value }, () => this._recalc()); },
  onMonthly(e) { this.setData({ monthly: e.detail.value }, () => this._recalc()); },
  onRate(e) { this.setData({ annualRate: e.detail.value }, () => this._recalc()); },
  onYears(e) { this.setData({ years: e.detail.value }, () => this._recalc()); },
  onDrawdown(e) { this.setData({ drawdownPct: e.detail.value }, () => this._recalc()); },
  onWinRate(e) { this.setData({ winRate: e.detail.value }, () => this._recalc()); },
  onPayoff(e) { this.setData({ payoff10: e.detail.value }, () => this._recalc()); },
});

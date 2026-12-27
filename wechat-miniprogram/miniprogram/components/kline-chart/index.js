'use strict';

const { getCanvasPalette } = require('../../utils/theme');

function fmtVol(v) {
  if (v >= 1e8) return `${(v / 1e8).toFixed(2)}亿`;
  if (v >= 1e4) return `${(v / 1e4).toFixed(1)}万`;
  return String(Math.round(v || 0));
}

function calcSmaArray(candles, period) {
  const out = new Array(candles.length).fill(null);
  let sum = 0;
  for (let i = 0; i < candles.length; i++) {
    sum += candles[i].close;
    if (i >= period) sum -= candles[i - period].close;
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

Component({
  properties: {
    candles: { type: Array, value: [] },
    trades: { type: Array, value: [] },
    avgCost: { type: Number, value: 0 },
    shares: { type: Number, value: 0 },
    stopLossPrice: { type: Number, value: 0 },
    showMA: { type: Boolean, value: true },
    decimals: { type: Number, value: 2 },
    appearance: { type: Object, value: {} },
  },

  data: {
    inspectMode: false,
    activeInfo: null,
    hoverCard: null,
  },

  lifetimes: {
    ready() {
      this._visibleCount = 48;
      this._rightOffset = 0; // 0 = anchored to latest bar
      this._hoverIdx = null;
      this._initCanvas();
    },
  },

  observers: {
    'candles, trades, avgCost, shares, stopLossPrice, showMA, decimals, appearance'() {
      this._recomputeIndicators();
      this._updateActiveInfo(this._hoverIdx);
      this._draw();
    },
  },

  methods: {
    _initCanvas() {
      const query = this.createSelectorQuery();
      query
        .select('#klineCanvas')
        .fields({ node: true, size: true })
        .exec((res) => {
          if (!res || !res[0] || !res[0].node) return;
          const canvas = res[0].node;
          const width = res[0].width;
          const height = res[0].height;
          const dpr = (wx.getWindowInfo && wx.getWindowInfo().pixelRatio) || 2;
          canvas.width = width * dpr;
          canvas.height = height * dpr;
          const ctx = canvas.getContext('2d');
          ctx.scale(dpr, dpr);
          this._canvas = canvas;
          this._ctx = ctx;
          this._width = width;
          this._height = height;
          this._recomputeIndicators();
          this._updateActiveInfo(null);
          this._draw();
        });
    },

    _recomputeIndicators() {
      const list = this.data.candles || [];
      this._ma5 = calcSmaArray(list, 5);
      this._ma20 = calcSmaArray(list, 20);
      this._ma60 = calcSmaArray(list, 60);
    },

    _getWindowRange() {
      const total = (this.data.candles || []).length;
      const count = Math.min(total, Math.max(18, this._visibleCount || 48));
      const maxOffset = Math.max(0, total - count);
      this._rightOffset = Math.min(maxOffset, Math.max(0, this._rightOffset || 0));
      const end = total - this._rightOffset;
      const start = Math.max(0, end - count);
      return { start, end, count: Math.max(1, end - start) };
    },

    _buildInfo(idx) {
      const list = this.data.candles || [];
      if (list.length === 0) return null;
      const safeIdx = idx !== null && idx >= 0 && idx < list.length ? idx : list.length - 1;
      const c = list[safeIdx];
      const prev = safeIdx > 0 ? list[safeIdx - 1].close : c.open;
      const chg = c.close - prev;
      const chgPctVal = prev > 0 ? (chg / prev) * 100 : 0;
      const ampVal = prev > 0 ? ((c.high - c.low) / prev) * 100 : 0;
      const d = this.data.decimals || 2;
      return {
        label: c.label || c.time,
        open: c.open.toFixed(d),
        high: c.high.toFixed(d),
        low: c.low.toFixed(d),
        close: c.close.toFixed(d),
        chgPct: `${chgPctVal >= 0 ? '+' : ''}${chgPctVal.toFixed(2)}%`,
        amp: `${ampVal.toFixed(2)}%`,
        vol: fmtVol(c.volume),
        isUp: chg >= 0,
        ma5: this._ma5 && this._ma5[safeIdx] !== null ? this._ma5[safeIdx].toFixed(d) : '',
        ma20: this._ma20 && this._ma20[safeIdx] !== null ? this._ma20[safeIdx].toFixed(d) : '',
        ma60: this._ma60 && this._ma60[safeIdx] !== null ? this._ma60[safeIdx].toFixed(d) : '',
      };
    },

    _updateActiveInfo(idx) {
      this.setData({ activeInfo: this._buildInfo(idx) });
    },

    _draw() {
      const ctx = this._ctx;
      if (!ctx || !this._width || !this._height) return;
      const W = this._width;
      const H = this._height;
      const list = this.data.candles || [];
      const pal = getCanvasPalette(this.data.appearance);
      const d = this.data.decimals || 2;

      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = pal.bg;
      ctx.fillRect(0, 0, W, H);

      if (list.length === 0) {
        ctx.fillStyle = pal.text;
        ctx.font = '12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('暂无 K 线数据', W / 2, H / 2);
        return;
      }

      const padL = 8;
      const padR = 52;
      const padT = 10;
      const padB = 20;
      const chartW = W - padL - padR;
      const priceH = (H - padT - padB) * 0.74;
      const volTop = padT + priceH + 8;
      const volH = H - volTop - padB;

      const { start, end, count } = this._getWindowRange();
      const slice = list.slice(start, end);

      let minP = Infinity;
      let maxP = -Infinity;
      let maxVol = 1;
      for (let i = start; i < end; i++) {
        const c = list[i];
        if (c.low < minP) minP = c.low;
        if (c.high > maxP) maxP = c.high;
        if (c.volume > maxVol) maxVol = c.volume;
        if (this.data.showMA) {
          for (const arr of [this._ma5, this._ma20, this._ma60]) {
            const v = arr && arr[i];
            if (v !== null && v !== undefined) {
              if (v < minP) minP = v;
              if (v > maxP) maxP = v;
            }
          }
        }
      }
      if (this.data.shares > 0 && this.data.avgCost > 0) {
        minP = Math.min(minP, this.data.avgCost);
        maxP = Math.max(maxP, this.data.avgCost);
      }
      if (this.data.shares > 0 && this.data.stopLossPrice > 0) {
        minP = Math.min(minP, this.data.stopLossPrice);
        maxP = Math.max(maxP, this.data.stopLossPrice);
      }
      const pPad = Math.max(0.01, (maxP - minP) * 0.08);
      minP -= pPad;
      maxP += pPad;
      const pSpan = Math.max(0.001, maxP - minP);

      const stepX = chartW / count;
      const barW = Math.max(2, Math.min(10, stepX * 0.68));
      const toX = (localIdx) => padL + (localIdx + 0.5) * stepX;
      const toY = (px) => padT + ((maxP - px) / pSpan) * priceH;

      // Grid lines & right price axis
      ctx.strokeStyle = pal.grid;
      ctx.lineWidth = 1;
      ctx.fillStyle = pal.text;
      ctx.font = '10px monospace';
      ctx.textAlign = 'left';
      for (let g = 0; g <= 4; g++) {
        const y = padT + (priceH / 4) * g;
        const val = maxP - (pSpan / 4) * g;
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(W - padR, y);
        ctx.stroke();
        ctx.fillText(val.toFixed(d), W - padR + 4, y + 3);
      }

      // Separator line before volume
      ctx.beginPath();
      ctx.moveTo(padL, volTop - 4);
      ctx.lineTo(W - padR, volTop - 4);
      ctx.stroke();

      // Draw Candlesticks & Volume bars
      for (let i = 0; i < slice.length; i++) {
        const c = slice[i];
        const x = toX(i);
        const isUp = c.close >= c.open;
        const color = isUp ? pal.up : pal.down;

        // Wick
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, toY(c.high));
        ctx.lineTo(x, toY(c.low));
        ctx.stroke();

        // Body
        const yO = toY(c.open);
        const yC = toY(c.close);
        const top = Math.min(yO, yC);
        const bh = Math.max(1.5, Math.abs(yC - yO));
        ctx.fillStyle = color;
        ctx.fillRect(x - barW / 2, top, barW, bh);

        // Volume
        const vh = Math.max(1, (c.volume / maxVol) * volH);
        ctx.globalAlpha = 0.4;
        ctx.fillRect(x - barW / 2, volTop + volH - vh, barW, vh);
        ctx.globalAlpha = 1;
      }

      // Draw MA lines
      if (this.data.showMA) {
        const drawLine = (arr, color, lw) => {
          if (!arr) return;
          ctx.strokeStyle = color;
          ctx.lineWidth = lw;
          ctx.beginPath();
          let started = false;
          for (let i = start; i < end; i++) {
            const v = arr[i];
            if (v === null || v === undefined) continue;
            const x = toX(i - start);
            const y = toY(v);
            if (!started) {
              ctx.moveTo(x, y);
              started = true;
            } else ctx.lineTo(x, y);
          }
          ctx.stroke();
        };
        drawLine(this._ma5, '#f59e0b', 1.1);
        drawLine(this._ma20, '#38bdf8', 1.6);
        drawLine(this._ma60, '#c084fc', 1.1);
      }

      // Cost & Stop-Loss horizontal dashed lines
      const drawPriceLine = (px, color, label) => {
        if (!px || px < minP || px > maxP) return;
        const y = toY(px);
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(W - padR, y);
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = color;
        ctx.font = '9px monospace';
        ctx.fillText(label, padL + 4, y - 3);
      };
      if (this.data.shares > 0 && this.data.avgCost > 0) {
        drawPriceLine(this.data.avgCost, '#38bdf8', `成本 ${this.data.avgCost.toFixed(d)}`);
      }
      if (this.data.shares > 0 && this.data.stopLossPrice > 0) {
        drawPriceLine(this.data.stopLossPrice, '#f97316', `止损 ${this.data.stopLossPrice.toFixed(d)}`);
      }

      // Trade Markers
      const trades = this.data.trades || [];
      if (trades.length > 0) {
        const timeToLocal = new Map();
        for (let i = 0; i < slice.length; i++) {
          timeToLocal.set(String(slice[i].time), i);
        }
        ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'center';
        for (const t of trades) {
          const li = timeToLocal.get(String(t.time));
          if (li === undefined) continue;
          const x = toX(li);
          const c = slice[li];
          const isBuy = t.side === 'BUY';
          ctx.fillStyle = isBuy ? '#38bdf8' : t.isStopLossAuto ? '#f97316' : '#eab308';
          const y = isBuy ? Math.min(padT + priceH - 2, toY(c.low) + 12) : Math.max(padT + 10, toY(c.high) - 5);
          ctx.fillText(isBuy ? '▲买' : t.isStopLossAuto ? '▼损' : '▼卖', x, y);
        }
        ctx.textAlign = 'left';
      }

      // Bottom X-axis date ticks
      ctx.fillStyle = pal.text;
      ctx.font = '9px monospace';
      const firstLbl = String(slice[0].time).slice(5);
      const midLbl = String(slice[Math.floor(slice.length / 2)].time).slice(5);
      const lastLbl = String(slice[slice.length - 1].time).slice(5);
      ctx.fillText(firstLbl, padL, H - 5);
      ctx.textAlign = 'center';
      ctx.fillText(midLbl, padL + chartW / 2, H - 5);
      ctx.textAlign = 'right';
      ctx.fillText(lastLbl, W - padR, H - 5);
      ctx.textAlign = 'left';

      // Crosshair overlay if inspecting
      if (this._hoverIdx !== null && this._hoverIdx >= start && this._hoverIdx < end) {
        const li = this._hoverIdx - start;
        const hx = toX(li);
        const hy = toY(list[this._hoverIdx].close);
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = pal.crosshair;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(hx, padT);
        ctx.lineTo(hx, H - padB);
        ctx.moveTo(padL, hy);
        ctx.lineTo(W - padR, hy);
        ctx.stroke();
        ctx.restore();
      }
    },

    _inspectAtX(touchX) {
      const list = this.data.candles || [];
      if (!this._width || list.length === 0) return;
      const padL = 8;
      const padR = 52;
      const chartW = this._width - padL - padR;
      const { start, end, count } = this._getWindowRange();
      const relX = Math.max(0, Math.min(chartW - 1, touchX - padL));
      const localIdx = Math.min(count - 1, Math.floor((relX / chartW) * count));
      const globalIdx = start + localIdx;
      this._hoverIdx = globalIdx;

      const info = this._buildInfo(globalIdx);
      const cardW = 164;
      const placeLeft = touchX > this._width / 2;
      const left = placeLeft ? 10 : Math.max(10, this._width - padR - cardW - 8);
      this.setData({
        activeInfo: info,
        hoverCard: { ...info, left, top: 10 },
      });
      this._draw();
    },

    toggleInspectMode() {
      const next = !this.data.inspectMode;
      this.setData({ inspectMode: next });
      if (!next) {
        this._hoverIdx = null;
        this.setData({ hoverCard: null });
        this._updateActiveInfo(null);
        this._draw();
      } else {
        const list = this.data.candles || [];
        if (list.length > 0 && this._width) {
          this._inspectAtX(this._width * 0.7);
        }
      }
    },

    zoomIn() {
      this._visibleCount = Math.max(18, Math.round((this._visibleCount || 48) * 0.75));
      this._draw();
    },

    zoomOut() {
      this._visibleCount = Math.min(140, Math.round((this._visibleCount || 48) * 1.35));
      this._draw();
    },

    onLongPress(e) {
      const touch = e.touches && e.touches[0];
      if (!touch) return;
      this.setData({ inspectMode: true });
      this._inspectAtX(touch.x);
    },

    onTouchStart(e) {
      const touch = e.touches && e.touches[0];
      if (!touch) return;
      this._dragStartX = touch.x;
      this._dragStartOffset = this._rightOffset || 0;
      if (this.data.inspectMode) {
        this._inspectAtX(touch.x);
      }
    },

    onTouchMove(e) {
      const touch = e.touches && e.touches[0];
      if (!touch) return;
      if (this.data.inspectMode) {
        this._inspectAtX(touch.x);
        return;
      }
      const dx = touch.x - (this._dragStartX || touch.x);
      const stepX = Math.max(4, ((this._width || 300) - 60) / (this._visibleCount || 48));
      const deltaBars = Math.round(dx / stepX);
      this._rightOffset = Math.max(0, (this._dragStartOffset || 0) + deltaBars);
      this._draw();
    },

    onTouchEnd() {
      // Keep inspect card visible while inspectMode is active; tap 查价中 again to dismiss
    },
  },
});

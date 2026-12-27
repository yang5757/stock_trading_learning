'use strict';

const { loadApiConfig } = require('./config');

const etfDirectCache = new Map();

const US_ETF_PROXY_MAP = {
  QQQ: { cnCode: '513100', note: '参考同跟踪纳斯达克100指数的国泰纳指ETF最新季报持仓' },
  SPY: { cnCode: '513500', note: '参考同跟踪标普500指数的博时标普500ETF最新季报持仓' },
  VOO: { cnCode: '513500', note: '参考同跟踪标普500指数的博时标普500ETF最新季报持仓' },
};

const COMMODITY_ETF_NOTES = {
  '518880': '该 ETF 紧密跟踪上海黄金交易所现货黄金合约（Au99.99），底层不含上市公司股票。',
  '159934': '该 ETF 紧密跟踪国内现货黄金合约，底层不含上市公司股票。',
  '159937': '该 ETF 紧密跟踪国内现货黄金合约，底层不含上市公司股票。',
};

function wxGet(url, dataType = 'json', timeout = 15000) {
  return new Promise((resolve, reject) => {
    wx.request({
      url,
      method: 'GET',
      dataType,
      timeout,
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data);
        } else {
          reject(new Error(`HTTP ${res.statusCode}`));
        }
      },
      fail(err) {
        reject(new Error(err.errMsg || '网络请求失败'));
      },
    });
  });
}

function detectMarket(symbol) {
  const lower = String(symbol || '').toLowerCase();
  if (lower.startsWith('us')) return 'US';
  if (lower.startsWith('hk')) return 'HK';
  return 'CN_A';
}

function isCnEtf(symbol) {
  const lower = String(symbol || '').toLowerCase();
  return /^sh(51|56|58)\d{4}$/.test(lower) || /^sz(15|16)\d{4}$/.test(lower);
}

function normalizeQuerySymbol(sym) {
  const trimmed = String(sym || '').trim();
  if (/^us[A-Za-z0-9._-]+$/i.test(trimmed)) {
    return `us${trimmed.slice(2).split('.')[0].toUpperCase()}`;
  }
  return trimmed.toLowerCase();
}

function numOrZero(val) {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function numOrNull(val) {
  if (!val || String(val).trim() === '') return null;
  const n = Number(val);
  return Number.isFinite(n) && n !== 0 ? n : null;
}

function formatQuoteTime(raw) {
  const clean = String(raw || '').trim();
  if (/^\d{14}$/.test(clean)) {
    const date = `${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6, 8)}`;
    const time = `${clean.slice(8, 10)}:${clean.slice(10, 12)}:${clean.slice(12, 14)}`;
    return { display: `${date} ${time}`, date };
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(clean)) {
    return { display: clean, date: clean.slice(0, 10) };
  }
  const today = new Date().toISOString().slice(0, 10);
  return { display: clean || today, date: today };
}

function checkIsTradingHours(market) {
  const now = new Date();
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
  const bj = new Date(utcMs + 8 * 3600000);
  const day = bj.getDay();
  const mins = bj.getHours() * 60 + bj.getMinutes();
  if (market === 'CN_A') {
    if (day === 0 || day === 6) return false;
    return (mins >= 570 && mins <= 690) || (mins >= 780 && mins <= 900);
  }
  if (market === 'HK') {
    if (day === 0 || day === 6) return false;
    return (mins >= 570 && mins <= 720) || (mins >= 780 && mins <= 960);
  }
  if (day === 0) return false;
  if (day === 6 && mins > 300) return false;
  return mins >= 1290 || mins <= 300;
}

function parseQtArrayToQuote(symbol, p) {
  if (!Array.isArray(p) || p.length < 35) return null;
  const market = detectMarket(symbol);
  const fullSymbol = market === 'US' && p[2] ? `us${p[2]}` : symbol;
  const rawVol = numOrZero(p[6]);
  const rawAmt = numOrZero(p[37]);

  const bids = [];
  const asks = [];
  const levels = market === 'CN_A' ? 5 : 1;
  for (let lvl = 0; lvl < levels; lvl++) {
    const bp = numOrZero(p[9 + lvl * 2]);
    const bv = Math.round(numOrZero(p[10 + lvl * 2]));
    if (bp > 0) bids.push({ price: bp, volumeLots: bv });
    const ap = numOrZero(p[19 + lvl * 2]);
    const av = Math.round(numOrZero(p[20 + lvl * 2]));
    if (ap > 0) asks.push({ price: ap, volumeLots: av });
  }
  const { display: quoteTime, date: tradingDate } = formatQuoteTime(p[30]);

  return {
    symbol: fullSymbol,
    code: p[2] || fullSymbol,
    name: p[1] || fullSymbol,
    market,
    isEtf: market === 'CN_A' && isCnEtf(fullSymbol),
    currencySymbol: market === 'US' ? '$' : market === 'HK' ? 'HK$' : '¥',
    price: numOrZero(p[3]),
    prevClose: numOrZero(p[4]),
    open: numOrZero(p[5]),
    high: numOrZero(p[33]),
    low: numOrZero(p[34]),
    change: numOrZero(p[31]),
    changePct: numOrZero(p[32]),
    volumeShares: market === 'CN_A' ? Math.round(rawVol * 100) : Math.round(rawVol),
    turnoverAmount: market === 'CN_A' ? Math.round(rawAmt * 10000) : Math.round(rawAmt),
    turnoverRatePct: numOrNull(p[38]),
    pe: numOrNull(p[39]),
    limitUp: market === 'CN_A' ? numOrNull(p[47]) : null,
    limitDown: market === 'CN_A' ? numOrNull(p[48]) : null,
    quoteTime,
    tradingDate,
    bids,
    asks,
    isTradingHours: checkIsTradingHours(market),
  };
}

/**
 * Parses Tencent's single-request UTF-8 batch quote response (`https://qt.gtimg.cn/utf8/q=...`).
 * Fetches up to 30 stocks in ONE 1-2KB HTTP request (5G-friendly, never exhausts WeChat's 10-task limit!).
 */
function parseUtf8QuotesText(rawText, requestedSymbols) {
  const lines = String(rawText || '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('v_') && l.includes('="'));
  const results = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const eqIdx = line.indexOf('="');
    const key = line.slice(2, eqIdx);
    const body = line.slice(eqIdx + 2, line.lastIndexOf('"'));
    if (!body) continue;
    const p = body.split('~');
    const sym = requestedSymbols[i] || key;
    const q = parseQtArrayToQuote(sym, p);
    if (q) results.push(q);
  }
  return results;
}

function unescapeUnicode(str) {
  return String(str || '').replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) =>
    String.fromCharCode(parseInt(hex, 16)),
  );
}

function parseSearchHint(rawText) {
  const m = String(rawText || '').match(/v_hint="([^"]*)"/);
  if (!m || !m[1]) return [];
  const items = [];
  for (const entry of m[1].split('^').filter(Boolean)) {
    const parts = entry.split('~');
    if (parts.length < 5) continue;
    const [mkt, rawCode, rawName, , rawCat] = parts;
    const lowerMkt = mkt.toLowerCase();
    if (!['sh', 'sz', 'hk', 'us'].includes(lowerMkt)) continue;
    const cat = rawCat.toUpperCase();
    if (cat.includes('ZS') || cat.includes('ZQ')) continue;
    const market = lowerMkt === 'us' ? 'US' : lowerMkt === 'hk' ? 'HK' : 'CN_A';
    const symbol = lowerMkt === 'us' ? `us${rawCode.toUpperCase()}` : `${lowerMkt}${rawCode}`;
    items.push({ symbol, code: rawCode.toUpperCase(), name: unescapeUnicode(rawName), market, category: cat });
  }
  return items.slice(0, 12);
}

function parseHoldingsHtml(rawText, symbol, fundCode, note) {
  const contentMatch = String(rawText || '').match(/content:"([\s\S]*?)",arryear/);
  const html = contentMatch ? contentMatch[1] : String(rawText || '');
  const firstBox = html.split("class='boxitem w790'")[1] || html;
  const dateMatch = firstBox.match(/截止至：<font[^>]*>([^<]+)<\/font>/);
  const reportDate = (dateMatch ? dateMatch[1] : '').trim();

  const rows = [...firstBox.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((r) =>
    [...r[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) =>
      c[1].replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim(),
    ),
  );
  let codeIdx = 1;
  let nameIdx = 2;
  let weightIdx = 6;
  const header = rows[0] || [];
  for (let i = 0; i < header.length; i++) {
    if (header[i].includes('股票代码')) codeIdx = i;
    else if (header[i].includes('股票名称')) nameIdx = i;
    else if (header[i].includes('占净值比例')) weightIdx = i;
  }

  const holdings = [];
  for (let i = 1; i < rows.length && holdings.length < 10; i++) {
    const row = rows[i];
    if (row.length <= Math.max(codeIdx, nameIdx, weightIdx)) continue;
    const code = row[codeIdx];
    const name = row[nameIdx];
    const weightPct = Number(row[weightIdx].replace('%', '').trim());
    if (!code || !name || !Number.isFinite(weightPct)) continue;
    let hSym = `us${code.toUpperCase()}`;
    let hMkt = 'US';
    let hCur = '$';
    if (/^\d{6}$/.test(code)) {
      hMkt = 'CN_A';
      hCur = '¥';
      hSym = code.startsWith('6') || code.startsWith('5') ? `sh${code}` : `sz${code}`;
    } else if (/^\d{5}$/.test(code)) {
      hMkt = 'HK';
      hCur = 'HK$';
      hSym = `hk${code}`;
    }
    holdings.push({
      rank: holdings.length + 1,
      code,
      name,
      symbol: hSym,
      market: hMkt,
      weightPct,
      price: null,
      changePct: null,
      currencySymbol: hCur,
    });
  }
  return {
    symbol,
    fundCode,
    reportDate,
    top10WeightPct: Number(holdings.reduce((s, h) => s + h.weightPct, 0).toFixed(2)),
    note,
    holdings,
  };
}

// ===== Direct Phone-to-HTTPS Handlers (Single-Request UTF-8 Batch + 5G Mirror Fallback) =====

async function directQuotes(symbols) {
  const list = (Array.isArray(symbols) ? symbols : String(symbols || '').split(','))
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 30);
  if (list.length === 0) return { quotes: [], fetchedAt: Date.now() };

  const queryList = list.map(normalizeQuerySymbol).join(',');
  try {
    const raw = await wxGet(`https://qt.gtimg.cn/utf8/q=${encodeURIComponent(queryList)}`, 'text');
    return { quotes: parseUtf8QuotesText(raw, list), fetchedAt: Date.now() };
  } catch {
    // Mirror fallback for carriers with routing hiccups on qt.gtimg.cn
    const raw = await wxGet(`https://web.sqt.gtimg.cn/utf8/q=${encodeURIComponent(queryList)}`, 'text');
    return { quotes: parseUtf8QuotesText(raw, list), fetchedAt: Date.now() };
  }
}

async function directSearch(q) {
  const txt = await wxGet(
    `https://smartbox.gtimg.cn/s3/?v=2&q=${encodeURIComponent(q)}&t=all`,
    'text',
  );
  return { items: parseSearchHint(txt) };
}

async function fetchFqKlineWithFallback(param) {
  try {
    return await wxGet(
      `https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=${encodeURIComponent(param)}`,
      'json',
    );
  } catch {
    // Carrier/IPv6 fallback mirror
    return await wxGet(
      `https://proxy.finance.qq.com/ifzqgtimg/appstock/app/newfqkline/get?param=${encodeURIComponent(param)}`,
      'json',
    );
  }
}

async function directKline(symbol, period = 'day', count = 250) {
  const market = detectMarket(symbol);
  if (['m5', 'm15', 'm60'].includes(period)) {
    const safeCount = Math.min(320, Math.max(20, Number(count) || 140));
    const querySym = market === 'US' ? symbol : symbol.toLowerCase();
    let json;
    try {
      json = await wxGet(
        `https://ifzq.gtimg.cn/appstock/app/kline/mkline?param=${encodeURIComponent(querySym)},${period},,${safeCount}`,
        'json',
      );
    } catch {
      json = await wxGet(
        `https://proxy.finance.qq.com/ifzqgtimg/appstock/app/kline/mkline?param=${encodeURIComponent(querySym)},${period},,${safeCount}`,
        'json',
      );
    }
    const node = (json && json.data && (json.data[querySym] || Object.values(json.data)[0])) || {};
    const rows = node[period] || [];
    const candles = rows
      .map((row) => {
        const s = String(row[0] || '');
        if (!/^\d{12}$/.test(s)) return null;
        return {
          time: `${s.slice(4, 6)}-${s.slice(6, 8)} ${s.slice(8, 10)}:${s.slice(10, 12)}`,
          label: `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)} ${s.slice(8, 10)}:${s.slice(10, 12)}`,
          open: Number(row[1]),
          close: Number(row[2]),
          high: Number(row[3]),
          low: Number(row[4]),
          volume: market === 'CN_A' ? Math.round(Number(row[5]) * 100) : Math.round(Number(row[5])),
        };
      })
      .filter((c) => c && Number.isFinite(c.close));
    return { symbol, period, candles, fetchedAt: Date.now() };
  }

  let kSym = market === 'US' ? symbol : symbol.toLowerCase();
  if (market === 'US' && !kSym.includes('.')) {
    const qr = await directQuotes([kSym]);
    if (qr.quotes[0]) kSym = qr.quotes[0].symbol;
  }
  const kPeriod = period === 'month' ? 'month' : period === 'week' ? 'week' : 'day';
  const maxAllowed = kPeriod === 'day' ? 1300 : kPeriod === 'week' ? 520 : 240;
  const targetCount = Math.min(maxAllowed, Math.max(20, Number(count) || 250));

  const byDate = new Map();
  let endDate = '';
  const maxChunks = Math.ceil(targetCount / 640);
  for (let step = 0; step < maxChunks && byDate.size < targetCount; step++) {
    const chunkSize = Math.min(640, targetCount - byDate.size + 10);
    const json = await fetchFqKlineWithFallback(`${kSym},${kPeriod},,${endDate},${chunkSize},qfq`);
    const node = (json && json.data && (json.data[kSym] || Object.values(json.data)[0])) || {};
    const rows = node[`qfq${kPeriod}`] || node[kPeriod] || [];
    if (rows.length === 0) break;
    const prevSize = byDate.size;
    for (const row of rows) {
      const dateStr = String(row[0] || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) continue;
      const open = Number(row[1]);
      const close = Number(row[2]);
      if (!Number.isFinite(open) || !Number.isFinite(close)) continue;
      byDate.set(dateStr, {
        time: dateStr,
        label: dateStr,
        open,
        close,
        high: Number(row[3]),
        low: Number(row[4]),
        volume: market === 'CN_A' ? Math.round(Number(row[5]) * 100) : Math.round(Number(row[5])),
      });
    }
    if (byDate.size === prevSize || rows.length < 600) break;
    const d = new Date(`${rows[0][0]}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    endDate = d.toISOString().slice(0, 10);
  }
  const merged = Array.from(byDate.values()).sort((a, b) => String(a.time).localeCompare(String(b.time)));
  const candles = merged.length > targetCount ? merged.slice(merged.length - targetCount) : merged;
  return { symbol, period, candles, fetchedAt: Date.now() };
}

async function directEtfHoldings(symbol) {
  const lower = String(symbol || '').trim().toLowerCase();
  let fundCode = '';
  let note;
  if (/^(sh|sz)\d{6}$/.test(lower)) fundCode = lower.slice(2);
  else if (lower.startsWith('us')) {
    const mapped = US_ETF_PROXY_MAP[symbol.slice(2).split('.')[0].toUpperCase()];
    if (mapped) {
      fundCode = mapped.cnCode;
      note = mapped.note;
    }
  }
  if (!fundCode) return { symbol, fundCode: '', reportDate: '', top10WeightPct: 0, note: '暂支持 A 股场内 ETF 及主流宽基 ETF。', holdings: [] };
  if (COMMODITY_ETF_NOTES[fundCode]) {
    return { symbol, fundCode, reportDate: '', top10WeightPct: 0, note: COMMODITY_ETF_NOTES[fundCode], holdings: [] };
  }

  let data;
  const cached = etfDirectCache.get(fundCode);
  if (cached && cached.expiresAt > Date.now()) {
    data = { ...cached.data, symbol, note: note || cached.data.note };
  } else {
    const raw = await wxGet(
      `https://fundf10.eastmoney.com/FundArchivesDatas.aspx?type=jjcc&code=${encodeURIComponent(fundCode)}&topline=10`,
      'text',
    );
    data = parseHoldingsHtml(raw, symbol, fundCode, note);
    if (data.holdings.length > 0) {
      etfDirectCache.set(fundCode, { expiresAt: Date.now() + 30 * 60 * 1000, data });
    }
  }
  if (data.holdings.length > 0) {
    try {
      const qr = await directQuotes(data.holdings.map((h) => h.symbol));
      const map = new Map(qr.quotes.map((q) => [normalizeQuerySymbol(q.symbol), q]));
      data.holdings = data.holdings.map((h) => {
        const q = map.get(normalizeQuerySymbol(h.symbol));
        return q ? { ...h, symbol: q.symbol, price: q.price, changePct: q.changePct, currencySymbol: q.currencySymbol } : h;
      });
    } catch {
      // keep unenriched holdings if quote lookup fails
    }
  }
  return data;
}

// ===== Local Proxy & Cloud Function Fallbacks =====

function callLocalProxy(path) {
  const cfg = loadApiConfig();
  const base = (cfg.localBaseUrl || 'http://127.0.0.1:5173').replace(/\/$/, '');
  return wxGet(`${base}${path}`, 'json');
}

function callCloudFunction(action, params) {
  if (!wx.cloud || !wx.cloud.callFunction) {
    return Promise.reject(new Error('未开启微信云开发，请切回「手机直连」模式。'));
  }
  return new Promise((resolve, reject) => {
    wx.cloud.callFunction({
      name: 'marketProxy',
      data: { action, ...params },
      success(res) {
        const result = res.result || {};
        if (result.error) reject(new Error(result.error));
        else resolve(result);
      },
      fail(err) {
        reject(new Error(`云函数调用失败：${err.errMsg || err}`));
      },
    });
  });
}

function searchMarket(q) {
  const mode = loadApiConfig().mode;
  if (mode === 'direct') return directSearch(q);
  if (mode === 'cloud') return callCloudFunction('search', { q });
  return callLocalProxy(`/api/market/search?q=${encodeURIComponent(q)}`);
}

function fetchQuotes(symbols) {
  const mode = loadApiConfig().mode;
  if (mode === 'direct') return directQuotes(symbols);
  const list = Array.isArray(symbols) ? symbols.join(',') : String(symbols || '');
  if (mode === 'cloud') return callCloudFunction('quotes', { symbols: list });
  return callLocalProxy(`/api/market/quotes?symbols=${encodeURIComponent(list)}`);
}

function fetchKline(symbol, period = 'day', count = 250) {
  const mode = loadApiConfig().mode;
  if (mode === 'direct') return directKline(symbol, period, count);
  if (mode === 'cloud') return callCloudFunction('kline', { symbol, period, count });
  return callLocalProxy(`/api/market/kline?symbol=${encodeURIComponent(symbol)}&period=${encodeURIComponent(period)}&count=${count}`);
}

function fetchEtfHoldings(symbol) {
  const mode = loadApiConfig().mode;
  if (mode === 'direct') return directEtfHoldings(symbol);
  if (mode === 'cloud') return callCloudFunction('etfHoldings', { symbol });
  return callLocalProxy(`/api/market/etf-holdings?symbol=${encodeURIComponent(symbol)}`);
}

module.exports = {
  searchMarket,
  fetchQuotes,
  fetchKline,
  fetchEtfHoldings,
  _parsers: {
    parseQtArrayToQuote,
    parseUtf8QuotesText,
    parseSearchHint,
    parseHoldingsHtml,
  },
};

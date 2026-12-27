import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';

export interface OrderBookLevel {
  price: number;
  volumeLots: number;
}

export interface LiveQuote {
  symbol: string; // e.g. sh600519, sz300750, hk00700, usAAPL.OQ
  code: string;
  name: string;
  market: 'CN_A' | 'HK' | 'US';
  isEtf: boolean;
  currencySymbol: string;
  price: number;
  prevClose: number;
  open: number;
  high: number;
  low: number;
  change: number;
  changePct: number;
  volumeShares: number; // exact shares (converted from lots for CN_A)
  turnoverAmount: number; // in quote currency
  turnoverRatePct: number | null;
  pe: number | null;
  limitUp: number | null;
  limitDown: number | null;
  quoteTime: string;
  tradingDate: string; // YYYY-MM-DD
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
  isTradingHours: boolean;
}

export interface SearchItem {
  symbol: string;
  code: string;
  name: string;
  market: 'CN_A' | 'HK' | 'US';
  category: string;
}

export interface LiveCandle {
  /** 'YYYY-MM-DD' for daily candles, or unix seconds (Beijing display clock) for intraday */
  time: string | number;
  /** Human-readable display label (e.g. '2026-12-25' or '2026-12-25 14:50') */
  label: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number; // exact shares
}

export interface EtfHolding {
  rank: number;
  code: string;
  name: string;
  symbol: string;
  market: 'CN_A' | 'HK' | 'US';
  weightPct: number;
  price: number | null;
  changePct: number | null;
  currencySymbol: string;
}

export interface EtfHoldingsResponse {
  symbol: string;
  fundCode: string;
  reportTitle: string;
  reportDate: string;
  top10WeightPct: number;
  note?: string;
  holdings: EtfHolding[];
}

const FETCH_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  Referer: 'https://gu.qq.com/',
};

async function fetchGbkText(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: FETCH_HEADERS,
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error(`Upstream HTTP ${res.status}`);
  }
  const buf = await res.arrayBuffer();
  return new TextDecoder('gbk').decode(buf);
}

function detectMarket(symbol: string): 'CN_A' | 'HK' | 'US' {
  const lower = symbol.toLowerCase();
  if (lower.startsWith('us')) return 'US';
  if (lower.startsWith('hk')) return 'HK';
  return 'CN_A';
}

function isCnEtf(symbol: string): boolean {
  const lower = symbol.toLowerCase();
  return (
    /^sh(51|56|58)\d{4}$/.test(lower) ||
    /^sz(15|16)\d{4}$/.test(lower)
  );
}

/**
 * Checks whether the target market is currently inside regular trading hours.
 */
function checkIsTradingHours(market: 'CN_A' | 'HK' | 'US'): boolean {
  const now = new Date();
  // Convert to UTC+8 (Beijing/HK time)
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
  const bj = new Date(utcMs + 8 * 3600000);
  const day = bj.getDay();
  const mins = bj.getHours() * 60 + bj.getMinutes();

  if (market === 'CN_A') {
    if (day === 0 || day === 6) return false;
    return (mins >= 9 * 60 + 30 && mins <= 11 * 60 + 30) || (mins >= 13 * 60 && mins <= 15 * 60);
  }
  if (market === 'HK') {
    if (day === 0 || day === 6) return false;
    return (mins >= 9 * 60 + 30 && mins <= 12 * 60) || (mins >= 13 * 60 && mins <= 16 * 60);
  }
  // US regular session approx 21:30 - 04:00 Beijing time (Mon night - Sat early morning)
  if (day === 0) return false;
  if (day === 6 && mins > 5 * 60) return false;
  return mins >= 21 * 60 + 30 || mins <= 5 * 60;
}

function formatQuoteTime(raw: string): { display: string; date: string } {
  const clean = (raw || '').trim();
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

function numOrZero(val: string | undefined): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function numOrNull(val: string | undefined): number | null {
  if (!val || val.trim() === '') return null;
  const n = Number(val);
  return Number.isFinite(n) && n !== 0 ? n : null;
}

function normalizeQuerySymbol(sym: string): string {
  const trimmed = sym.trim();
  if (/^us[A-Za-z0-9._-]+$/i.test(trimmed)) {
    // qt.gtimg.cn accepts usAAPL (strip .OQ/.N/.AM suffix for quote endpoint)
    const core = trimmed.slice(2).split('.')[0].toUpperCase();
    return `us${core}`;
  }
  return trimmed.toLowerCase();
}

export function parseTencentQuotes(
  rawText: string,
  requestedSymbols: string[],
): LiveQuote[] {
  const lines = rawText
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('v_') && l.includes('="'));

  const results: LiveQuote[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const eqIdx = line.indexOf('="');
    const key = line.slice(2, eqIdx); // e.g. sh600519 or usAAPL
    const body = line.slice(eqIdx + 2, line.lastIndexOf('"'));
    if (!body) continue;

    const p = body.split('~');
    if (p.length < 35) continue;

    const market = detectMarket(key);
    const fullSymbol =
      market === 'US' && p[2]
        ? `us${p[2]}`
        : requestedSymbols[i] || key;

    const price = numOrZero(p[3]);
    const prevClose = numOrZero(p[4]);
    const open = numOrZero(p[5]);
    const rawVol = numOrZero(p[6]);
    const volumeShares = market === 'CN_A' ? Math.round(rawVol * 100) : Math.round(rawVol);
    const rawAmt = numOrZero(p[37]);
    const turnoverAmount = market === 'CN_A' ? Math.round(rawAmt * 10000) : Math.round(rawAmt);

    const bids: OrderBookLevel[] = [];
    const asks: OrderBookLevel[] = [];
    if (market === 'CN_A') {
      for (let lvl = 0; lvl < 5; lvl++) {
        const bp = numOrZero(p[9 + lvl * 2]);
        const bv = Math.round(numOrZero(p[10 + lvl * 2]));
        if (bp > 0) bids.push({ price: bp, volumeLots: bv });

        const ap = numOrZero(p[19 + lvl * 2]);
        const av = Math.round(numOrZero(p[20 + lvl * 2]));
        if (ap > 0) asks.push({ price: ap, volumeLots: av });
      }
    } else {
      const bp = numOrZero(p[9]);
      const bv = Math.round(numOrZero(p[10]));
      if (bp > 0) bids.push({ price: bp, volumeLots: bv });
      const ap = numOrZero(p[19]);
      const av = Math.round(numOrZero(p[20]));
      if (ap > 0) asks.push({ price: ap, volumeLots: av });
    }

    const { display: quoteTime, date: tradingDate } = formatQuoteTime(p[30]);

    results.push({
      symbol: fullSymbol,
      code: p[2] || fullSymbol,
      name: p[1] || fullSymbol,
      market,
      isEtf: market === 'CN_A' && isCnEtf(fullSymbol),
      currencySymbol: market === 'US' ? '$' : market === 'HK' ? 'HK$' : '¥',
      price,
      prevClose,
      open,
      high: numOrZero(p[33]),
      low: numOrZero(p[34]),
      change: numOrZero(p[31]),
      changePct: numOrZero(p[32]),
      volumeShares,
      turnoverAmount,
      turnoverRatePct: numOrNull(p[38]),
      pe: numOrNull(p[39]),
      limitUp: market === 'CN_A' ? numOrNull(p[47]) : null,
      limitDown: market === 'CN_A' ? numOrNull(p[48]) : null,
      quoteTime,
      tradingDate,
      bids,
      asks,
      isTradingHours: checkIsTradingHours(market),
    });
  }

  return results;
}

function unescapeUnicode(str: string): string {
  return str.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) =>
    String.fromCharCode(parseInt(hex, 16)),
  );
}

export function parseTencentSearch(rawText: string): SearchItem[] {
  const m = rawText.match(/v_hint="([^"]*)"/);
  if (!m || !m[1]) return [];
  const entries = m[1].split('^').filter(Boolean);
  const items: SearchItem[] = [];

  for (const entry of entries) {
    const parts = entry.split('~');
    if (parts.length < 5) continue;
    const [mkt, rawCode, rawName, , rawCat] = parts;
    const lowerMkt = mkt.toLowerCase();
    if (!['sh', 'sz', 'hk', 'us'].includes(lowerMkt)) continue;

    // Filter out non-tradable indices / bonds if desired, keep stocks & ETFs
    const cat = rawCat.toUpperCase();
    if (cat.includes('ZS') || cat.includes('ZQ')) continue;

    let symbol = `${lowerMkt}${rawCode}`;
    let market: 'CN_A' | 'HK' | 'US' = 'CN_A';
    if (lowerMkt === 'us') {
      symbol = `us${rawCode.toUpperCase()}`;
      market = 'US';
    } else if (lowerMkt === 'hk') {
      market = 'HK';
    }

    items.push({
      symbol,
      code: rawCode.toUpperCase(),
      name: unescapeUnicode(rawName),
      market,
      category: cat,
    });
  }
  return items.slice(0, 12);
}

function parseIntradayTimestamp(raw: string): { ts: number; label: string } | null {
  if (!/^\d{12}$/.test(raw)) return null;
  const y = Number(raw.slice(0, 4));
  const mo = Number(raw.slice(4, 6));
  const d = Number(raw.slice(6, 8));
  const hh = Number(raw.slice(8, 10));
  const mm = Number(raw.slice(10, 12));
  // Store as UTC epoch matching Beijing clock so lightweight-charts displays exact Beijing HH:mm
  const ts = Math.floor(Date.UTC(y, mo - 1, d, hh, mm) / 1000);
  const label = `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)} ${raw.slice(8, 10)}:${raw.slice(10, 12)}`;
  return { ts, label };
}

async function fetchQuotes(symbols: string[]): Promise<LiveQuote[]> {
  if (symbols.length === 0) return [];
  const queryList = symbols.map(normalizeQuerySymbol).join(',');
  const raw = await fetchGbkText(`https://qt.gtimg.cn/q=${encodeURIComponent(queryList)}`);
  return parseTencentQuotes(raw, symbols);
}

async function fetchSingleFqKlineChunk(
  klineSymbol: string,
  kPeriod: 'day' | 'week' | 'month',
  count: number,
  endDate = '',
  market: 'CN_A' | 'HK' | 'US',
): Promise<LiveCandle[]> {
  const chunkCount = Math.min(640, Math.max(20, count));
  const url = `https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=${encodeURIComponent(klineSymbol)},${kPeriod},,${encodeURIComponent(endDate)},${chunkCount},qfq`;
  const raw = await fetchGbkText(url);
  const json = JSON.parse(raw) as {
    data?: Record<string, Record<string, unknown>>;
  };
  const node = json.data?.[klineSymbol] ?? Object.values(json.data ?? {})[0];
  const rows =
    ((node?.[`qfq${kPeriod}`] ?? node?.[kPeriod]) as unknown[][]) ?? [];

  const candles: LiveCandle[] = [];
  for (const row of rows) {
    const dateStr = String(row[0] ?? '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) continue;
    // Tencent order: [date, open, close, high, low, volume]
    const open = Number(row[1]);
    const close = Number(row[2]);
    const high = Number(row[3]);
    const low = Number(row[4]);
    const rawVol = Number(row[5]);
    if (!Number.isFinite(open) || !Number.isFinite(close)) continue;
    candles.push({
      time: dateStr,
      label: dateStr,
      open,
      high,
      low,
      close,
      volume: market === 'CN_A' ? Math.round(rawVol * 100) : Math.round(rawVol),
    });
  }
  return candles;
}

function prevCalendarDate(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

async function fetchKline(
  symbol: string,
  period: string,
  count: number,
): Promise<LiveCandle[]> {
  const market = detectMarket(symbol);

  if (period === 'm5' || period === 'm15' || period === 'm60') {
    const safeCount = Math.min(320, Math.max(20, count));
    const querySym = market === 'US' ? symbol : symbol.toLowerCase();
    const url = `https://ifzq.gtimg.cn/appstock/app/kline/mkline?param=${encodeURIComponent(querySym)},${period},,${safeCount}`;
    const raw = await fetchGbkText(url);
    const json = JSON.parse(raw) as {
      data?: Record<string, Record<string, unknown>>;
    };
    const node = json.data?.[querySym] ?? Object.values(json.data ?? {})[0];
    const rows = (node?.[period] as unknown[][]) ?? [];
    const candles: LiveCandle[] = [];
    for (const row of rows) {
      const parsed = parseIntradayTimestamp(String(row[0] ?? ''));
      if (!parsed) continue;
      // Tencent order: [time, open, close, high, low, volume]
      const open = Number(row[1]);
      const close = Number(row[2]);
      const high = Number(row[3]);
      const low = Number(row[4]);
      const rawVol = Number(row[5]);
      if (!Number.isFinite(open) || !Number.isFinite(close)) continue;
      candles.push({
        time: parsed.ts,
        label: parsed.label,
        open,
        high,
        low,
        close,
        volume: market === 'CN_A' ? Math.round(rawVol * 100) : Math.round(rawVol),
      });
    }
    return candles;
  }

  // Daily, Weekly, or Monthly (qfq前复权) with automatic multi-chunk paging for long spans (up to 5+ years daily)
  const kPeriod: 'day' | 'week' | 'month' =
    period === 'month' ? 'month' : period === 'week' ? 'week' : 'day';
  const maxAllowed = kPeriod === 'day' ? 1300 : kPeriod === 'week' ? 520 : 240;
  const targetCount = Math.min(maxAllowed, Math.max(20, count));

  let klineSymbol = market === 'US' ? symbol : symbol.toLowerCase();
  if (market === 'US' && !klineSymbol.includes('.')) {
    const quotes = await fetchQuotes([klineSymbol]);
    if (quotes[0]?.symbol) {
      klineSymbol = quotes[0].symbol;
    }
  }

  const byDate = new Map<string, LiveCandle>();
  let endDate = '';
  const maxChunks = Math.ceil(targetCount / 640);

  for (let step = 0; step < maxChunks && byDate.size < targetCount; step++) {
    const remaining = targetCount - byDate.size;
    const chunk = await fetchSingleFqKlineChunk(
      klineSymbol,
      kPeriod,
      Math.min(640, remaining + 10),
      endDate,
      market,
    );
    if (chunk.length === 0) break;
    const prevSize = byDate.size;
    for (const c of chunk) {
      byDate.set(String(c.time), c);
    }
    if (byDate.size === prevSize || chunk.length < 600) break;
    endDate = prevCalendarDate(String(chunk[0].time));
  }

  const merged = Array.from(byDate.values()).sort((a, b) =>
    String(a.time).localeCompare(String(b.time)),
  );
  return merged.length > targetCount
    ? merged.slice(merged.length - targetCount)
    : merged;
}

const etfHoldingsCache = new Map<
  string,
  { expiresAt: number; data: EtfHoldingsResponse }
>();

const US_ETF_PROXY_MAP: Record<string, { cnCode: string; note: string }> = {
  QQQ: {
    cnCode: '513100',
    note: '参考同跟踪纳斯达克100指数的国泰纳指ETF最新季报持仓结构',
  },
  SPY: {
    cnCode: '513500',
    note: '参考同跟踪标普500指数的博时标普500ETF最新季报持仓结构',
  },
  VOO: {
    cnCode: '513500',
    note: '参考同跟踪标普500指数的博时标普500ETF最新季报持仓结构',
  },
};

const COMMODITY_ETF_NOTES: Record<string, string> = {
  '518880': '该 ETF 紧密跟踪上海黄金交易所现货黄金合约（Au99.99），底层资产为实物黄金合约，不含上市公司股票成分。',
  '159934': '该 ETF 紧密跟踪国内现货黄金合约，底层资产为黄金合约，不含上市公司股票成分。',
  '159937': '该 ETF 紧密跟踪国内现货黄金合约，底层资产为黄金合约，不含上市公司股票成分。',
};

function inferHoldingSymbol(rawCode: string): {
  symbol: string;
  market: 'CN_A' | 'HK' | 'US';
  currencySymbol: string;
} {
  const code = rawCode.trim().toUpperCase();
  if (/^\d{6}$/.test(code)) {
    if (code.startsWith('6') || code.startsWith('5')) {
      return { symbol: `sh${code}`, market: 'CN_A', currencySymbol: '¥' };
    }
    if (code.startsWith('0') || code.startsWith('3') || code.startsWith('1')) {
      return { symbol: `sz${code}`, market: 'CN_A', currencySymbol: '¥' };
    }
    return { symbol: `bj${code}`, market: 'CN_A', currencySymbol: '¥' };
  }
  if (/^\d{5}$/.test(code)) {
    return { symbol: `hk${code}`, market: 'HK', currencySymbol: 'HK$' };
  }
  return { symbol: `us${code}`, market: 'US', currencySymbol: '$' };
}

export function parseEastmoneyHoldingsHtml(
  rawText: string,
  symbol: string,
  fundCode: string,
  note?: string,
): EtfHoldingsResponse {
  const contentMatch = rawText.match(/content:"([\s\S]*?)",arryear/);
  const html = contentMatch ? contentMatch[1] : rawText;
  const firstBox = html.split("class='boxitem w790'")[1] ?? html;

  const titleMatch = firstBox.match(/<label class='left'>([\s\S]*?)<\/label>/);
  const reportTitle = (titleMatch?.[1] ?? '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const dateMatch = firstBox.match(/截止至：<font[^>]*>([^<]+)<\/font>/);
  const reportDate = (dateMatch?.[1] ?? '').trim();

  const trMatches = [...firstBox.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)];
  const rows = trMatches.map((r) =>
    [...r[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) =>
      c[1]
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .trim(),
    ),
  );

  let codeIdx = 1;
  let nameIdx = 2;
  let weightIdx = 6;
  const header = rows[0] ?? [];
  for (let i = 0; i < header.length; i++) {
    if (header[i].includes('股票代码')) codeIdx = i;
    else if (header[i].includes('股票名称')) nameIdx = i;
    else if (header[i].includes('占净值比例')) weightIdx = i;
  }

  const holdings: EtfHolding[] = [];
  for (let i = 1; i < rows.length && holdings.length < 10; i++) {
    const row = rows[i];
    if (row.length <= Math.max(codeIdx, nameIdx, weightIdx)) continue;
    const code = row[codeIdx];
    const name = row[nameIdx];
    const weightStr = row[weightIdx].replace('%', '').trim();
    const weightPct = Number(weightStr);
    if (!code || !name || !Number.isFinite(weightPct)) continue;

    const inferred = inferHoldingSymbol(code);
    holdings.push({
      rank: holdings.length + 1,
      code,
      name,
      symbol: inferred.symbol,
      market: inferred.market,
      weightPct,
      price: null,
      changePct: null,
      currencySymbol: inferred.currencySymbol,
    });
  }

  const top10WeightPct = Number(
    holdings.reduce((s, h) => s + h.weightPct, 0).toFixed(2),
  );

  return {
    symbol,
    fundCode,
    reportTitle,
    reportDate,
    top10WeightPct,
    note,
    holdings,
  };
}

async function fetchEtfHoldings(symbol: string): Promise<EtfHoldingsResponse> {
  const lower = symbol.trim().toLowerCase();
  let fundCode = '';
  let note: string | undefined;

  if (/^(sh|sz)\d{6}$/.test(lower)) {
    fundCode = lower.slice(2);
  } else if (lower.startsWith('us')) {
    const core = symbol.slice(2).split('.')[0].toUpperCase();
    const mapped = US_ETF_PROXY_MAP[core];
    if (mapped) {
      fundCode = mapped.cnCode;
      note = mapped.note;
    }
  }

  if (!fundCode) {
    return {
      symbol,
      fundCode: '',
      reportTitle: '',
      reportDate: '',
      top10WeightPct: 0,
      note: '暂仅支持 A 股场内 ETF 及主流指数 ETF 的前十大重仓股查询。',
      holdings: [],
    };
  }

  if (COMMODITY_ETF_NOTES[fundCode]) {
    return {
      symbol,
      fundCode,
      reportTitle: '大宗商品合约型 ETF',
      reportDate: '',
      top10WeightPct: 0,
      note: COMMODITY_ETF_NOTES[fundCode],
      holdings: [],
    };
  }

  const cached = etfHoldingsCache.get(fundCode);
  let baseData: EtfHoldingsResponse;
  if (cached && cached.expiresAt > Date.now()) {
    baseData = { ...cached.data, symbol, note: note ?? cached.data.note };
  } else {
    const url = `https://fundf10.eastmoney.com/FundArchivesDatas.aspx?type=jjcc&code=${encodeURIComponent(fundCode)}&topline=10`;
    const res = await fetch(url, {
      headers: {
        ...FETCH_HEADERS,
        Referer: 'https://fundf10.eastmoney.com/',
      },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) {
      throw new Error(`ETF持仓接口 HTTP ${res.status}`);
    }
    const rawText = await res.text();
    baseData = parseEastmoneyHoldingsHtml(rawText, symbol, fundCode, note);
    if (baseData.holdings.length > 0) {
      etfHoldingsCache.set(fundCode, {
        expiresAt: Date.now() + 30 * 60 * 1000,
        data: baseData,
      });
    }
  }

  // Enrich top-10 holdings with live real-time prices & daily %
  if (baseData.holdings.length > 0) {
    try {
      const liveQuotes = await fetchQuotes(
        baseData.holdings.map((h) => h.symbol),
      );
      const byNorm = new Map<string, LiveQuote>();
      for (const q of liveQuotes) {
        byNorm.set(normalizeQuerySymbol(q.symbol), q);
      }
      const enriched = baseData.holdings.map((h) => {
        const q = byNorm.get(normalizeQuerySymbol(h.symbol));
        if (!q) return h;
        return {
          ...h,
          symbol: q.symbol, // resolves US tickers like usNVDA -> usNVDA.OQ
          price: q.price,
          changePct: q.changePct,
          currencySymbol: q.currencySymbol,
        };
      });
      return { ...baseData, holdings: enriched };
    } catch {
      return baseData;
    }
  }

  return baseData;
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

export function marketProxyPlugin(): Plugin {
  return {
    name: 'stock-dojo-market-proxy',
    configureServer(server) {
      server.middlewares.use(
        async (req: IncomingMessage, res: ServerResponse, next) => {
          if (!req.url || !req.url.startsWith('/api/market/')) {
            next();
            return;
          }

          try {
            const url = new URL(req.url, 'http://localhost');
            const pathname = url.pathname;

            if (pathname === '/api/market/search') {
              const q = (url.searchParams.get('q') ?? '').trim();
              if (!q) {
                sendJson(res, 200, { items: [] });
                return;
              }
              const raw = await fetchGbkText(
                `https://smartbox.gtimg.cn/s3/?v=2&q=${encodeURIComponent(q)}&t=all`,
              );
              sendJson(res, 200, { items: parseTencentSearch(raw) });
              return;
            }

            if (pathname === '/api/market/quotes') {
              const rawSymbols = (url.searchParams.get('symbols') ?? '')
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
                .slice(0, 30);
              const quotes = await fetchQuotes(rawSymbols);
              sendJson(res, 200, { quotes, fetchedAt: Date.now() });
              return;
            }

            if (pathname === '/api/market/kline') {
              const symbol = (url.searchParams.get('symbol') ?? '').trim();
              const period = (url.searchParams.get('period') ?? 'day').trim();
              const count = Number(url.searchParams.get('count') ?? 160);
              if (!symbol) {
                sendJson(res, 400, { error: 'Missing symbol parameter' });
                return;
              }
              const candles = await fetchKline(symbol, period, count);
              sendJson(res, 200, { symbol, period, candles, fetchedAt: Date.now() });
              return;
            }

            if (pathname === '/api/market/etf-holdings') {
              const symbol = (url.searchParams.get('symbol') ?? '').trim();
              if (!symbol) {
                sendJson(res, 400, { error: 'Missing symbol parameter' });
                return;
              }
              const data = await fetchEtfHoldings(symbol);
              sendJson(res, 200, data);
              return;
            }

            sendJson(res, 404, { error: 'Unknown market API route' });
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            sendJson(res, 502, { error: `行情源请求失败: ${msg}` });
          }
        },
      );
    },
  };
}

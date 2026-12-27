import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const mpRoot = path.resolve(process.cwd(), 'wechat-miniprogram');

describe('WeChat Mini Program Structure & Core Engines', () => {
  it('has valid JSON configs and complete files for every page and component', () => {
    const projectCfg = JSON.parse(
      fs.readFileSync(path.join(mpRoot, 'project.config.json'), 'utf8'),
    );
    expect(projectCfg.miniprogramRoot).toBe('miniprogram/');
    expect(projectCfg.cloudfunctionRoot).toBe('cloudfunctions/');

    const appJson = JSON.parse(
      fs.readFileSync(path.join(mpRoot, 'miniprogram', 'app.json'), 'utf8'),
    );
    expect(appJson.pages.length).toBe(4);

    for (const pagePath of appJson.pages) {
      for (const tab of appJson.tabBar.list) {
      expect(fs.existsSync(path.join(mpRoot, 'miniprogram', tab.iconPath))).toBe(true);
      expect(fs.existsSync(path.join(mpRoot, 'miniprogram', tab.selectedIconPath))).toBe(true);
    }

    for (const ext of ['.js', '.json', '.wxml', '.wxss']) {
        const full = path.join(mpRoot, 'miniprogram', `${pagePath}${ext}`);
        expect(fs.existsSync(full), `Missing ${full}`).toBe(true);
        if (ext === '.json') {
          expect(() => JSON.parse(fs.readFileSync(full, 'utf8'))).not.toThrow();
        }
      }
    }

    for (const tab of appJson.tabBar.list) {
      expect(fs.existsSync(path.join(mpRoot, 'miniprogram', tab.iconPath))).toBe(true);
      expect(fs.existsSync(path.join(mpRoot, 'miniprogram', tab.selectedIconPath))).toBe(true);
    }

    for (const ext of ['.js', '.json', '.wxml', '.wxss']) {
      const full = path.join(mpRoot, 'miniprogram', 'components', 'kline-chart', `index${ext}`);
      expect(fs.existsSync(full), `Missing ${full}`).toBe(true);
    }
  });

  it('mini program tradingEngine enforces A-share T+1, fees, and generates review report', () => {
    const engine = require(path.join(mpRoot, 'miniprogram', 'utils', 'tradingEngine.js'));
    const { SCENARIOS } = require(path.join(mpRoot, 'miniprogram', 'utils', 'scenarios.js'));
    expect(SCENARIOS.length).toBe(5);

    const sc = SCENARIOS[0];
    const rules = engine.getMarketRules('CN_A');
    const comp = engine.precomputeComparisonSeries(sc.candles, sc.warmUpBars, 100000, rules, 5);
    const s0 = engine.createInitialPortfolio(100000, sc.candles[sc.warmUpBars], sc.warmUpBars, comp);

    const buy = engine.executeOrder(s0, { side: 'BUY', shares: 1000, stopLossPrice: 10 }, sc.candles[sc.warmUpBars], sc.candles[sc.warmUpBars - 1], sc.warmUpBars, rules);
    expect(buy.ok).toBe(true);

    const blockedSameDay = engine.executeOrder(buy.state, { side: 'SELL', shares: 1000 }, sc.candles[sc.warmUpBars], sc.candles[sc.warmUpBars - 1], sc.warmUpBars, rules);
    expect(blockedSameDay.ok).toBe(false);

    const nextIdx = sc.warmUpBars + 1;
    const s1 = engine.advanceDay(buy.state, sc.candles[nextIdx], sc.candles[sc.warmUpBars], nextIdx, rules, comp);
    expect(s1.lockedShares).toBe(0);

    const report = engine.generateReviewReport(s1, 60);
    expect(['S', 'A', 'B', 'C', 'D']).toContain(report.grade);
  });

  it('mini program paperAccount handles ETF stamp-duty waiver, T+1, and limit order fills', () => {
    const paper = require(path.join(mpRoot, 'miniprogram', 'utils', 'paperAccount.js'));
    const acc = paper.createInitialPaperAccount(100000);
    const etfQuote = {
      symbol: 'sh510300',
      code: '510300',
      name: '沪深300ETF',
      market: 'CN_A',
      isEtf: true,
      currencySymbol: '¥',
      price: 4.0,
      prevClose: 4.0,
      limitUp: 4.4,
      limitDown: 3.6,
      tradingDate: '2026-12-25',
      bids: [{ price: 4.0, volumeLots: 1000 }],
      asks: [{ price: 4.0, volumeLots: 1000 }],
    };

    const buy = paper.placePaperOrder(acc, etfQuote, { side: 'BUY', shares: 5000, orderType: 'MARKET' });
    expect(buy.ok).toBe(true);
    expect(paper.getPaperSellableShares(buy.state.positions['sh510300'], '2026-12-25')).toBe(0);

    const nextDay = { ...etfQuote, tradingDate: '2026-12-26' };
    const sell = paper.placePaperOrder(buy.state, nextDay, { side: 'SELL', shares: 5000, orderType: 'MARKET' });
    expect(sell.ok).toBe(true);
    expect(sell.state.trades[1].totalFeeCny).toBe(5);
  });

  it('mini program sectors matcher and CloudBase marketProxy parsers work cleanly', () => {
    const { matchSectors, SECTORS } = require(path.join(mpRoot, 'miniprogram', 'utils', 'sectors.js'));
    expect(SECTORS.length).toBeGreaterThanOrEqual(10);
    expect(matchSectors('人工智能')[0].id).toBe('ai-compute');
    expect(matchSectors('芯片')[0].id).toBe('semiconductor');

    const cf = require(path.join(mpRoot, 'cloudfunctions', 'marketProxy', 'index.js'));
    const parsedSearch = cf._parsers.parseTencentSearch('v_hint="sh~510300~\\u6caa\\u6df1300ETF~hs300~ETF"');
    expect(parsedSearch[0].symbol).toBe('sh510300');
    expect(parsedSearch[0].name).toBe('沪深300ETF');

    const sampleHoldingsHtml =
      `var apidata={ content:"<div class='boxitem w790'>截止至：<font>2026-09-30</font><table><tr><th>序号</th><th>股票代码</th><th>股票名称</th><th>最新价</th><th>涨跌幅</th><th>资讯</th><th>占净值比例</th></tr><tr><td>1</td><td>300308</td><td>中际旭创</td><td></td><td></td><td></td><td>3.56%</td></tr></table>",arryear:[]}`;
    const parsedHoldings = cf._parsers.parseEastmoneyHoldings(sampleHoldingsHtml, 'sh510300', '510300');
    expect(parsedHoldings.reportDate).toBe('2026-09-30');
    expect(parsedHoldings.holdings[0].symbol).toBe('sz300308');
    expect(parsedHoldings.holdings[0].weightPct).toBe(3.56);

    const api = require(path.join(mpRoot, 'miniprogram', 'utils', 'marketApi.js'));
    const qt = new Array(50).fill('');
    qt[1] = '贵州茅台'; qt[2] = '600519'; qt[3] = '1531.49'; qt[4] = '1526.75'; qt[5] = '1518.75';
    qt[6] = '20681'; qt[9] = '1531.30'; qt[10] = '1'; qt[19] = '1531.49'; qt[20] = '44';
    qt[30] = '20261225161444'; qt[31] = '4.74'; qt[32] = '0.31'; qt[33] = '1537.70'; qt[34] = '1518.00';
    qt[47] = '1679.43'; qt[48] = '1374.08';
    const parsedQt = api._parsers.parseQtArrayToQuote('sh600519', qt);
    expect(parsedQt.name).toBe('贵州茅台');
    expect(parsedQt.price).toBe(1531.49);
    expect(parsedQt.volumeShares).toBe(2068100);
    expect(parsedQt.bids[0].price).toBe(1531.3);
    expect(parsedQt.limitUp).toBe(1679.43);

    const batchTxt = `v_sh600519="${qt.join('~')}";`;
    const batchParsed = api._parsers.parseUtf8QuotesText(batchTxt, ['sh600519']);
    expect(batchParsed.length).toBe(1);
    expect(batchParsed[0].name).toBe('贵州茅台');
  });
});

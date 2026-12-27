'use strict';

const SECTORS = [
  {
    id: 'ai-compute',
    name: '人工智能与算力',
    shortName: '人工智能',
    keywords: ['ai', '人工智能', '算力', '大模型', 'gpu', '光模块', '服务器'],
    summary: '涵盖 AI 芯片、高速光模块、服务器与大模型应用；高弹性高波动。',
    riskTip: '科技成长赛道波动剧烈，切忌高位情绪一致时满仓追涨。',
    companies: [
      { symbol: 'sh688256', code: '688256', name: '寒武纪', market: 'CN_A', role: '国产 AI 芯片' },
      { symbol: 'sz300308', code: '300308', name: '中际旭创', market: 'CN_A', role: '高速光模块龙头' },
      { symbol: 'sh601138', code: '601138', name: '工业富联', market: 'CN_A', role: 'AI 服务器代工' },
      { symbol: 'sz002230', code: '002230', name: '科大讯飞', market: 'CN_A', role: '国产大模型应用' },
      { symbol: 'sz159819', code: '159819', name: '人工智能ETF', market: 'CN_A', role: '全产业链 ETF' },
      { symbol: 'usNVDA.OQ', code: 'NVDA', name: '英伟达', market: 'US', role: '全球算力霸主' },
    ],
  },
  {
    id: 'semiconductor',
    name: '半导体与芯片',
    shortName: '芯片半导体',
    keywords: ['芯片', '半导体', '晶圆', '光刻机', '国产替代', '存储'],
    summary: '现代科技工业的“粮食”，看国产替代进度与全球库存景气周期。',
    riskTip: '强周期 + 强成长，新手可用半导体 ETF 降低单票回撤。',
    companies: [
      { symbol: 'sh688981', code: '688981', name: '中芯国际', market: 'CN_A', role: '晶圆代工龙头' },
      { symbol: 'sz002371', code: '002371', name: '北方华创', market: 'CN_A', role: '半导体设备龙头' },
      { symbol: 'sh688041', code: '688041', name: '海光信息', market: 'CN_A', role: '国产 CPU/DCU' },
      { symbol: 'sh603501', code: '603501', name: '韦尔股份', market: 'CN_A', role: '图像传感器芯片' },
      { symbol: 'sh512480', code: '512480', name: '半导体ETF', market: 'CN_A', role: '行业打包 ETF' },
      { symbol: 'usTSM.N', code: 'TSM', name: '台积电', market: 'US', role: '全球先进制程' },
    ],
  },
  {
    id: 'ev-battery',
    name: '新能源汽车与电池',
    shortName: '新能源车',
    keywords: ['新能源', '电动车', '汽车', '锂电', '电池', '智驾', '特斯拉'],
    summary: '中国产业链具备全球竞争力，竞争格局逐步向头部集中。',
    riskTip: '关注价格战对毛利率的影响，聚焦头部份额与现金流。',
    companies: [
      { symbol: 'sz300750', code: '300750', name: '宁德时代', market: 'CN_A', role: '全球动力电池龙头' },
      { symbol: 'sz002594', code: '002594', name: '比亚迪', market: 'CN_A', role: '新能源整车龙头' },
      { symbol: 'sh601127', code: '601127', name: '赛力斯', market: 'CN_A', role: '华为智选车代表' },
      { symbol: 'sh515030', code: '515030', name: '新能源车ETF', market: 'CN_A', role: '新能源车 ETF' },
      { symbol: 'usTSLA.OQ', code: 'TSLA', name: '特斯拉', market: 'US', role: '全球电车标杆' },
    ],
  },
  {
    id: 'robotics',
    name: '机器人与高端制造',
    shortName: '机器人',
    keywords: ['机器人', '人形机器人', '自动化', '工控', '减速器'],
    summary: '受益于老龄化替代与具身智能浪潮，核心看执行器与减速器。',
    riskTip: '商业化仍处早期，主题炒作节奏快，谨防追高。',
    companies: [
      { symbol: 'sz300124', code: '300124', name: '汇川技术', market: 'CN_A', role: '工业自动化龙头' },
      { symbol: 'sh601689', code: '601689', name: '拓普集团', market: 'CN_A', role: '执行器核心供应' },
      { symbol: 'sz002050', code: '002050', name: '三花智控', market: 'CN_A', role: '热管理与执行器' },
      { symbol: 'sh688017', code: '688017', name: '绿的谐波', market: 'CN_A', role: '谐波减速器龙头' },
      { symbol: 'sh562500', code: '562500', name: '机器人ETF', market: 'CN_A', role: '机器人产业链 ETF' },
    ],
  },
  {
    id: 'consumer-baijiu',
    name: '白酒与大消费',
    shortName: '白酒消费',
    keywords: ['白酒', '消费', '食品', '饮料', '家电', '茅台'],
    summary: '品牌护城河深、ROE 长期出色，与宏观消费信心高度相关。',
    riskTip: '好公司不等于好价格，注意估值分位。',
    companies: [
      { symbol: 'sh600519', code: '600519', name: '贵州茅台', market: 'CN_A', role: '高端白酒龙头' },
      { symbol: 'sz000858', code: '000858', name: '五粮液', market: 'CN_A', role: '浓香白酒龙头' },
      { symbol: 'sz000333', code: '000333', name: '美的集团', market: 'CN_A', role: '全球家电巨头' },
      { symbol: 'sz159928', code: '159928', name: '消费ETF', market: 'CN_A', role: '主要消费 ETF' },
      { symbol: 'hk09633', code: '09633', name: '农夫山泉', market: 'HK', role: '饮用水龙头' },
    ],
  },
  {
    id: 'healthcare',
    name: '医药与医疗健康',
    shortName: '医药医疗',
    keywords: ['医药', '医疗', '创新药', '器械', '中药', 'cxo'],
    summary: '老龄化驱动长期刚需，涵盖器械、创新药与品牌中药。',
    riskTip: '受集采政策与临床试验影响大，适合分散配置。',
    companies: [
      { symbol: 'sz300760', code: '300760', name: '迈瑞医疗', market: 'CN_A', role: '医疗器械龙头' },
      { symbol: 'sh600276', code: '600276', name: '恒瑞医药', market: 'CN_A', role: '国内创新药龙头' },
      { symbol: 'sh603259', code: '603259', name: '药明康德', market: 'CN_A', role: '医药研发外包' },
      { symbol: 'sh512170', code: '512170', name: '医疗ETF', market: 'CN_A', role: '医疗行业 ETF' },
    ],
  },
  {
    id: 'finance-dividend',
    name: '银行保险与红利',
    shortName: '金融红利',
    keywords: ['银行', '保险', '券商', '金融', '红利', '高股息'],
    summary: '高股息资产波动低适合压舱石；券商是高弹性牛市旗手。',
    riskTip: '银行看稳健分红，券商切忌缩量时追高。',
    companies: [
      { symbol: 'sh600036', code: '600036', name: '招商银行', market: 'CN_A', role: '零售银行标杆' },
      { symbol: 'sh601398', code: '601398', name: '工商银行', market: 'CN_A', role: '高股息大行' },
      { symbol: 'sh601318', code: '601318', name: '中国平安', market: 'CN_A', role: '综合金融龙头' },
      { symbol: 'sh600030', code: '600030', name: '中信证券', market: 'CN_A', role: '券商龙头' },
      { symbol: 'sh510880', code: '510880', name: '红利ETF', market: 'CN_A', role: '高股息 ETF' },
    ],
  },
  {
    id: 'internet-tech',
    name: '互联网与科技平台',
    shortName: '互联网',
    keywords: ['互联网', '电商', '游戏', '港股科技', '恒生科技', '腾讯'],
    summary: '数字平台巨头网络效应强，受全球流动性与消费周期驱动。',
    riskTip: '港股/美股无涨跌停，注意控制单票仓位。',
    companies: [
      { symbol: 'hk00700', code: '00700', name: '腾讯控股', market: 'HK', role: '社交游戏霸主' },
      { symbol: 'hk09988', code: '09988', name: '阿里巴巴-W', market: 'HK', role: '电商与阿里云' },
      { symbol: 'hk03690', code: '03690', name: '美团-W', market: 'HK', role: '本地生活龙头' },
      { symbol: 'hk01810', code: '01810', name: '小米集团-W', market: 'HK', role: '人车家全生态' },
      { symbol: 'sh513180', code: '513180', name: '恒生科技ETF', market: 'CN_A', role: 'A股直投港股科技' },
    ],
  },
  {
    id: 'gold-resources',
    name: '黄金与周期资源',
    shortName: '黄金资源',
    keywords: ['黄金', '有色', '铜', '煤炭', '石油', '资源', '避险'],
    summary: '黄金兼具避险与抗通胀；铜油煤由全球供给约束驱动。',
    riskTip: '强周期行业切忌仅凭低市盈率抄底。',
    companies: [
      { symbol: 'sh601899', code: '601899', name: '紫金矿业', market: 'CN_A', role: '铜金矿业龙头' },
      { symbol: 'sh601088', code: '601088', name: '中国神华', market: 'CN_A', role: '煤炭高股息龙头' },
      { symbol: 'sh600938', code: '600938', name: '中国海油', market: 'CN_A', role: '海上油气龙头' },
      { symbol: 'sh518880', code: '518880', name: '黄金ETF', market: 'CN_A', role: '跟踪现货金价' },
    ],
  },
  {
    id: 'broad-etf',
    name: '宽基指数 ETF（定投首选）',
    shortName: '宽基ETF',
    keywords: ['宽基', '指数', 'etf', '定投', '沪深300', '纳指', '标普', '新手'],
    summary: '买一只宽基 ETF 等于同时买入一揽子龙头，天然分散个股暴雷风险。',
    riskTip: '大盘仍会波动 20%~40%，坚持分批定投最有效。',
    companies: [
      { symbol: 'sh510300', code: '510300', name: '沪深300ETF', market: 'CN_A', role: 'A股核心蓝筹' },
      { symbol: 'sh510500', code: '510500', name: '中证500ETF', market: 'CN_A', role: 'A股中盘成长' },
      { symbol: 'sz159915', code: '159915', name: '创业板ETF', market: 'CN_A', role: '新能源医药成长' },
      { symbol: 'sh588000', code: '588000', name: '科创50ETF', market: 'CN_A', role: '硬科技核心' },
      { symbol: 'sh513100', code: '513100', name: '纳指ETF', market: 'CN_A', role: 'A股买纳指100' },
      { symbol: 'sh513500', code: '513500', name: '标普500ETF', market: 'CN_A', role: 'A股买标普500' },
    ],
  },
];

function matchSectors(query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const scored = [];
  for (const sector of SECTORS) {
    let score = 0;
    if (sector.shortName.toLowerCase() === q || sector.name.toLowerCase() === q) score += 100;
    else if (sector.name.toLowerCase().includes(q) || sector.shortName.toLowerCase().includes(q)) score += 60;
    for (const kw of sector.keywords) {
      const k = kw.toLowerCase();
      if (k === q) score += 80;
      else if (k.includes(q) || (q.length >= 2 && q.includes(k))) score += 45;
    }
    if (score > 0) scored.push({ sector, score });
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((x) => x.sector);
}

module.exports = { SECTORS, matchSectors };

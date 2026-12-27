import type { LiveMarketType } from '../engine/liveTypes';

export interface SectorCompany {
  symbol: string;
  code: string;
  name: string;
  market: LiveMarketType;
  role: string; // e.g. "AI 算力芯片龙头" / "行业指数 ETF"
}

export interface SectorInfo {
  id: string;
  name: string;
  shortName: string;
  keywords: string[];
  summary: string;
  riskTip: string;
  companies: SectorCompany[];
}

export const SECTORS: SectorInfo[] = [
  {
    id: 'ai-compute',
    name: '人工智能与算力',
    shortName: '人工智能',
    keywords: ['ai', '人工智能', '算力', '大模型', 'gpu', '光模块', '服务器', 'chatgpt', 'deepseek', '智算'],
    summary: '涵盖底层 AI 芯片、高速光模块、服务器与大模型应用；高成长、高弹性，但受资本开支周期与估值波动影响极大。',
    riskTip: '科技成长赛道波动剧烈，切忌高位情绪一致时满仓追涨，优先结合趋势与止损。',
    companies: [
      { symbol: 'sh688256', code: '688256', name: '寒武纪', market: 'CN_A', role: '国产 AI 芯片代表' },
      { symbol: 'sz300308', code: '300308', name: '中际旭创', market: 'CN_A', role: '全球高速光模块龙头' },
      { symbol: 'sh601138', code: '601138', name: '工业富联', market: 'CN_A', role: 'AI 服务器代工龙头' },
      { symbol: 'sz002230', code: '002230', name: '科大讯飞', market: 'CN_A', role: '国产大模型与应用' },
      { symbol: 'sz159819', code: '159819', name: '人工智能ETF', market: 'CN_A', role: '一键分散全产业链' },
      { symbol: 'usNVDA.OQ', code: 'NVDA', name: '英伟达', market: 'US', role: '全球 AI 算力霸主' },
      { symbol: 'usMSFT.OQ', code: 'MSFT', name: '微软', market: 'US', role: '云与 AI 生态巨头' },
    ],
  },
  {
    id: 'semiconductor',
    name: '半导体与芯片',
    shortName: '芯片半导体',
    keywords: ['芯片', '半导体', '集成电路', '晶圆', '光刻机', '国产替代', '存储', '封测', 'ic', 'chip'],
    summary: '现代科技工业的“粮食”，核心看国产替代进度、设备材料突破以及全球半导体库存景气周期。',
    riskTip: '强周期 + 强成长属性，景气下行期回撤可达 40% 以上，新手可用半导体 ETF 降低单票风险。',
    companies: [
      { symbol: 'sh688981', code: '688981', name: '中芯国际', market: 'CN_A', role: '中国晶圆代工龙头' },
      { symbol: 'sz002371', code: '002371', name: '北方华创', market: 'CN_A', role: '国产半导体设备龙头' },
      { symbol: 'sh688041', code: '688041', name: '海光信息', market: 'CN_A', role: '国产 CPU/DCU 芯片' },
      { symbol: 'sh603501', code: '603501', name: '韦尔股份', market: 'CN_A', role: '图像传感器芯片龙头' },
      { symbol: 'sh512480', code: '512480', name: '半导体ETF', market: 'CN_A', role: '半导体核心标的打包' },
      { symbol: 'usTSM.N', code: 'TSM', name: '台积电', market: 'US', role: '全球先进制程代工霸主' },
      { symbol: 'usAMD.OQ', code: 'AMD', name: 'AMD', market: 'US', role: '全球 CPU/GPU 核心厂商' },
    ],
  },
  {
    id: 'ev-battery',
    name: '新能源汽车与电池',
    shortName: '新能源车',
    keywords: ['新能源', '电动车', '汽车', '锂电', '电池', '智驾', '自动驾驶', '比亚迪', '特斯拉', 'ev', 'car'],
    summary: '从整车制造到动力电池与智能驾驶，中国产业链具备全球竞争力，竞争格局逐步向头部集中。',
    riskTip: '价格战与产能过剩会压制行业毛利率，重点关注市场份额与现金流最强的头部企业。',
    companies: [
      { symbol: 'sz300750', code: '300750', name: '宁德时代', market: 'CN_A', role: '全球动力电池龙头' },
      { symbol: 'sz002594', code: '002594', name: '比亚迪', market: 'CN_A', role: '全球新能源整车龙头' },
      { symbol: 'sh601127', code: '601127', name: '赛力斯', market: 'CN_A', role: '华为智选智能车代表' },
      { symbol: 'sz000625', code: '000625', name: '长安汽车', market: 'CN_A', role: '自主转型整车主力' },
      { symbol: 'sh515030', code: '515030', name: '新能源车ETF', market: 'CN_A', role: '新能源车全链条ETF' },
      { symbol: 'hk02015', code: '02015', name: '理想汽车-W', market: 'HK', role: '新势力家用 SUV 代表' },
      { symbol: 'usTSLA.OQ', code: 'TSLA', name: '特斯拉', market: 'US', role: '全球电车与智驾标杆' },
    ],
  },
  {
    id: 'robotics',
    name: '机器人与高端制造',
    shortName: '机器人',
    keywords: ['机器人', '人形机器人', '自动化', '工控', '高端制造', '减速器', '电机', '智能制造', 'robot'],
    summary: '受益于老龄化替代与具身智能浪潮，核心环节包括工业控制、执行器、精密减速器与热管理零部件。',
    riskTip: '人形机器人商业化仍处早期，主题炒作节奏快，注意辨别“真业绩”与“纯概念”。',
    companies: [
      { symbol: 'sz300124', code: '300124', name: '汇川技术', market: 'CN_A', role: '工业自动化与伺服龙头' },
      { symbol: 'sh601689', code: '601689', name: '拓普集团', market: 'CN_A', role: '机器人执行器核心供应' },
      { symbol: 'sz002050', code: '002050', name: '三花智控', market: 'CN_A', role: '机电执行器与热管理龙头' },
      { symbol: 'sh688017', code: '688017', name: '绿的谐波', market: 'CN_A', role: '国产谐波减速器龙头' },
      { symbol: 'sh562500', code: '562500', name: '机器人ETF', market: 'CN_A', role: '机器人产业链一揽子' },
    ],
  },
  {
    id: 'solar-power',
    name: '光伏储能与绿电',
    shortName: '光伏电力',
    keywords: ['光伏', '储能', '电力', '核电', '水电', '风电', '绿电', '太阳能', '电网', 'energy'],
    summary: '电力公用事业（水电/核电）现金流稳健偏防御；光伏与储能属于制造周期赛道，需紧盯产能出清与装机增速。',
    riskTip: '水电/核电适合稳健防守，光伏制造则是典型周期反转博弈，两者风格截然不同。',
    companies: [
      { symbol: 'sz300274', code: '300274', name: '阳光电源', market: 'CN_A', role: '全球逆变器与储能龙头' },
      { symbol: 'sh601012', code: '601012', name: '隆基绿能', market: 'CN_A', role: '光伏组件传统巨头' },
      { symbol: 'sh600900', code: '600900', name: '长江电力', market: 'CN_A', role: '高股息水电防御标杆' },
      { symbol: 'sh601985', code: '601985', name: '中国核电', market: 'CN_A', role: '国内核电运营龙头' },
      { symbol: 'sh515790', code: '515790', name: '光伏ETF', market: 'CN_A', role: '光伏全行业指数' },
    ],
  },
  {
    id: 'consumer-baijiu',
    name: '白酒与大消费',
    shortName: '白酒消费',
    keywords: ['白酒', '消费', '食品', '饮料', '家电', '吃喝', '零售', '茅台', '酿酒', 'consumer'],
    summary: '品牌护城河深、ROE 和自由现金流长期出色，但高度关联宏观经济预期与居民消费信心。',
    riskTip: '好公司不等于好价格，消费白马在估值泡沫期同样会出现漫长杀估值周期。',
    companies: [
      { symbol: 'sh600519', code: '600519', name: '贵州茅台', market: 'CN_A', role: '高端白酒绝对龙头' },
      { symbol: 'sz000858', code: '000858', name: '五粮液', market: 'CN_A', role: '浓香白酒核心龙头' },
      { symbol: 'sh600887', code: '600887', name: '伊利股份', market: 'CN_A', role: '国内乳业龙头' },
      { symbol: 'sz000333', code: '000333', name: '美的集团', market: 'CN_A', role: '全球白色家电巨头' },
      { symbol: 'sz159928', code: '159928', name: '消费ETF', market: 'CN_A', role: '主要消费龙头打包' },
      { symbol: 'hk09633', code: '09633', name: '农夫山泉', market: 'HK', role: '包装饮用水与茶饮龙头' },
    ],
  },
  {
    id: 'healthcare',
    name: '医药与医疗健康',
    shortName: '医药医疗',
    keywords: ['医药', '医疗', '创新药', '器械', '中药', '生物', '健康', 'cxo', '药', 'health', 'pharma'],
    summary: '老龄化驱动的长期刚需赛道，细分医疗器械、创新药出海、品牌中药与研发外包（CXO）。',
    riskTip: '受医保集采政策与临床试验成败影响大，单只创新药股波动极高，适合分散配置。',
    companies: [
      { symbol: 'sz300760', code: '300760', name: '迈瑞医疗', market: 'CN_A', role: '国产医疗器械绝对龙头' },
      { symbol: 'sh600276', code: '600276', name: '恒瑞医药', market: 'CN_A', role: '国内创新药龙头' },
      { symbol: 'sh603259', code: '603259', name: '药明康德', market: 'CN_A', role: '全球医药研发外包 CXO' },
      { symbol: 'sh600436', code: '600436', name: '片仔癀', market: 'CN_A', role: '稀缺品牌中药代表' },
      { symbol: 'sh512170', code: '512170', name: '医疗ETF', market: 'CN_A', role: '医疗服务与器械ETF' },
      { symbol: 'usLLY.N', code: 'LLY', name: '礼来', market: 'US', role: '全球 GLP-1 创新药霸主' },
    ],
  },
  {
    id: 'finance-dividend',
    name: '银行保险与红利',
    shortName: '金融红利',
    keywords: ['银行', '保险', '券商', '金融', '红利', '高股息', '分红', '证券', '防守', 'bank', 'dividend'],
    summary: '银行/高股息资产低估值、分红率高，适合作为组合压舱石；券商则是典型的“牛市旗手”高弹性板块。',
    riskTip: '银行赚的是稳健股息与低波动，不要期待它天天涨停；券商则切忌在成交量缩小时追高。',
    companies: [
      { symbol: 'sh600036', code: '600036', name: '招商银行', market: 'CN_A', role: '零售银行标杆' },
      { symbol: 'sh601398', code: '601398', name: '工商银行', market: 'CN_A', role: '国有大行高股息代表' },
      { symbol: 'sz000001', code: '000001', name: '平安银行', market: 'CN_A', role: '股份制零售银行' },
      { symbol: 'sh601318', code: '601318', name: '中国平安', market: 'CN_A', role: '综合金融与保险龙头' },
      { symbol: 'sh600030', code: '600030', name: '中信证券', market: 'CN_A', role: '国内券商行业龙头' },
      { symbol: 'sh510880', code: '510880', name: '红利ETF', market: 'CN_A', role: '高分红稳健资产打包' },
    ],
  },
  {
    id: 'internet-tech',
    name: '互联网与平台科技',
    shortName: '互联网',
    keywords: ['互联网', '电商', '游戏', '社交', '外卖', '港股科技', '恒生科技', '科技', '平台', '云计算', 'internet', 'tech'],
    summary: '聚集中国与全球最具网络效应的数字平台巨头，变现能力强，同时受流动性与消费周期驱动。',
    riskTip: '港股与中概互联网无涨跌停且受全球利率影响大，仓位控制尤为关键。',
    companies: [
      { symbol: 'hk00700', code: '00700', name: '腾讯控股', market: 'HK', role: '社交、游戏与微信生态霸主' },
      { symbol: 'hk09988', code: '09988', name: '阿里巴巴-W', market: 'HK', role: '电商与阿里云巨头' },
      { symbol: 'hk03690', code: '03690', name: '美团-W', market: 'HK', role: '本地生活服务龙头' },
      { symbol: 'hk01810', code: '01810', name: '小米集团-W', market: 'HK', role: '人车家全生态科技巨头' },
      { symbol: 'sh513180', code: '513180', name: '恒生科技指数ETF', market: 'CN_A', role: 'A股账户直投港股科技' },
      { symbol: 'usAMZN.OQ', code: 'AMZN', name: '亚马逊', market: 'US', role: '全球电商与 AWS 云龙头' },
    ],
  },
  {
    id: 'consumer-electronics',
    name: '消费电子与果链',
    shortName: '消费电子',
    keywords: ['消费电子', '手机', '苹果', '果链', '华为', '面板', '电子', '硬件', '耳机', 'apple'],
    summary: '围绕智能手机、AI PC、可穿戴设备与终端创新周期，业绩与头部品牌出货量强绑定。',
    riskTip: '高度依赖核心大客户订单周期，需警惕新品销量不及预期带来的业绩波动。',
    companies: [
      { symbol: 'sz002475', code: '002475', name: '立讯精密', market: 'CN_A', role: '精密制造与果链核心龙头' },
      { symbol: 'sz000725', code: '000725', name: '京东方A', market: 'CN_A', role: '全球显示面板龙头' },
      { symbol: 'sz300433', code: '300433', name: '蓝思科技', market: 'CN_A', role: '消费电子外观防护玻璃龙头' },
      { symbol: 'sz159732', code: '159732', name: '消费电子ETF', market: 'CN_A', role: '消费电子供应链ETF' },
      { symbol: 'usAAPL.OQ', code: 'AAPL', name: '苹果', market: 'US', role: '全球消费电子生态霸主' },
    ],
  },
  {
    id: 'defense-aerospace',
    name: '军工与航空航天',
    shortName: '军工航天',
    keywords: ['军工', '国防', '航空', '航天', '卫星', '无人机', '低空', '低空经济', '飞机', '导弹', 'defense'],
    summary: '涵盖战斗机主机厂、航空发动机、军工电子连接器及商业航天/卫星互联网等方向。',
    riskTip: '军工订单交付具有季节性与事件驱动特征，脉冲行情常见，避免情绪高点追买。',
    companies: [
      { symbol: 'sh600760', code: '600760', name: '中航沈飞', market: 'CN_A', role: '战斗机整机核心主机厂' },
      { symbol: 'sh600893', code: '600893', name: '航发动力', market: 'CN_A', role: '国产航空发动机龙头' },
      { symbol: 'sz002179', code: '002179', name: '中航光电', market: 'CN_A', role: '高端军工连接器白马' },
      { symbol: 'sh600118', code: '600118', name: '中国卫星', market: 'CN_A', role: '卫星研制与应用代表' },
      { symbol: 'sh512660', code: '512660', name: '军工ETF', market: 'CN_A', role: '国防军工全行业ETF' },
    ],
  },
  {
    id: 'gold-resources',
    name: '黄金与周期资源',
    shortName: '黄金资源',
    keywords: ['黄金', '有色', '铜', '矿业', '煤炭', '石油', '能源', '资源', '大宗', '周期', '避险', 'gold', 'oil'],
    summary: '黄金兼具避险与抗通胀属性；铜、石油、煤炭则由全球供给约束、通胀与高股息驱动。',
    riskTip: '资源股是强周期品种，“低市盈率往往是景气高点，高市盈率反而可能是周期底部”，切忌只看 PE 买卖。',
    companies: [
      { symbol: 'sh601899', code: '601899', name: '紫金矿业', market: 'CN_A', role: '全球铜金矿业龙头' },
      { symbol: 'sh600547', code: '600547', name: '山东黄金', market: 'CN_A', role: '国内黄金采选代表' },
      { symbol: 'sh601088', code: '601088', name: '中国神华', market: 'CN_A', role: '煤炭煤电一体化高股息龙头' },
      { symbol: 'sh600938', code: '600938', name: '中国海油', market: 'CN_A', role: '低成本海上油气龙头' },
      { symbol: 'sh518880', code: '518880', name: '黄金ETF', market: 'CN_A', role: '紧密跟踪国内现货金价' },
    ],
  },
  {
    id: 'telecom',
    name: '通信与运营商',
    shortName: '通信运营商',
    keywords: ['通信', '5g', '运营商', '移动', '电信', '联通', '央企', '中特估', 'telecom'],
    summary: '三大运营商资本开支见顶、分红持续提升且叠加算力云业务，呈现“高股息 + 数字基建”双属性。',
    riskTip: '走势偏稳健慢牛，适合中长期配置与分红思维，不适合追求短线暴利。',
    companies: [
      { symbol: 'sh600941', code: '600941', name: '中国移动', market: 'CN_A', role: '国内电信运营商绝对龙头' },
      { symbol: 'sh601728', code: '601728', name: '中国电信', market: 'CN_A', role: '天翼云与基础通信巨头' },
      { symbol: 'sz000063', code: '000063', name: '中兴通讯', market: 'CN_A', role: '通信设备与算力网络龙头' },
      { symbol: 'sh515880', code: '515880', name: '通信ETF', market: 'CN_A', role: '通信设备与光模块ETF' },
    ],
  },
  {
    id: 'broad-etf',
    name: '宽基指数 ETF（新手基石）',
    shortName: '宽基ETF',
    keywords: ['宽基', '指数', 'etf', '定投', '大盘', '沪深300', '中证500', '创业板', '科创', '纳指', '标普', '新手', 'index'],
    summary: '买一只宽基 ETF 等于同时买入几十到几百家头部公司，天然免疫个股暴雷，是普通投资者定投最稳妥的起点。',
    riskTip: '宽基 ETF 几乎不会退市，但仍会随大盘出现 20%~40% 波动，用分批定投拉平成本最有效。',
    companies: [
      { symbol: 'sh510300', code: '510300', name: '沪深300ETF', market: 'CN_A', role: 'A股核心300大盘蓝筹' },
      { symbol: 'sh510500', code: '510500', name: '中证500ETF', market: 'CN_A', role: 'A股中盘成长代表' },
      { symbol: 'sz159915', code: '159915', name: '创业板ETF', market: 'CN_A', role: '新能源与医药成长核心' },
      { symbol: 'sh588000', code: '588000', name: '科创50ETF', market: 'CN_A', role: '硬科技与半导体核心' },
      { symbol: 'sh513100', code: '513100', name: '纳指ETF', market: 'CN_A', role: 'A股场内投资纳斯达克100' },
      { symbol: 'sh513500', code: '513500', name: '标普500ETF', market: 'CN_A', role: 'A股场内投资美国核心500强' },
      { symbol: 'usQQQ.OQ', code: 'QQQ', name: '纳指100 ETF', market: 'US', role: '美股科技巨头宽基' },
    ],
  },
];

/**
 * Matches user query (Chinese, English, partial keywords, company roles) to relevant sectors.
 */
export function matchSectors(query: string): SectorInfo[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const scored: { sector: SectorInfo; score: number }[] = [];

  for (const sector of SECTORS) {
    let score = 0;
    const nameLower = sector.name.toLowerCase();
    const shortLower = sector.shortName.toLowerCase();

    if (shortLower === q || nameLower === q) score += 100;
    else if (nameLower.includes(q) || shortLower.includes(q)) score += 60;

    for (const kw of sector.keywords) {
      const kwLower = kw.toLowerCase();
      if (kwLower === q) score += 80;
      else if (kwLower.includes(q) || (q.length >= 2 && q.includes(kwLower))) {
        score += 45;
      }
    }

    if (sector.summary.toLowerCase().includes(q) && q.length >= 2) {
      score += 15;
    }

    for (const comp of sector.companies) {
      if (
        comp.role.toLowerCase().includes(q) ||
        comp.name.toLowerCase().includes(q)
      ) {
        score += 20;
      }
    }

    if (score > 0) {
      scored.push({ sector, score });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((x) => x.sector);
}

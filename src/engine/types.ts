export type MarketRuleType = 'CN_A' | 'US_ETF';

export interface MarketRules {
  type: MarketRuleType;
  label: string;
  currencySymbol: string;
  lotSize: number;
  tPlusOne: boolean;
  priceLimitPct: number | null; // e.g., 0.10 for A-share main board
  commissionRate: number;
  minCommission: number;
  stampDutySellRate: number;
  transferFeeRate: number;
}

export interface Candle {
  time: string; // YYYY-MM-DD
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type OrderSide = 'BUY' | 'SELL';

export interface OrderRequest {
  side: OrderSide;
  shares: number;
  stopLossPrice?: number | null;
  note?: string;
}

export interface FeeBreakdown {
  commission: number;
  stampDuty: number;
  transferFee: number;
  totalFee: number;
}

export interface TradeRecord {
  id: string;
  barIndex: number;
  time: string;
  side: OrderSide;
  price: number;
  shares: number;
  grossAmount: number;
  fees: FeeBreakdown;
  netCashFlow: number; // negative for buy, positive for sell
  realizedPnl: number | null; // non-null on SELL
  realizedPnlPct: number | null;
  holdBars: number | null;
  isStopLossAuto?: boolean;
  stopLossPrice?: number | null;
  note?: string;
}

export interface EquityPoint {
  barIndex: number;
  time: string;
  close: number;
  cash: number;
  marketValue: number;
  equity: number;
  benchmarkEquity: number;
  dcaEquity: number;
  maEquity: number;
  drawdownPct: number;
}

export interface StopLossEvent {
  barIndex: number;
  time: string;
  triggerPrice: number;
  fillPrice: number;
  shares: number;
  pnl: number;
  blockedByLimitDown?: boolean;
}

export interface PortfolioState {
  initialCash: number;
  cash: number;
  shares: number;
  avgCost: number;
  /** Shares bought on the current bar (locked under T+1 until next bar) */
  lockedShares: number;
  /** Bar index of the earliest open entry (for holding-period tracking) */
  positionOpenBarIndex: number | null;
  stopLossPrice: number | null;
  peakEquity: number;
  trades: TradeRecord[];
  equityCurve: EquityPoint[];
  lastStopLossEvent: StopLossEvent | null;
}

export interface LessonHint {
  /** Relative bar offset from warmUpBars (0 = start of playable session) */
  offsetBar: number;
  title: string;
  content: string;
  type: 'lesson' | 'warning' | 'tip';
}

export interface Scenario {
  id: string;
  codeAlias: string; // Blind alias like "STOCK-A01"
  realNameReveal: string; // Revealed after finishing
  title: string;
  subtitle: string;
  difficulty: '入门' | '进阶' | '实战';
  marketRule: MarketRuleType;
  tag: string;
  initialCash: number;
  warmUpBars: number; // Initial history shown before user starts trading
  learningObjectives: string[];
  hints: LessonHint[];
  revealSummary: string;
  candles: Candle[];
}

export interface HabitDiagnosis {
  level: 'good' | 'warn' | 'bad';
  title: string;
  detail: string;
}

export interface ReviewReport {
  totalReturnPct: number;
  benchmarkReturnPct: number;
  alphaPct: number;
  dcaReturnPct: number;
  maReturnPct: number;
  maxDrawdownPct: number;
  benchmarkMaxDrawdownPct: number;
  totalFees: number;
  feeDragPct: number;
  buyCount: number;
  sellCount: number;
  winRatePct: number;
  payoffRatio: number | null;
  avgWinPct: number;
  avgLossPct: number;
  avgHoldBarsWin: number;
  avgHoldBarsLoss: number;
  grade: 'S' | 'A' | 'B' | 'C' | 'D';
  gradeComment: string;
  habits: HabitDiagnosis[];
}

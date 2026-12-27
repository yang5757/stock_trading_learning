export interface OrderBookLevel {
  price: number;
  volumeLots: number;
}

export type LiveMarketType = 'CN_A' | 'HK' | 'US';

export interface LiveQuote {
  symbol: string; // e.g. sh600519, sz300750, hk00700, usAAPL.OQ
  code: string;
  name: string;
  market: LiveMarketType;
  isEtf: boolean;
  currencySymbol: string;
  price: number;
  prevClose: number;
  open: number;
  high: number;
  low: number;
  change: number;
  changePct: number;
  volumeShares: number;
  turnoverAmount: number;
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
  market: LiveMarketType;
  category: string;
}

export type KlinePeriod = 'm5' | 'm15' | 'm60' | 'day' | 'week' | 'month';

export interface LiveCandle {
  time: string | number;
  label: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface EtfHolding {
  rank: number;
  code: string;
  name: string;
  symbol: string;
  market: LiveMarketType;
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

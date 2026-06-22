export type OrderSide = "buy" | "sell";
export type OrderType = "limit" | "market" | "stop_limit" | "stop_market";
export type OrderStatus = "open" | "partially_filled" | "filled" | "cancelled" | "rejected" | "expired";
export type TimeInForce = "GTC" | "IOC" | "FOK" | "GTD" | "POST_ONLY";

export interface BookOrder {
  id: string;
  clientOrderId?: string;
  userId: string;
  symbol: string;
  side: OrderSide;
  type: OrderType;
  price: string;
  stopPrice?: string;
  quantity: string;
  remainingQty: string;
  executedQty: string;
  timeInForce: TimeInForce;
  postOnly: boolean;
  reduceOnly: boolean;
  icebergQty?: string;
  avgPrice?: string;
  sequenceId: number;
  timestamp: number;
  expiresAt?: Date;
}

export interface PriceLevel {
  price: string;
  priceNum: number;
  orders: BookOrder[];
  totalQty: number;
}

export interface OrderBookDepth {
  bids: [string, string][];
  asks: [string, string][];
}

export interface OrderBookSnapshot {
  symbol: string;
  sequenceId: number;
  timestamp: number;
  bids: [string, string][];
  asks: [string, string][];
  checksum: string;
}

export interface OrderBookDelta {
  symbol: string;
  sequenceId: number;
  timestamp: number;
  bids: [string, string][];
  asks: [string, string][];
}

export interface TradeResult {
  tradeId: string;
  executionId: string;
  symbol: string;
  makerOrderId: string;
  takerOrderId: string;
  makerUserId: string;
  takerUserId: string;
  price: string;
  quantity: string;
  makerFee: string;
  takerFee: string;
  feeCoin: string;
  makerSide: OrderSide;
  takerSide: OrderSide;
  sequenceId: number;
  executedAt: Date;
}

export interface MatchResult {
  status: "ok" | "rejected" | "cancelled" | "partial";
  orderId: string;
  trades: TradeResult[];
  remainingQty: string;
  reason?: string;
  filledQty: string;
}

export interface RiskCheckResult {
  passed: boolean;
  reason?: string;
  checkType: string;
}

export interface MarketConfig {
  symbol: string;
  baseCoin: string;
  quoteCoin: string;
  minOrderSize: number;
  maxOrderSize: number;
  tickSize: number;
  stepSize: number;
  takerFee: number;
  makerFee: number;
  isActive: boolean;
  pricePrecision: number;
  qtyPrecision: number;
  status: "trading" | "halted" | "auction" | "maintenance";
  circuitBreakerEnabled: boolean;
  maxPriceChangePercent: number;
}

export interface FeeResult {
  makerFee: string;
  takerFee: string;
  feeCoin: string;
  makerFeeRate: number;
  takerFeeRate: number;
}

export interface MarketTicker {
  symbol: string;
  lastPrice: string;
  openPrice: string;
  highPrice: string;
  lowPrice: string;
  closePrice: string;
  priceChange: string;
  priceChangePercent: string;
  volume: string;
  quoteVolume: string;
  vwap: string;
  bidPrice: string;
  askPrice: string;
  spread: string;
  tradeCount: number;
  sequenceId: number;
  timestamp: number;
}

export interface EngineStats {
  ordersPerSecond: number;
  tradesPerSecond: number;
  avgMatchingLatencyUs: number;
  totalOrdersProcessed: number;
  totalTradesExecuted: number;
  activeMarkets: number;
  openOrdersInBook: number;
  wsConnections: number;
}

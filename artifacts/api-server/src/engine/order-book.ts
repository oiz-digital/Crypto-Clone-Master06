import { createHash } from "crypto";
import type { BookOrder, PriceLevel, OrderBookSnapshot, OrderBookDepth, OrderBookDelta } from "./types";
import { globalSequence } from "./sequence";

/**
 * Single-symbol in-memory order book.
 * Bids: sorted descending (best bid = highest price).
 * Asks: sorted ascending (best ask = lowest price).
 * Each price level maintains a strict FIFO queue of orders.
 */
class OrderBookSide {
  private levels: Map<string, PriceLevel> = new Map();
  private sortedPrices: number[] = [];
  private readonly desc: boolean;

  constructor(desc: boolean) {
    this.desc = desc;
  }

  private insertSorted(price: number): void {
    let lo = 0, hi = this.sortedPrices.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      const cmp = this.sortedPrices[mid]! - price;
      if (this.desc ? cmp < 0 : cmp > 0) hi = mid;
      else lo = mid + 1;
    }
    this.sortedPrices.splice(lo, 0, price);
  }

  addOrder(order: BookOrder): void {
    const key = order.price;
    let level = this.levels.get(key);
    if (!level) {
      level = { price: key, priceNum: parseFloat(key), orders: [], totalQty: 0 };
      this.levels.set(key, level);
      this.insertSorted(level.priceNum);
    }
    level.orders.push(order);
    level.totalQty += parseFloat(order.remainingQty);
  }

  removeOrder(orderId: string, price: string): boolean {
    const level = this.levels.get(price);
    if (!level) return false;
    const idx = level.orders.findIndex(o => o.id === orderId);
    if (idx === -1) return false;
    const removed = level.orders[idx]!;
    level.orders.splice(idx, 1);
    level.totalQty = Math.max(0, level.totalQty - parseFloat(removed.remainingQty));
    if (level.orders.length === 0) {
      this.levels.delete(price);
      const pi = this.sortedPrices.indexOf(level.priceNum);
      if (pi !== -1) this.sortedPrices.splice(pi, 1);
    }
    return true;
  }

  updateOrderQty(orderId: string, price: string, oldRemaining: number, newRemaining: number): void {
    const level = this.levels.get(price);
    if (!level) return;
    const order = level.orders.find(o => o.id === orderId);
    if (!order) return;
    order.remainingQty = newRemaining.toFixed(18);
    level.totalQty = Math.max(0, level.totalQty - oldRemaining + newRemaining);
  }

  getBest(): PriceLevel | undefined {
    if (this.sortedPrices.length === 0) return undefined;
    const bestPrice = this.sortedPrices[0]!;
    return this.levels.get(bestPrice.toFixed(18)) ?? this.getByPriceNum(bestPrice);
  }

  private getByPriceNum(priceNum: number): PriceLevel | undefined {
    for (const [, level] of this.levels) {
      if (level.priceNum === priceNum) return level;
    }
    return undefined;
  }

  getLevelAt(price: string): PriceLevel | undefined {
    return this.levels.get(price);
  }

  getLevelByNum(priceNum: number): PriceLevel | undefined {
    return this.getByPriceNum(priceNum);
  }

  getDepth(levels: number): [string, string][] {
    const result: [string, string][] = [];
    for (let i = 0; i < Math.min(levels, this.sortedPrices.length); i++) {
      const p = this.sortedPrices[i]!;
      const level = this.getByPriceNum(p);
      if (level && level.orders.length > 0) {
        result.push([level.price, level.totalQty.toFixed(8)]);
      }
    }
    return result;
  }

  getAllLevels(): PriceLevel[] {
    return this.sortedPrices
      .map(p => this.getByPriceNum(p))
      .filter((l): l is PriceLevel => l !== undefined && l.orders.length > 0);
  }

  hasOrders(priceNum: number): boolean {
    const level = this.getByPriceNum(priceNum);
    return !!level && level.orders.length > 0;
  }

  isEmpty(): boolean {
    return this.sortedPrices.length === 0;
  }

  size(): number {
    let count = 0;
    for (const level of this.levels.values()) count += level.orders.length;
    return count;
  }

  clear(): void {
    this.levels.clear();
    this.sortedPrices = [];
  }
}

export class OrderBook {
  private readonly symbol: string;
  private bids: OrderBookSide;
  private asks: OrderBookSide;
  private sequenceId: number;
  private orderIndex: Map<string, { side: "buy" | "sell"; price: string }> = new Map();
  private lastTradePrice = "0";

  constructor(symbol: string, initialSequence = 0) {
    this.symbol = symbol;
    this.bids = new OrderBookSide(true);
    this.asks = new OrderBookSide(false);
    this.sequenceId = initialSequence;
  }

  addOrder(order: BookOrder): OrderBookDelta {
    const side = order.side === "buy" ? this.bids : this.asks;
    side.addOrder(order);
    this.orderIndex.set(order.id, { side: order.side, price: order.price });
    const seq = ++this.sequenceId;
    const deltaQty = parseFloat(order.remainingQty).toFixed(8);
    return {
      symbol: this.symbol,
      sequenceId: seq,
      timestamp: Date.now(),
      bids: order.side === "buy" ? [[order.price, (this.bids.getLevelAt(order.price)?.totalQty ?? 0).toFixed(8)]] : [],
      asks: order.side === "sell" ? [[order.price, (this.asks.getLevelAt(order.price)?.totalQty ?? 0).toFixed(8)]] : [],
    };
    void deltaQty;
  }

  removeOrder(orderId: string): OrderBookDelta | null {
    const info = this.orderIndex.get(orderId);
    if (!info) return null;
    const side = info.side === "buy" ? this.bids : this.asks;
    side.removeOrder(orderId, info.price);
    this.orderIndex.delete(orderId);
    const seq = ++this.sequenceId;
    const level = side.getLevelAt(info.price);
    const qty = level ? level.totalQty.toFixed(8) : "0";
    return {
      symbol: this.symbol,
      sequenceId: seq,
      timestamp: Date.now(),
      bids: info.side === "buy" ? [[info.price, qty]] : [],
      asks: info.side === "sell" ? [[info.price, qty]] : [],
    };
  }

  reduceMakerQty(
    orderId: string,
    price: string,
    side: "buy" | "sell",
    oldRemaining: number,
    newRemaining: number,
  ): void {
    const bookSide = side === "buy" ? this.bids : this.asks;
    bookSide.updateOrderQty(orderId, price, oldRemaining, newRemaining);
  }

  /**
   * Returns matching levels from the opposite side of the given taker order.
   * For a buy limit order at price P, returns ask levels where ask.price <= P, ascending.
   * For a sell limit order at price P, returns bid levels where bid.price >= P, descending.
   * For market orders, returns all levels on opposite side in priority order.
   */
  getMatchingLevels(
    takerSide: "buy" | "sell",
    takerPrice: number | null,
    takerType: "limit" | "market" | "stop_limit" | "stop_market",
  ): PriceLevel[] {
    const isMarket = takerType === "market" || takerType === "stop_market";
    if (takerSide === "buy") {
      const levels = this.asks.getAllLevels();
      if (isMarket) return levels;
      return levels.filter(l => takerPrice !== null && l.priceNum <= takerPrice);
    } else {
      const levels = this.bids.getAllLevels();
      if (isMarket) return levels;
      return levels.filter(l => takerPrice !== null && l.priceNum >= takerPrice);
    }
  }

  getBestBid(): PriceLevel | undefined {
    return this.bids.getBest();
  }

  getBestAsk(): PriceLevel | undefined {
    return this.asks.getBest();
  }

  getBestBidPrice(): string {
    return this.bids.getBest()?.price ?? "0";
  }

  getBestAskPrice(): string {
    return this.asks.getBest()?.price ?? "0";
  }

  getSpread(): string {
    const bid = parseFloat(this.getBestBidPrice());
    const ask = parseFloat(this.getBestAskPrice());
    if (bid === 0 || ask === 0) return "0";
    return (ask - bid).toFixed(8);
  }

  setLastTradePrice(price: string): void {
    this.lastTradePrice = price;
    ++this.sequenceId;
  }

  getLastTradePrice(): string {
    return this.lastTradePrice;
  }

  getSnapshot(bidDepth = 50, askDepth = 50): OrderBookSnapshot {
    const bids = this.bids.getDepth(bidDepth);
    const asks = this.asks.getDepth(askDepth);
    const checksum = this.computeChecksum(bids, asks);
    return {
      symbol: this.symbol,
      sequenceId: this.sequenceId,
      timestamp: Date.now(),
      bids,
      asks,
      checksum,
    };
  }

  getDepth(levels = 20): OrderBookDepth {
    return {
      bids: this.bids.getDepth(levels),
      asks: this.asks.getDepth(levels),
    };
  }

  getCurrentSequence(): number {
    return this.sequenceId;
  }

  getStats(): { bids: number; asks: number; openOrders: number } {
    return {
      bids: this.bids.size(),
      asks: this.asks.size(),
      openOrders: this.bids.size() + this.asks.size(),
    };
  }

  private computeChecksum(bids: [string, string][], asks: [string, string][]): string {
    const data = [
      ...bids.slice(0, 5).map(([p, q]) => `${p}:${q}`),
      ...asks.slice(0, 5).map(([p, q]) => `${p}:${q}`),
    ].join("|");
    return createHash("crc32").update(data).digest("hex").slice(0, 8);
  }
}

export class OrderBookRegistry {
  private books: Map<string, OrderBook> = new Map();

  getOrCreate(symbol: string): OrderBook {
    let book = this.books.get(symbol);
    if (!book) {
      book = new OrderBook(symbol, globalSequence.next());
      this.books.set(symbol, book);
    }
    return book;
  }

  get(symbol: string): OrderBook | undefined {
    return this.books.get(symbol);
  }

  symbols(): string[] {
    return Array.from(this.books.keys());
  }

  allStats(): Record<string, ReturnType<OrderBook["getStats"]>> {
    const result: Record<string, ReturnType<OrderBook["getStats"]>> = {};
    for (const [sym, book] of this.books) {
      result[sym] = book.getStats();
    }
    return result;
  }
}

export const orderBookRegistry = new OrderBookRegistry();

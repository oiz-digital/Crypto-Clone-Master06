import { db } from "@workspace/db";
import { walletsTable } from "@workspace/db/schema";
import { eq, and } from "drizzle-orm";
import type { BookOrder, MarketConfig, RiskCheckResult } from "./types";
import { riskLogsTable } from "@workspace/db/schema";
import { logger } from "../lib/logger";

interface PriceHistory {
  price: number;
  timestamp: number;
}

class RiskEngine {
  private priceHistory: Map<string, PriceHistory[]> = new Map();
  private haltedMarkets: Set<string> = new Set();
  private recentOrderHashes: Map<string, number> = new Map(); // hash → timestamp

  /**
   * Full pre-trade risk check. Returns first failing check.
   */
  async check(order: BookOrder, market: MarketConfig): Promise<RiskCheckResult> {
    const checks: Array<() => Promise<RiskCheckResult>> = [
      () => this.checkMarketStatus(order, market),
      () => this.checkOrderSize(order, market),
      () => this.checkPrice(order, market),
      () => this.checkFatFinger(order, market),
      () => this.checkDuplicate(order),
      () => this.checkBalance(order, market),
    ];

    for (const check of checks) {
      const result = await check();
      if (!result.passed) {
        this.logRisk(order, result).catch(e => logger.error({ e }, "Risk log failed"));
        return result;
      }
    }

    return { passed: true, checkType: "all" };
  }

  private async checkMarketStatus(order: BookOrder, market: MarketConfig): Promise<RiskCheckResult> {
    if (!market.isActive) {
      return { passed: false, checkType: "market_status", reason: "Market is inactive" };
    }
    if (market.status !== "trading") {
      return { passed: false, checkType: "market_status", reason: `Market is ${market.status}` };
    }
    if (this.haltedMarkets.has(order.symbol)) {
      return { passed: false, checkType: "circuit_breaker", reason: "Market halted: circuit breaker active" };
    }
    return { passed: true, checkType: "market_status" };
  }

  private async checkOrderSize(order: BookOrder, market: MarketConfig): Promise<RiskCheckResult> {
    const qty = parseFloat(order.quantity);
    if (isNaN(qty) || qty <= 0) {
      return { passed: false, checkType: "order_size", reason: "Invalid quantity" };
    }
    if (qty < market.minOrderSize) {
      return { passed: false, checkType: "order_size", reason: `Quantity ${qty} below minimum ${market.minOrderSize}` };
    }
    if (qty > market.maxOrderSize) {
      return { passed: false, checkType: "order_size", reason: `Quantity ${qty} exceeds maximum ${market.maxOrderSize}` };
    }
    return { passed: true, checkType: "order_size" };
  }

  private async checkPrice(order: BookOrder, market: MarketConfig): Promise<RiskCheckResult> {
    if (order.type === "market" || order.type === "stop_market") {
      return { passed: true, checkType: "price" };
    }
    const price = parseFloat(order.price);
    if (isNaN(price) || price <= 0) {
      return { passed: false, checkType: "price", reason: "Invalid price" };
    }
    const tick = market.tickSize;
    const remainder = price % tick;
    if (tick > 0 && remainder > tick * 0.0001) {
      return { passed: false, checkType: "price", reason: `Price ${price} not aligned to tick size ${tick}` };
    }
    return { passed: true, checkType: "price" };
  }

  private async checkFatFinger(order: BookOrder, market: MarketConfig): Promise<RiskCheckResult> {
    if (order.type === "market" || order.type === "stop_market") {
      return { passed: true, checkType: "fat_finger" };
    }
    const history = this.priceHistory.get(order.symbol);
    if (!history || history.length === 0) return { passed: true, checkType: "fat_finger" };
    const lastKnown = history[history.length - 1]!.price;
    if (lastKnown === 0) return { passed: true, checkType: "fat_finger" };
    const orderPrice = parseFloat(order.price);
    const deviation = Math.abs(orderPrice - lastKnown) / lastKnown;
    const maxDeviation = market.maxPriceChangePercent / 100;
    if (deviation > maxDeviation * 5) {
      return { passed: false, checkType: "fat_finger", reason: `Price ${orderPrice} deviates ${(deviation * 100).toFixed(1)}% from last price ${lastKnown}` };
    }
    return { passed: true, checkType: "fat_finger" };
  }

  private async checkDuplicate(order: BookOrder): Promise<RiskCheckResult> {
    if (!order.clientOrderId) return { passed: true, checkType: "duplicate" };
    const key = `${order.userId}:${order.clientOrderId}`;
    const existing = this.recentOrderHashes.get(key);
    if (existing && Date.now() - existing < 60_000) {
      return { passed: false, checkType: "duplicate", reason: `Duplicate clientOrderId: ${order.clientOrderId}` };
    }
    this.recentOrderHashes.set(key, Date.now());
    if (this.recentOrderHashes.size > 50_000) {
      const cutoff = Date.now() - 60_000;
      for (const [k, ts] of this.recentOrderHashes) {
        if (ts < cutoff) this.recentOrderHashes.delete(k);
      }
    }
    return { passed: true, checkType: "duplicate" };
  }

  private async checkBalance(order: BookOrder, market: MarketConfig): Promise<RiskCheckResult> {
    const lockCoin = order.side === "buy" ? market.quoteCoin : market.baseCoin;
    const [wallet] = await db.select().from(walletsTable)
      .where(and(eq(walletsTable.userId, order.userId), eq(walletsTable.coin, lockCoin), eq(walletsTable.walletType, "spot")))
      .limit(1);

    if (!wallet) {
      return { passed: false, checkType: "balance", reason: `No ${lockCoin} wallet found` };
    }

    let required: number;
    if (order.side === "buy") {
      if (order.type === "market" || order.type === "stop_market") {
        required = 0;
      } else {
        required = parseFloat(order.quantity) * parseFloat(order.price);
      }
    } else {
      required = parseFloat(order.quantity);
    }

    const available = parseFloat(wallet.available);
    if (available < required) {
      return {
        passed: false, checkType: "balance",
        reason: `Insufficient ${lockCoin}: need ${required.toFixed(8)}, have ${available.toFixed(8)}`,
      };
    }

    return { passed: true, checkType: "balance" };
  }

  recordTrade(symbol: string, price: number): void {
    let history = this.priceHistory.get(symbol);
    if (!history) { history = []; this.priceHistory.set(symbol, history); }
    history.push({ price, timestamp: Date.now() });
    if (history.length > 1000) history.splice(0, history.length - 1000);
  }

  checkCircuitBreaker(symbol: string, newPrice: number, market: MarketConfig): boolean {
    const history = this.priceHistory.get(symbol);
    if (!history || history.length === 0) return false;
    const windowMs = 60_000;
    const cutoff = Date.now() - windowMs;
    const windowPrices = history.filter(h => h.timestamp >= cutoff).map(h => h.price);
    if (windowPrices.length === 0) return false;
    const refPrice = windowPrices[0]!;
    if (refPrice === 0) return false;
    const change = Math.abs(newPrice - refPrice) / refPrice * 100;
    if (change >= market.maxPriceChangePercent) {
      this.haltedMarkets.add(symbol);
      setTimeout(() => this.haltedMarkets.delete(symbol), 30_000);
      return true;
    }
    return false;
  }

  isHalted(symbol: string): boolean {
    return this.haltedMarkets.has(symbol);
  }

  resumeMarket(symbol: string): void {
    this.haltedMarkets.delete(symbol);
  }

  private async logRisk(order: BookOrder, result: RiskCheckResult): Promise<void> {
    await db.insert(riskLogsTable).values({
      userId: order.userId,
      orderId: order.id,
      symbol: order.symbol,
      checkType: result.checkType,
      result: "fail",
      reason: result.reason,
      details: { side: order.side, type: order.type, qty: order.quantity, price: order.price },
    });
  }
}

export const riskEngine = new RiskEngine();

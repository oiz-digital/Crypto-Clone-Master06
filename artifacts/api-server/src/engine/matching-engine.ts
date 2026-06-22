import { db } from "@workspace/db";
import { ordersTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import type { BookOrder, MarketConfig, MatchResult, TradeResult } from "./types";
import { orderBookRegistry } from "./order-book";
import { tradeEngine } from "./trade-engine";
import { marketEngine } from "./market-engine";
import { riskEngine } from "./risk-engine";
import { eventBus } from "./event-bus";
import { matchingLogsTable } from "@workspace/db/schema";
import { globalSequence } from "./sequence";
import { logger } from "../lib/logger";

class MatchingEngine {
  private stats = {
    totalOrdered: 0,
    totalTraded: 0,
    totalLatencyUs: 0,
    window: { orders: 0, trades: 0, windowStart: Date.now() },
  };

  async processOrder(order: BookOrder, market: MarketConfig): Promise<MatchResult> {
    const t0 = process.hrtime.bigint();
    this.stats.totalOrdered++;
    this.stats.window.orders++;

    // Risk check
    const riskResult = await riskEngine.check(order, market);
    if (!riskResult.passed) {
      await this.rejectOrder(order, riskResult.reason ?? "Risk check failed");
      return {
        status: "rejected", orderId: order.id, trades: [],
        remainingQty: order.quantity, filledQty: "0", reason: riskResult.reason,
      };
    }

    // Lock balance
    const locked = await tradeEngine.lockBalance(order, market);
    if (!locked) {
      await this.rejectOrder(order, "Insufficient balance after pre-check (race condition)");
      return {
        status: "rejected", orderId: order.id, trades: [],
        remainingQty: order.quantity, filledQty: "0", reason: "Insufficient balance",
      };
    }

    const book = orderBookRegistry.getOrCreate(order.symbol);

    // POST_ONLY: reject if would match immediately
    if (order.timeInForce === "POST_ONLY" || order.postOnly) {
      const takerPrice = order.type === "market" || order.type === "stop_market"
        ? null : parseFloat(order.price);
      const levels = book.getMatchingLevels(order.side, takerPrice, order.type);
      if (levels.length > 0) {
        await tradeEngine.releaseBalance(order, market, parseFloat(order.remainingQty));
        await this.cancelOrder(order, "POST_ONLY order would match immediately");
        return {
          status: "cancelled", orderId: order.id, trades: [],
          remainingQty: order.quantity, filledQty: "0",
          reason: "POST_ONLY order would match immediately",
        };
      }
    }

    // FOK: pre-check if fully fillable
    if (order.timeInForce === "FOK") {
      if (!this.canFullyFill(order, market)) {
        await tradeEngine.releaseBalance(order, market, parseFloat(order.remainingQty));
        await this.cancelOrder(order, "FOK: insufficient liquidity to fully fill");
        return {
          status: "cancelled", orderId: order.id, trades: [],
          remainingQty: order.quantity, filledQty: "0",
          reason: "FOK: insufficient liquidity",
        };
      }
    }

    // Core matching loop
    const trades: TradeResult[] = [];
    const takerPriceNum = (order.type === "market" || order.type === "stop_market")
      ? null
      : parseFloat(order.price);

    let matchedLevels = book.getMatchingLevels(order.side, takerPriceNum, order.type);

    for (const level of matchedLevels) {
      if (parseFloat(order.remainingQty) <= 1e-9) break;

      const makerQueue = [...level.orders]; // snapshot to avoid mutation issues

      for (const maker of makerQueue) {
        if (parseFloat(order.remainingQty) <= 1e-9) break;
        if (!book.getMatchingLevels(order.side, takerPriceNum, order.type).length) break;

        // Self-Trade Prevention: skip same user (cancel-maker mode)
        if (maker.userId === order.userId) {
          book.removeOrder(maker.id);
          await this.cancelOrder(maker, "Self-trade prevention");
          await tradeEngine.releaseBalance(maker, market, parseFloat(maker.remainingQty));
          continue;
        }

        const availMaker = parseFloat(maker.remainingQty);
        const availTaker = parseFloat(order.remainingQty);
        const matchQty = Math.min(availMaker, availTaker);

        if (matchQty <= 1e-9) continue;

        const matchPrice = maker.price; // maker sets the price

        const trade = await tradeEngine.executeTrade({
          symbol: order.symbol,
          makerOrder: maker,
          takerOrder: order,
          price: matchPrice,
          quantity: matchQty.toFixed(18),
          market,
        });

        trades.push(trade);
        this.stats.totalTraded++;
        this.stats.window.trades++;

        riskEngine.recordTrade(order.symbol, parseFloat(matchPrice));

        // Check circuit breaker
        if (riskEngine.checkCircuitBreaker(order.symbol, parseFloat(matchPrice), market)) {
          logger.warn({ symbol: order.symbol }, "Circuit breaker triggered");
          eventBus.emit("market:halted", { symbol: order.symbol, reason: "Circuit breaker: price deviation limit" });
          break;
        }

        // Update order book for maker
        const newMakerRemaining = parseFloat(maker.remainingQty);
        if (newMakerRemaining <= 1e-9) {
          book.removeOrder(maker.id);
        } else {
          book.reduceMakerQty(maker.id, maker.price, maker.side, availMaker, newMakerRemaining);
        }

        // Update ticker
        const ticker = marketEngine.processTrade(trade);
        eventBus.emit("ticker:updated", ticker);
        book.setLastTradePrice(matchPrice);
      }

      if (parseFloat(order.remainingQty) <= 1e-9) break;
      matchedLevels = book.getMatchingLevels(order.side, takerPriceNum, order.type);
    }

    const filledQty = (parseFloat(order.quantity) - parseFloat(order.remainingQty)).toFixed(18);
    const remainingQty = order.remainingQty;
    const isFullyFilled = parseFloat(remainingQty) <= 1e-9;

    if (!isFullyFilled) {
      if (order.timeInForce === "IOC") {
        // Release remaining locked balance
        await tradeEngine.releaseBalance(order, market, parseFloat(remainingQty));
        await this.cancelOrder(order, "IOC: unfilled portion cancelled");
        const status = trades.length > 0 ? "partial" : "cancelled";
        this.logMatch(order, trades, process.hrtime.bigint() - t0);
        return { status, orderId: order.id, trades, remainingQty, filledQty };
      } else if (
        order.type === "limit" || order.type === "stop_limit"
        || order.type === "market" || order.type === "stop_market"
      ) {
        if (order.type === "limit" || order.type === "stop_limit") {
          // Add unfilled portion to book
          const delta = book.addOrder(order);
          eventBus.emit("orderbook:delta", delta);
        } else {
          // Market order with no liquidity — cancel remainder
          await tradeEngine.releaseBalance(order, market, parseFloat(remainingQty));
          await this.cancelOrder(order, "Market order: insufficient liquidity");
        }
      }
    } else {
      // Fully filled — ensure order DB status is up to date (trade engine handles it)
    }

    const latencyUs = Number(process.hrtime.bigint() - t0) / 1000;
    this.stats.totalLatencyUs += latencyUs;
    this.logMatch(order, trades, process.hrtime.bigint() - t0);

    return {
      status: "ok",
      orderId: order.id,
      trades,
      remainingQty,
      filledQty,
    };
  }

  private canFullyFill(order: BookOrder, market: MarketConfig): boolean {
    const book = orderBookRegistry.get(order.symbol);
    if (!book) return false;
    const takerPrice = (order.type === "market" || order.type === "stop_market")
      ? null : parseFloat(order.price);
    const levels = book.getMatchingLevels(order.side, takerPrice, order.type);
    let available = 0;
    for (const level of levels) {
      for (const maker of level.orders) {
        if (maker.userId !== order.userId) {
          available += parseFloat(maker.remainingQty);
        }
      }
    }
    return available >= parseFloat(order.remainingQty) - 1e-9;
  }

  private async rejectOrder(order: BookOrder, reason: string): Promise<void> {
    await db.update(ordersTable)
      .set({ status: "rejected", updatedAt: new Date() })
      .where(eq(ordersTable.id, order.id));
    eventBus.emit("order:updated", { order, status: "rejected" });
    logger.info({ orderId: order.id, reason }, "Order rejected");
  }

  private async cancelOrder(order: BookOrder, reason: string): Promise<void> {
    await db.update(ordersTable)
      .set({ status: "cancelled", updatedAt: new Date() })
      .where(eq(ordersTable.id, order.id));
    eventBus.emit("order:cancelled", {
      orderId: order.id, userId: order.userId, symbol: order.symbol, reason,
    });
  }

  private logMatch(order: BookOrder, trades: TradeResult[], elapsedNs: bigint): void {
    const seq = globalSequence.next();
    const us = Number(elapsedNs) / 1000;
    db.insert(matchingLogsTable).values({
      symbol: order.symbol,
      orderId: order.id,
      eventType: trades.length > 0 ? "matched" : "queued",
      sequenceId: seq,
      processingTimeUs: Math.round(us),
      details: { trades: trades.length, filledQty: order.executedQty },
    }).catch(e => logger.error({ e }, "Matching log failed"));
  }

  getStats() {
    const now = Date.now();
    const windowSec = (now - this.stats.window.windowStart) / 1000 || 1;
    const ops = this.stats.window.orders / windowSec;
    const tps = this.stats.window.trades / windowSec;
    const avgLatency = this.stats.totalOrdered > 0
      ? this.stats.totalLatencyUs / this.stats.totalOrdered : 0;

    if (now - this.stats.window.windowStart > 10_000) {
      this.stats.window = { orders: 0, trades: 0, windowStart: now };
    }

    return {
      ordersPerSecond: Math.round(ops * 10) / 10,
      tradesPerSecond: Math.round(tps * 10) / 10,
      avgMatchingLatencyUs: Math.round(avgLatency),
      totalOrdersProcessed: this.stats.totalOrdered,
      totalTradesExecuted: this.stats.totalTraded,
    };
  }
}

export const matchingEngine = new MatchingEngine();

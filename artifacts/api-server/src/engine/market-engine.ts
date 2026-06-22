import { db } from "@workspace/db";
import { tickersTable, candlesTable } from "@workspace/db/schema";
import { eq, sql } from "drizzle-orm";
import type { TradeResult, MarketTicker } from "./types";
import { orderBookRegistry } from "./order-book";
import { globalSequence } from "./sequence";
import { logger } from "../lib/logger";

interface TickerState {
  symbol: string;
  lastPrice: number;
  openPrice: number;
  highPrice: number;
  lowPrice: number;
  closePrice: number;
  volume: number;
  quoteVolume: number;
  vwapNumerator: number;
  tradeCount: number;
  windowStart: Date;
  sequenceId: number;
}

const INTERVALS: Array<{ key: string; ms: number }> = [
  { key: "1m", ms: 60_000 },
  { key: "5m", ms: 300_000 },
  { key: "15m", ms: 900_000 },
  { key: "1h", ms: 3_600_000 },
  { key: "4h", ms: 14_400_000 },
  { key: "1d", ms: 86_400_000 },
];

class MarketEngine {
  private tickers: Map<string, TickerState> = new Map();
  private dbFlushInterval: ReturnType<typeof setInterval> | null = null;

  initSymbol(symbol: string): void {
    if (this.tickers.has(symbol)) return;
    this.tickers.set(symbol, {
      symbol,
      lastPrice: 0,
      openPrice: 0,
      highPrice: 0,
      lowPrice: Infinity,
      closePrice: 0,
      volume: 0,
      quoteVolume: 0,
      vwapNumerator: 0,
      tradeCount: 0,
      windowStart: new Date(),
      sequenceId: globalSequence.next(),
    });
  }

  processTrade(trade: TradeResult): MarketTicker {
    let state = this.tickers.get(trade.symbol);
    if (!state) {
      this.initSymbol(trade.symbol);
      state = this.tickers.get(trade.symbol)!;
    }

    const price = parseFloat(trade.price);
    const qty = parseFloat(trade.quantity);
    const quoteQty = price * qty;
    const now = new Date();

    // Reset 24h window if needed
    if (now.getTime() - state.windowStart.getTime() >= 86_400_000) {
      state.openPrice = state.lastPrice;
      state.highPrice = price;
      state.lowPrice = price;
      state.volume = 0;
      state.quoteVolume = 0;
      state.vwapNumerator = 0;
      state.tradeCount = 0;
      state.windowStart = now;
    }

    if (state.openPrice === 0) state.openPrice = price;
    if (price > state.highPrice) state.highPrice = price;
    if (price < state.lowPrice || state.lowPrice === Infinity) state.lowPrice = price;
    state.lastPrice = price;
    state.closePrice = price;
    state.volume += qty;
    state.quoteVolume += quoteQty;
    state.vwapNumerator += quoteQty;
    state.tradeCount++;
    state.sequenceId = globalSequence.next();

    this.updateCandles(trade.symbol, price, qty, now).catch(err =>
      logger.error({ err }, "Candle update failed"),
    );

    return this.buildTicker(state);
  }

  buildTicker(state: TickerState): MarketTicker {
    const book = orderBookRegistry.get(state.symbol);
    const bidPrice = book?.getBestBidPrice() ?? "0";
    const askPrice = book?.getBestAskPrice() ?? "0";
    const bid = parseFloat(bidPrice);
    const ask = parseFloat(askPrice);
    const priceChange = state.lastPrice - state.openPrice;
    const priceChangePct = state.openPrice > 0 ? (priceChange / state.openPrice) * 100 : 0;
    const vwap = state.volume > 0 ? state.vwapNumerator / state.volume : state.lastPrice;

    return {
      symbol: state.symbol,
      lastPrice: state.lastPrice.toFixed(8),
      openPrice: state.openPrice.toFixed(8),
      highPrice: state.highPrice === 0 ? "0" : state.highPrice.toFixed(8),
      lowPrice: state.lowPrice === Infinity ? "0" : state.lowPrice.toFixed(8),
      closePrice: state.closePrice.toFixed(8),
      priceChange: priceChange.toFixed(8),
      priceChangePercent: priceChangePct.toFixed(4),
      volume: state.volume.toFixed(8),
      quoteVolume: state.quoteVolume.toFixed(8),
      vwap: vwap.toFixed(8),
      bidPrice,
      askPrice,
      spread: (bid > 0 && ask > 0 && ask > bid) ? (ask - bid).toFixed(8) : "0",
      tradeCount: state.tradeCount,
      sequenceId: state.sequenceId,
      timestamp: Date.now(),
    };
  }

  getTicker(symbol: string): MarketTicker | null {
    const state = this.tickers.get(symbol);
    return state ? this.buildTicker(state) : null;
  }

  getAllTickers(): MarketTicker[] {
    return Array.from(this.tickers.values()).map(s => this.buildTicker(s));
  }

  startDbFlush(intervalMs = 5_000): void {
    this.dbFlushInterval = setInterval(() => {
      this.flushToDb().catch(err => logger.error({ err }, "Ticker flush failed"));
    }, intervalMs);
  }

  stopDbFlush(): void {
    if (this.dbFlushInterval) {
      clearInterval(this.dbFlushInterval);
      this.dbFlushInterval = null;
    }
  }

  private async flushToDb(): Promise<void> {
    for (const state of this.tickers.values()) {
      if (state.tradeCount === 0) continue;
      const ticker = this.buildTicker(state);
      const pctNum = parseFloat(ticker.priceChangePercent);
      try {
        const updated = await db.update(tickersTable)
          .set({
            lastPrice: ticker.lastPrice,
            priceChange: ticker.priceChange,
            priceChangePercent: pctNum.toFixed(4),
            highPrice: ticker.highPrice,
            lowPrice: ticker.lowPrice,
            volume: ticker.volume,
            quoteVolume: ticker.quoteVolume,
            bidPrice: ticker.bidPrice,
            askPrice: ticker.askPrice,
            openPrice: ticker.openPrice,
            closePrice: ticker.closePrice,
            lastUpdateId: ticker.sequenceId,
            updatedAt: new Date(),
          })
          .where(eq(tickersTable.symbol, state.symbol))
          .returning({ id: tickersTable.id });

        if (updated.length === 0) {
          await db.insert(tickersTable).values({
            symbol: state.symbol,
            lastPrice: ticker.lastPrice,
            priceChange: ticker.priceChange,
            priceChangePercent: pctNum.toFixed(4),
            highPrice: ticker.highPrice,
            lowPrice: ticker.lowPrice,
            volume: ticker.volume,
            quoteVolume: ticker.quoteVolume,
            bidPrice: ticker.bidPrice,
            askPrice: ticker.askPrice,
            openPrice: ticker.openPrice,
            closePrice: ticker.closePrice,
            lastUpdateId: ticker.sequenceId,
          }).onConflictDoNothing();
        }
      } catch (err) {
        logger.error({ err, symbol: state.symbol }, "Ticker DB flush error");
      }
    }
  }

  private async updateCandles(symbol: string, price: number, qty: number, now: Date): Promise<void> {
    const priceStr = price.toFixed(18);
    const qtyStr = qty.toFixed(18);

    for (const { key, ms } of INTERVALS) {
      const openTime = new Date(Math.floor(now.getTime() / ms) * ms);
      const closeTime = new Date(openTime.getTime() + ms - 1);

      await db.insert(candlesTable).values({
        symbol, interval: key,
        openTime, closeTime,
        open: priceStr, high: priceStr, low: priceStr, close: priceStr,
        volume: qtyStr,
      }).onConflictDoUpdate({
        target: [candlesTable.symbol, candlesTable.interval, candlesTable.openTime],
        set: {
          high: sql`GREATEST(${candlesTable.high}::numeric, ${priceStr}::numeric)`,
          low: sql`LEAST(${candlesTable.low}::numeric, ${priceStr}::numeric)`,
          close: priceStr,
          volume: sql`(${candlesTable.volume}::numeric + ${qtyStr}::numeric)`,
        },
      });
    }
  }

  async loadFromDb(): Promise<void> {
    const rows = await db.select().from(tickersTable);
    for (const row of rows) {
      this.tickers.set(row.symbol, {
        symbol: row.symbol,
        lastPrice: parseFloat(row.lastPrice || "0"),
        openPrice: parseFloat(row.openPrice || "0"),
        highPrice: parseFloat(row.highPrice || "0"),
        lowPrice: parseFloat(row.lowPrice || "0"),
        closePrice: parseFloat(row.closePrice || "0"),
        volume: parseFloat(row.volume || "0"),
        quoteVolume: parseFloat(row.quoteVolume || "0"),
        vwapNumerator: parseFloat(row.quoteVolume || "0"),
        tradeCount: 0,
        windowStart: new Date(),
        sequenceId: row.lastUpdateId ?? 0,
      });
    }
    logger.info({ count: this.tickers.size }, "Market engine loaded from DB");
  }
}

export const marketEngine = new MarketEngine();

import { db } from "@workspace/db";
import { tradingPairsTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import type { MarketConfig } from "./types";
import { logger } from "../lib/logger";

function countDecimals(n: number): number {
  const s = n.toString();
  const dot = s.indexOf(".");
  return dot === -1 ? 0 : s.length - dot - 1;
}

class MarketRegistry {
  private markets: Map<string, MarketConfig> = new Map();
  private refreshInterval: ReturnType<typeof setInterval> | null = null;

  async load(): Promise<void> {
    const pairs = await db.select().from(tradingPairsTable).where(eq(tradingPairsTable.isActive, true));
    this.markets.clear();
    for (const p of pairs) {
      const tickSize = parseFloat(p.tickSize);
      const stepSize = parseFloat(p.stepSize);
      this.markets.set(p.symbol, {
        symbol: p.symbol,
        baseCoin: p.baseCoin,
        quoteCoin: p.quoteCoin,
        minOrderSize: parseFloat(p.minOrderSize),
        maxOrderSize: parseFloat(p.maxOrderSize),
        tickSize,
        stepSize,
        takerFee: parseFloat(p.takerFee),
        makerFee: parseFloat(p.makerFee),
        isActive: p.isActive,
        pricePrecision: countDecimals(tickSize),
        qtyPrecision: countDecimals(stepSize),
        status: "trading",
        circuitBreakerEnabled: true,
        maxPriceChangePercent: 25,
      });
    }
    logger.info({ count: this.markets.size }, "Market registry loaded");
  }

  startRefresh(intervalMs = 60_000): void {
    this.refreshInterval = setInterval(() => {
      this.load().catch(err => logger.error({ err }, "Market registry refresh failed"));
    }, intervalMs);
  }

  stopRefresh(): void {
    if (this.refreshInterval) {
      clearInterval(this.refreshInterval);
      this.refreshInterval = null;
    }
  }

  get(symbol: string): MarketConfig | undefined {
    return this.markets.get(symbol);
  }

  getOrThrow(symbol: string): MarketConfig {
    const m = this.markets.get(symbol);
    if (!m) throw new Error(`Market ${symbol} not found or inactive`);
    return m;
  }

  all(): MarketConfig[] {
    return Array.from(this.markets.values());
  }

  setStatus(symbol: string, status: MarketConfig["status"]): void {
    const m = this.markets.get(symbol);
    if (m) m.status = status;
  }

  isTrading(symbol: string): boolean {
    const m = this.markets.get(symbol);
    return !!m && m.isActive && m.status === "trading";
  }
}

export const marketRegistry = new MarketRegistry();

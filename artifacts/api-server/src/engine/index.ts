import { db } from "@workspace/db";
import { ordersTable, tradingPairsTable } from "@workspace/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { marketRegistry } from "./market-registry";
import { marketEngine } from "./market-engine";
import { orderBookRegistry } from "./order-book";
import { eventBus } from "./event-bus";
import { logger } from "../lib/logger";
import type { BookOrder } from "./types";

export async function initEngine(): Promise<void> {
  logger.info("Initializing trading engine…");

  // 1. Load market configs
  await marketRegistry.load();
  marketRegistry.startRefresh(60_000);

  // 2. Load market ticker state from DB
  await marketEngine.loadFromDb();

  // 3. Init order books for all active markets
  for (const market of marketRegistry.all()) {
    orderBookRegistry.getOrCreate(market.symbol);
    marketEngine.initSymbol(market.symbol);
  }

  // 4. Load open orders from DB into order books (recovery)
  await loadOpenOrders();

  // 5. Start DB flush for market stats
  marketEngine.startDbFlush(5_000);

  logger.info("Trading engine ready");
}

async function loadOpenOrders(): Promise<void> {
  const openOrders = await db.select().from(ordersTable)
    .where(and(
      inArray(ordersTable.status, ["open", "partially_filled"]),
    ));

  let loaded = 0;
  for (const o of openOrders) {
    if (!o.price) continue; // market orders shouldn't be in open state
    const market = marketRegistry.get(o.symbol);
    if (!market) continue;

    const book = orderBookRegistry.getOrCreate(o.symbol);
    const bookOrder: BookOrder = {
      id: o.id,
      clientOrderId: o.clientOrderId ?? undefined,
      userId: o.userId,
      symbol: o.symbol,
      side: o.side as "buy" | "sell",
      type: o.type as BookOrder["type"],
      price: o.price,
      stopPrice: o.stopPrice ?? undefined,
      quantity: o.quantity,
      remainingQty: (parseFloat(o.quantity) - parseFloat(o.executedQty ?? "0")).toFixed(18),
      executedQty: o.executedQty ?? "0",
      timeInForce: (o.timeInForce ?? "GTC") as BookOrder["timeInForce"],
      postOnly: o.postOnly ?? false,
      reduceOnly: o.reduceOnly ?? false,
      icebergQty: o.icebergQty ?? undefined,
      sequenceId: o.sequenceId ?? 0,
      timestamp: o.createdAt.getTime(),
      expiresAt: o.expiresAt ?? undefined,
    };

    book.addOrder(bookOrder);
    loaded++;
  }

  logger.info({ loaded }, "Open orders loaded into order book");
}

export function stopEngine(): void {
  marketRegistry.stopRefresh();
  marketEngine.stopDbFlush();
}

// Re-export engines for use throughout the app
export { matchingEngine } from "./matching-engine";
export { marketEngine } from "./market-engine";
export { orderBookRegistry } from "./order-book";
export { marketRegistry } from "./market-registry";
export { eventBus } from "./event-bus";
export { riskEngine } from "./risk-engine";

import { Router, Response } from "express";
import { db } from "@workspace/db";
import { ordersTable, walletsTable, tradingPairsTable } from "@workspace/db/schema";
import { eq, and, isNull, desc, sql, inArray } from "drizzle-orm";
import { AuthRequest, requireAuth } from "../middlewares/auth.middleware";
import { matchingEngine } from "../engine/matching-engine";
import { marketRegistry } from "../engine/market-registry";
import { orderBookRegistry } from "../engine/order-book";
import { tradeEngine } from "../engine/trade-engine";
import { globalSequence } from "../engine/sequence";
import type { BookOrder } from "../engine/types";
import { randomUUID } from "crypto";

const router = Router();
router.use(requireAuth as any);

function formatOrder(o: typeof ordersTable.$inferSelect) {
  return {
    id: o.id,
    clientOrderId: o.clientOrderId,
    symbol: o.symbol,
    side: o.side,
    type: o.type,
    status: o.status,
    quantity: o.quantity,
    price: o.price,
    stopPrice: o.stopPrice,
    executedQty: o.executedQty,
    avgPrice: o.avgPrice,
    timeInForce: o.timeInForce,
    postOnly: o.postOnly,
    reduceOnly: o.reduceOnly,
    fee: o.fee,
    feeCoin: o.feeCoin,
    sequenceId: o.sequenceId,
    expiresAt: o.expiresAt,
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
  };
}

// POST /api/v1/order
router.post("/", async (req: AuthRequest, res: Response): Promise<void> => {
  const {
    symbol, side, type = "limit", quantity, price, stopPrice,
    timeInForce = "GTC", clientOrderId, postOnly = false,
    reduceOnly = false, icebergQty, expiresAt,
  } = req.body;

  if (!symbol || !side || !quantity) {
    res.status(400).json({ error: "Validation error", message: "symbol, side, quantity required" });
    return;
  }

  const symbolUpper = (symbol as string).toUpperCase();
  const market = marketRegistry.get(symbolUpper);
  if (!market) {
    res.status(400).json({ error: "Invalid pair", message: "Trading pair not found or inactive" });
    return;
  }
  if (!market.isActive || market.status !== "trading") {
    res.status(400).json({ error: "Market unavailable", message: `Market ${symbolUpper} is ${market.status}` });
    return;
  }

  const isLimit = type === "limit" || type === "stop_limit";
  if (isLimit && !price) {
    res.status(400).json({ error: "Validation error", message: "price required for limit orders" });
    return;
  }
  if ((type === "stop_limit" || type === "stop_market") && !stopPrice) {
    res.status(400).json({ error: "Validation error", message: "stopPrice required for stop orders" });
    return;
  }

  const qty = parseFloat(quantity);
  if (isNaN(qty) || qty <= 0) {
    res.status(400).json({ error: "Validation error", message: "Invalid quantity" });
    return;
  }

  const orderId = randomUUID();
  const seq = globalSequence.next();
  const now = new Date();

  // Persist order to DB first
  const [dbOrder] = await db.insert(ordersTable).values({
    id: orderId,
    userId: req.userId!,
    symbol: symbolUpper,
    side: side as "buy" | "sell",
    type: type as any,
    status: "open",
    quantity: qty.toFixed(18),
    price: price ? parseFloat(price).toFixed(18) : null,
    stopPrice: stopPrice ? parseFloat(stopPrice).toFixed(18) : null,
    timeInForce: (timeInForce ?? "GTC") as any,
    clientOrderId: clientOrderId ?? null,
    postOnly: postOnly ?? false,
    reduceOnly: reduceOnly ?? false,
    icebergQty: icebergQty ? parseFloat(icebergQty).toFixed(18) : null,
    expiresAt: expiresAt ? new Date(expiresAt) : null,
    sequenceId: seq,
  }).returning();

  if (!dbOrder) {
    res.status(500).json({ error: "Internal error", message: "Failed to create order" });
    return;
  }

  // Build BookOrder for engine
  const bookOrder: BookOrder = {
    id: orderId,
    clientOrderId: clientOrderId,
    userId: req.userId!,
    symbol: symbolUpper,
    side: side as "buy" | "sell",
    type: type as BookOrder["type"],
    price: price ? parseFloat(price).toFixed(18) : "0",
    stopPrice: stopPrice ? parseFloat(stopPrice).toFixed(18) : undefined,
    quantity: qty.toFixed(18),
    remainingQty: qty.toFixed(18),
    executedQty: "0",
    avgPrice: "0",
    timeInForce: (timeInForce ?? "GTC") as BookOrder["timeInForce"],
    postOnly: postOnly ?? false,
    reduceOnly: reduceOnly ?? false,
    icebergQty: icebergQty ? parseFloat(icebergQty).toFixed(18) : undefined,
    sequenceId: seq,
    timestamp: now.getTime(),
    expiresAt: expiresAt ? new Date(expiresAt) : undefined,
  };

  // Run through matching engine
  const result = await matchingEngine.processOrder(bookOrder, market);

  // Return fresh order state from DB
  const [freshOrder] = await db.select().from(ordersTable).where(eq(ordersTable.id, orderId)).limit(1);
  res.status(201).json({
    order: formatOrder(freshOrder ?? dbOrder),
    matchResult: {
      status: result.status,
      trades: result.trades.length,
      filledQty: result.filledQty,
      remainingQty: result.remainingQty,
      reason: result.reason,
    },
  });
});

// PATCH /api/v1/order/:orderId — cancel and replace (modify)
router.patch("/:orderId", async (req: AuthRequest, res: Response): Promise<void> => {
  const { newPrice, newQuantity } = req.body;
  const [existing] = await db.select().from(ordersTable)
    .where(and(eq(ordersTable.id, req.params.orderId), eq(ordersTable.userId, req.userId!)))
    .limit(1);

  if (!existing || !["open", "partially_filled"].includes(existing.status)) {
    res.status(404).json({ error: "Not found", message: "Order not found or not modifiable" });
    return;
  }

  const market = marketRegistry.get(existing.symbol);
  if (!market) { res.status(400).json({ error: "Market not found" }); return; }

  // Remove from order book
  const book = orderBookRegistry.get(existing.symbol);
  if (book) book.removeOrder(existing.id);

  // Release old locked balance
  const remainingQty = parseFloat(existing.quantity) - parseFloat(existing.executedQty ?? "0");
  if (existing.price) {
    const lockCoin = existing.side === "buy" ? market.quoteCoin : market.baseCoin;
    const unlockAmount = existing.side === "buy" ? remainingQty * parseFloat(existing.price) : remainingQty;
    await db.execute(sql`
      UPDATE wallets SET
        locked    = GREATEST(0, locked - ${unlockAmount.toFixed(18)}::numeric),
        available = available + ${unlockAmount.toFixed(18)}::numeric,
        updated_at = NOW()
      WHERE user_id = ${existing.userId} AND coin = ${lockCoin} AND wallet_type = 'spot'
    `);
  }

  // Cancel old order
  await db.update(ordersTable).set({ status: "cancelled", updatedAt: new Date() })
    .where(eq(ordersTable.id, existing.id));

  // Place new order with modified params
  req.body = {
    symbol: existing.symbol,
    side: existing.side,
    type: existing.type,
    quantity: newQuantity ?? existing.quantity,
    price: newPrice ?? existing.price,
    stopPrice: existing.stopPrice,
    timeInForce: existing.timeInForce,
    postOnly: existing.postOnly,
    reduceOnly: existing.reduceOnly,
  };

  // Re-route to POST handler by returning the handler's work
  const orderId = randomUUID();
  const seq = globalSequence.next();
  const qty = parseFloat(newQuantity ?? existing.quantity);
  const price = newPrice ?? existing.price;
  const bookOrder: BookOrder = {
    id: orderId,
    userId: req.userId!,
    symbol: existing.symbol,
    side: existing.side as "buy" | "sell",
    type: existing.type as BookOrder["type"],
    price: price ? parseFloat(price).toFixed(18) : "0",
    quantity: qty.toFixed(18),
    remainingQty: qty.toFixed(18),
    executedQty: "0",
    avgPrice: "0",
    timeInForce: (existing.timeInForce ?? "GTC") as BookOrder["timeInForce"],
    postOnly: existing.postOnly ?? false,
    reduceOnly: existing.reduceOnly ?? false,
    sequenceId: seq,
    timestamp: Date.now(),
  };

  const [newDbOrder] = await db.insert(ordersTable).values({
    id: orderId, userId: req.userId!,
    symbol: existing.symbol, side: existing.side,
    type: existing.type as any, status: "open",
    quantity: qty.toFixed(18),
    price: price ? parseFloat(price).toFixed(18) : null,
    timeInForce: existing.timeInForce as any,
    postOnly: existing.postOnly, reduceOnly: existing.reduceOnly,
    sequenceId: seq,
  }).returning();

  const result = await matchingEngine.processOrder(bookOrder, market);
  const [freshOrder] = await db.select().from(ordersTable).where(eq(ordersTable.id, orderId)).limit(1);

  res.json({
    cancelledOrderId: existing.id,
    order: formatOrder(freshOrder ?? newDbOrder!),
    matchResult: { status: result.status, filledQty: result.filledQty, remainingQty: result.remainingQty },
  });
});

// DELETE /api/v1/order/:orderId
router.delete("/:orderId", async (req: AuthRequest, res: Response): Promise<void> => {
  const [order] = await db.select().from(ordersTable)
    .where(and(eq(ordersTable.id, req.params.orderId), eq(ordersTable.userId, req.userId!)))
    .limit(1);

  if (!order) { res.status(404).json({ error: "Not found" }); return; }
  if (!["open", "partially_filled"].includes(order.status)) {
    res.status(400).json({ error: "Cannot cancel", message: "Order is not cancellable" });
    return;
  }

  const market = marketRegistry.get(order.symbol);
  if (!market) { res.status(400).json({ error: "Market not found" }); return; }

  // Remove from order book
  const book = orderBookRegistry.get(order.symbol);
  if (book) book.removeOrder(order.id);

  // Release locked balance
  const remaining = parseFloat(order.quantity) - parseFloat(order.executedQty ?? "0");

  const orderAsBookOrder: BookOrder = {
    id: order.id, userId: order.userId, symbol: order.symbol,
    side: order.side as "buy" | "sell", type: order.type as BookOrder["type"],
    price: order.price ?? "0", quantity: order.quantity, remainingQty: remaining.toFixed(18),
    executedQty: order.executedQty ?? "0", avgPrice: order.avgPrice ?? "0",
    timeInForce: (order.timeInForce ?? "GTC") as BookOrder["timeInForce"],
    postOnly: order.postOnly ?? false, reduceOnly: order.reduceOnly ?? false,
    sequenceId: order.sequenceId ?? 0, timestamp: order.createdAt.getTime(),
  };

  await tradeEngine.releaseBalance(orderAsBookOrder, market, remaining);

  const [cancelled] = await db.update(ordersTable)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(eq(ordersTable.id, order.id))
    .returning();

  res.json(formatOrder(cancelled!));
});

// DELETE /api/v1/order/symbol/:symbol — cancel all open orders for a symbol
router.delete("/symbol/:symbol", async (req: AuthRequest, res: Response): Promise<void> => {
  const symbolUpper = req.params.symbol.toUpperCase();
  const market = marketRegistry.get(symbolUpper);
  const openOrders = await db.select().from(ordersTable)
    .where(and(
      eq(ordersTable.userId, req.userId!),
      eq(ordersTable.symbol, symbolUpper),
      inArray(ordersTable.status, ["open", "partially_filled"]),
    ));

  const book = orderBookRegistry.get(symbolUpper);
  let cancelled = 0;
  for (const order of openOrders) {
    if (book) book.removeOrder(order.id);
    const remaining = parseFloat(order.quantity) - parseFloat(order.executedQty ?? "0");
    if (market) {
      const orderAsBookOrder: BookOrder = {
        id: order.id, userId: order.userId, symbol: order.symbol,
        side: order.side as "buy" | "sell", type: order.type as BookOrder["type"],
        price: order.price ?? "0", quantity: order.quantity, remainingQty: remaining.toFixed(18),
        executedQty: order.executedQty ?? "0", avgPrice: order.avgPrice ?? "0",
        timeInForce: (order.timeInForce ?? "GTC") as BookOrder["timeInForce"],
        postOnly: order.postOnly ?? false, reduceOnly: order.reduceOnly ?? false,
        sequenceId: order.sequenceId ?? 0, timestamp: order.createdAt.getTime(),
      };
      await tradeEngine.releaseBalance(orderAsBookOrder, market, remaining);
    }
    await db.update(ordersTable).set({ status: "cancelled", updatedAt: new Date() })
      .where(eq(ordersTable.id, order.id));
    cancelled++;
  }

  res.json({ message: `Cancelled ${cancelled} orders`, count: cancelled });
});

// GET /api/v1/order/open
router.get("/open", async (req: AuthRequest, res: Response): Promise<void> => {
  const where: any[] = [eq(ordersTable.userId, req.userId!), inArray(ordersTable.status, ["open", "partially_filled"]), isNull(ordersTable.deletedAt)];
  if (req.query.symbol) where.push(eq(ordersTable.symbol, (req.query.symbol as string).toUpperCase()));
  const orders = await db.select().from(ordersTable).where(and(...where)).orderBy(desc(ordersTable.createdAt));
  res.json(orders.map(formatOrder));
});

// GET /api/v1/order/history
router.get("/history", async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = Math.min(parseInt(req.query.limit as string) || 20, 100);
  const offset = (page - 1) * limit;
  const where: any[] = [eq(ordersTable.userId, req.userId!), isNull(ordersTable.deletedAt)];
  if (req.query.symbol) where.push(eq(ordersTable.symbol, (req.query.symbol as string).toUpperCase()));
  if (req.query.side) where.push(eq(ordersTable.side, req.query.side as any));
  if (req.query.status) where.push(eq(ordersTable.status, req.query.status as any));
  const orders = await db.select().from(ordersTable).where(and(...where)).orderBy(desc(ordersTable.createdAt)).limit(limit).offset(offset);
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(ordersTable).where(and(...where));
  res.json({ data: orders.map(formatOrder), total: count, page, limit });
});

// GET /api/v1/order/:orderId
router.get("/:orderId", async (req: AuthRequest, res: Response): Promise<void> => {
  const [order] = await db.select().from(ordersTable)
    .where(and(eq(ordersTable.id, req.params.orderId), eq(ordersTable.userId, req.userId!)))
    .limit(1);
  if (!order) { res.status(404).json({ error: "Not found" }); return; }
  res.json(formatOrder(order));
});

export default router;

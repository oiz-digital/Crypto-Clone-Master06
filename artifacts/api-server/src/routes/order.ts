import { Router, Response } from "express";
import { db } from "@workspace/db";
import { ordersTable, walletsTable, tickersTable, tradingPairsTable, publicTradesTable, tradesTable } from "@workspace/db/schema";
import { eq, and, isNull, desc, sql, inArray } from "drizzle-orm";
import { AuthRequest, requireAuth } from "../middlewares/auth.middleware";

const router = Router();
router.use(requireAuth as any);

function formatOrder(o: typeof ordersTable.$inferSelect) {
  return {
    id: o.id, symbol: o.symbol, side: o.side, type: o.type, status: o.status,
    quantity: o.quantity, price: o.price, stopPrice: o.stopPrice,
    executedQty: o.executedQty, avgPrice: o.avgPrice, timeInForce: o.timeInForce,
    fee: o.fee, createdAt: o.createdAt, updatedAt: o.updatedAt,
  };
}

// POST /api/v1/order
router.post("/", async (req: AuthRequest, res: Response): Promise<void> => {
  const { symbol, side, type, quantity, price, stopPrice, timeInForce } = req.body;
  if (!symbol || !side || !type || !quantity) {
    res.status(400).json({ error: "Validation error", message: "symbol, side, type, quantity required" });
    return;
  }
  const symbolUpper = symbol.toUpperCase();
  const [pair] = await db.select().from(tradingPairsTable).where(and(eq(tradingPairsTable.symbol, symbolUpper), eq(tradingPairsTable.isActive, true))).limit(1);
  if (!pair) {
    res.status(400).json({ error: "Invalid pair", message: "Trading pair not found or inactive" });
    return;
  }
  if (type === "limit" && !price) {
    res.status(400).json({ error: "Validation error", message: "price required for limit orders" });
    return;
  }
  const qty = parseFloat(quantity);
  if (isNaN(qty) || qty <= 0) {
    res.status(400).json({ error: "Validation error", message: "Invalid quantity" });
    return;
  }

  // Check wallet balance
  const quoteCoin = pair.quoteCoin;
  const baseCoin = pair.baseCoin;
  const lockCoin = side === "buy" ? quoteCoin : baseCoin;
  const lockAmount = side === "buy" ? (price ? qty * parseFloat(price) : qty * 1000) : qty;

  const [wallet] = await db.select().from(walletsTable)
    .where(and(eq(walletsTable.userId, req.userId!), eq(walletsTable.coin, lockCoin), eq(walletsTable.walletType, "spot")))
    .limit(1);

  if (!wallet || parseFloat(wallet.available) < lockAmount) {
    res.status(400).json({ error: "Insufficient balance", message: `Insufficient ${lockCoin} balance` });
    return;
  }

  // Lock balance
  await db.update(walletsTable).set({
    available: (parseFloat(wallet.available) - lockAmount).toFixed(18),
    locked: (parseFloat(wallet.locked ?? "0") + lockAmount).toFixed(18),
    updatedAt: new Date(),
  }).where(eq(walletsTable.id, wallet.id));

  const [order] = await db.insert(ordersTable).values({
    userId: req.userId!,
    symbol: symbolUpper,
    side: side as "buy" | "sell",
    type: type as "limit" | "market" | "stop_limit",
    quantity: qty.toString(),
    price: price?.toString() ?? null,
    stopPrice: stopPrice?.toString() ?? null,
    timeInForce: (timeInForce ?? "GTC") as "GTC" | "IOC" | "FOK",
    status: "open",
  }).returning();

  // For market orders, simulate immediate fill
  if (type === "market") {
    const [ticker] = await db.select().from(tickersTable).where(eq(tickersTable.symbol, symbolUpper)).limit(1);
    const fillPrice = parseFloat(ticker?.lastPrice ?? price ?? "1");
    const fee = qty * fillPrice * parseFloat(pair.takerFee ?? "0.001");
    await db.update(ordersTable).set({
      status: "filled", executedQty: qty.toString(), avgPrice: fillPrice.toString(), fee: fee.toString(), updatedAt: new Date(),
    }).where(eq(ordersTable.id, order.id));

    // Release locked, credit received
    const receivedCoin = side === "buy" ? baseCoin : quoteCoin;
    const receivedAmount = side === "buy" ? qty : qty * fillPrice - fee;
    const [receivedWallet] = await db.select().from(walletsTable)
      .where(and(eq(walletsTable.userId, req.userId!), eq(walletsTable.coin, receivedCoin), eq(walletsTable.walletType, "spot"))).limit(1);
    if (receivedWallet) {
      await db.update(walletsTable).set({
        available: (parseFloat(receivedWallet.available) + receivedAmount).toFixed(18), updatedAt: new Date(),
      }).where(eq(walletsTable.id, receivedWallet.id));
    }
    await db.update(walletsTable).set({
      locked: Math.max(0, parseFloat(wallet.locked ?? "0") - lockAmount).toFixed(18), updatedAt: new Date(),
    }).where(eq(walletsTable.id, wallet.id));

    await db.insert(publicTradesTable).values({
      symbol: symbolUpper, price: fillPrice.toString(), quantity: qty.toString(), side, executedAt: new Date(),
    });

    const [updatedOrder] = await db.select().from(ordersTable).where(eq(ordersTable.id, order.id)).limit(1);
    res.status(201).json(formatOrder(updatedOrder));
    return;
  }

  res.status(201).json(formatOrder(order));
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
  const limit = parseInt(req.query.limit as string) || 20;
  const offset = (page - 1) * limit;
  const where: any[] = [eq(ordersTable.userId, req.userId!), isNull(ordersTable.deletedAt)];
  if (req.query.symbol) where.push(eq(ordersTable.symbol, (req.query.symbol as string).toUpperCase()));
  const orders = await db.select().from(ordersTable).where(and(...where)).orderBy(desc(ordersTable.createdAt)).limit(limit).offset(offset);
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(ordersTable).where(and(...where));
  res.json({ data: orders.map(formatOrder), total: count });
});

// GET /api/v1/order/:orderId
router.get("/:orderId", async (req: AuthRequest, res: Response): Promise<void> => {
  const [order] = await db.select().from(ordersTable)
    .where(and(eq(ordersTable.id, req.params.orderId), eq(ordersTable.userId, req.userId!))).limit(1);
  if (!order) { res.status(404).json({ error: "Not found" }); return; }
  res.json(formatOrder(order));
});

// DELETE /api/v1/order/:orderId
router.delete("/:orderId", async (req: AuthRequest, res: Response): Promise<void> => {
  const [order] = await db.select().from(ordersTable)
    .where(and(eq(ordersTable.id, req.params.orderId), eq(ordersTable.userId, req.userId!))).limit(1);
  if (!order) { res.status(404).json({ error: "Not found" }); return; }
  if (order.status !== "open" && order.status !== "partially_filled") {
    res.status(400).json({ error: "Cannot cancel", message: "Order cannot be cancelled in current status" });
    return;
  }
  // Unlock balance
  const pair = order.symbol.split(/(?=[A-Z]{3,4}$)/);
  const quoteCoin = pair[1] ?? "USDT";
  const baseCoin = pair[0] ?? order.symbol;
  const lockCoin = order.side === "buy" ? quoteCoin : baseCoin;
  const remaining = parseFloat(order.quantity) - parseFloat(order.executedQty ?? "0");
  const unlockAmount = order.side === "buy" ? remaining * parseFloat(order.price ?? "0") : remaining;
  const [wallet] = await db.select().from(walletsTable)
    .where(and(eq(walletsTable.userId, req.userId!), eq(walletsTable.coin, lockCoin), eq(walletsTable.walletType, "spot"))).limit(1);
  if (wallet && unlockAmount > 0) {
    await db.update(walletsTable).set({
      available: (parseFloat(wallet.available) + unlockAmount).toFixed(18),
      locked: Math.max(0, parseFloat(wallet.locked ?? "0") - unlockAmount).toFixed(18),
      updatedAt: new Date(),
    }).where(eq(walletsTable.id, wallet.id));
  }
  const [cancelled] = await db.update(ordersTable).set({ status: "cancelled", updatedAt: new Date() })
    .where(eq(ordersTable.id, order.id)).returning();
  res.json(formatOrder(cancelled));
});

export default router;

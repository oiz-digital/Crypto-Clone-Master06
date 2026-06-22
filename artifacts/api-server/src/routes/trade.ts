import { Router, Response } from "express";
import { db } from "@workspace/db";
import { tradesTable, ordersTable } from "@workspace/db/schema";
import { eq, and, desc, sql } from "drizzle-orm";
import { AuthRequest, requireAuth } from "../middlewares/auth.middleware";

const router = Router();
router.use(requireAuth as any);

// GET /api/v1/trade/history
router.get("/history", async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const offset = (page - 1) * limit;

  const where: any[] = [];
  // Get trades where user is maker or taker
  const trades = await db
    .select({
      trade: tradesTable,
      makerOrder: ordersTable,
    })
    .from(tradesTable)
    .leftJoin(ordersTable, eq(ordersTable.id, tradesTable.makerOrderId))
    .where(
      sql`(${tradesTable.makerUserId} = ${req.userId} OR ${tradesTable.takerUserId} = ${req.userId})`
    )
    .orderBy(desc(tradesTable.executedAt))
    .limit(limit)
    .offset(offset);

  if (req.query.symbol) {
    const sym = (req.query.symbol as string).toUpperCase();
    where.push(eq(tradesTable.symbol, sym));
  }

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(tradesTable)
    .where(sql`(${tradesTable.makerUserId} = ${req.userId} OR ${tradesTable.takerUserId} = ${req.userId})`);

  res.json({
    data: trades.map((t) => {
      const isMaker = t.trade.makerUserId === req.userId;
      return {
        id: t.trade.id,
        orderId: isMaker ? t.trade.makerOrderId : t.trade.takerOrderId,
        symbol: t.trade.symbol,
        side: isMaker ? "sell" : "buy",
        price: t.trade.price,
        quantity: t.trade.quantity,
        fee: isMaker ? t.trade.makerFee : t.trade.takerFee,
        feeCoin: t.trade.feeCoin,
        executedAt: t.trade.executedAt,
      };
    }),
    total: count,
  });
});

export default router;

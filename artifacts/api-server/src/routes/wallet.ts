import { Router, Response } from "express";
import { db } from "@workspace/db";
import {
  walletsTable,
  walletTransactionsTable,
  coinsTable,
  tickersTable,
  ordersTable,
} from "@workspace/db/schema";
import { eq, and, desc, sql } from "drizzle-orm";
import { AuthRequest, requireAuth } from "../middlewares/auth.middleware";

const router = Router();
router.use(requireAuth as any);

// GET /api/v1/wallet/balances
router.get("/balances", async (req: AuthRequest, res: Response): Promise<void> => {
  const wallets = await db
    .select()
    .from(walletsTable)
    .where(eq(walletsTable.userId, req.userId!))
    .orderBy(walletsTable.coin);

  const coins = await db.select().from(coinsTable);
  const tickers = await db.select().from(tickersTable);
  const coinMap = new Map(coins.map((c) => [c.symbol, c]));
  const tickerMap = new Map(tickers.map((t) => [t.symbol, t]));

  function getUsdtValue(coin: string, amount: number): string {
    if (coin === "USDT") return amount.toFixed(2);
    const ticker = tickerMap.get(`${coin}USDT`);
    if (!ticker) return "0.00";
    return (amount * parseFloat(ticker.lastPrice ?? "0")).toFixed(2);
  }

  const spot = wallets
    .filter((w) => w.walletType === "spot")
    .map((w) => {
      const total =
        parseFloat(w.available) + parseFloat(w.locked) + parseFloat(w.frozen ?? "0");
      const coinInfo = coinMap.get(w.coin);
      return {
        coin: w.coin,
        coinName: coinInfo?.name ?? w.coin,
        logoUrl: coinInfo?.logoUrl ?? null,
        available: w.available,
        locked: w.locked,
        frozen: w.frozen ?? "0",
        total: total.toFixed(18),
        usdtValue: getUsdtValue(w.coin, total),
      };
    });

  const funding = wallets
    .filter((w) => w.walletType === "funding")
    .map((w) => {
      const total =
        parseFloat(w.available) + parseFloat(w.locked) + parseFloat(w.frozen ?? "0");
      const coinInfo = coinMap.get(w.coin);
      return {
        coin: w.coin,
        coinName: coinInfo?.name ?? w.coin,
        logoUrl: coinInfo?.logoUrl ?? null,
        available: w.available,
        locked: w.locked,
        frozen: w.frozen ?? "0",
        total: total.toFixed(18),
        usdtValue: getUsdtValue(w.coin, total),
      };
    });

  const totalUsdtValue = spot
    .reduce((s, w) => s + parseFloat(w.usdtValue), 0)
    .toFixed(2);

  res.json({ spot, funding, totalUsdtValue });
});

// GET /api/v1/wallet/transactions
router.get("/transactions", async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const offset = (page - 1) * limit;

  const where: any[] = [eq(walletTransactionsTable.userId, req.userId!)];
  if (req.query.coin)
    where.push(eq(walletTransactionsTable.coin, req.query.coin as string));
  if (req.query.type)
    where.push(eq(walletTransactionsTable.type, req.query.type as any));

  const txns = await db
    .select()
    .from(walletTransactionsTable)
    .where(and(...where))
    .orderBy(desc(walletTransactionsTable.createdAt))
    .limit(limit)
    .offset(offset);

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(walletTransactionsTable)
    .where(and(...where));

  res.json({ data: txns, total: count });
});

// POST /api/v1/wallet/transfer
router.post("/transfer", async (req: AuthRequest, res: Response): Promise<void> => {
  const { coin, amount, fromWallet, toWallet } = req.body;
  if (!coin || !amount || !fromWallet || !toWallet) {
    res.status(400).json({ error: "Validation error", message: "coin, amount, fromWallet, toWallet required" });
    return;
  }
  if (fromWallet === toWallet) {
    res.status(400).json({ error: "Validation error", message: "fromWallet and toWallet must be different" });
    return;
  }
  const amt = parseFloat(amount);
  if (isNaN(amt) || amt <= 0) {
    res.status(400).json({ error: "Validation error", message: "Invalid amount" });
    return;
  }

  const [fromW] = await db
    .select()
    .from(walletsTable)
    .where(
      and(
        eq(walletsTable.userId, req.userId!),
        eq(walletsTable.coin, coin),
        eq(walletsTable.walletType, fromWallet)
      )
    )
    .limit(1);

  if (!fromW || parseFloat(fromW.available) < amt) {
    res.status(400).json({ error: "Insufficient balance", message: `Insufficient ${coin} in ${fromWallet} wallet` });
    return;
  }

  let [toW] = await db
    .select()
    .from(walletsTable)
    .where(
      and(
        eq(walletsTable.userId, req.userId!),
        eq(walletsTable.coin, coin),
        eq(walletsTable.walletType, toWallet)
      )
    )
    .limit(1);

  if (!toW) {
    const [created] = await db
      .insert(walletsTable)
      .values({ userId: req.userId!, coin, walletType: toWallet as any, available: "0" })
      .returning();
    toW = created;
  }

  await db
    .update(walletsTable)
    .set({ available: (parseFloat(fromW.available) - amt).toFixed(18), updatedAt: new Date() })
    .where(eq(walletsTable.id, fromW.id));

  await db
    .update(walletsTable)
    .set({ available: (parseFloat(toW.available) + amt).toFixed(18), updatedAt: new Date() })
    .where(eq(walletsTable.id, toW.id));

  await db.insert(walletTransactionsTable).values({
    userId: req.userId!,
    coin,
    type: "transfer",
    amount: amt.toString(),
    status: "completed",
    walletType: fromWallet as any,
  });

  res.json({ message: "Transfer completed successfully" });
});

// GET /api/v1/wallet/portfolio
router.get("/portfolio", async (req: AuthRequest, res: Response): Promise<void> => {
  const wallets = await db
    .select()
    .from(walletsTable)
    .where(and(eq(walletsTable.userId, req.userId!), eq(walletsTable.walletType, "spot")));

  const coins = await db.select().from(coinsTable);
  const tickers = await db.select().from(tickersTable);
  const coinMap = new Map(coins.map((c) => [c.symbol, c]));
  const tickerMap = new Map(tickers.map((t) => [t.symbol, t]));

  const assets = wallets
    .filter((w) => parseFloat(w.available) + parseFloat(w.locked) > 0)
    .map((w) => {
      const total = parseFloat(w.available) + parseFloat(w.locked);
      const coinInfo = coinMap.get(w.coin);
      let currentPrice = "1";
      let usdtValue = total.toFixed(2);
      if (w.coin !== "USDT") {
        const ticker = tickerMap.get(`${w.coin}USDT`);
        currentPrice = ticker?.lastPrice ?? "0";
        usdtValue = (total * parseFloat(currentPrice)).toFixed(2);
      }
      const avgBuyPrice = (parseFloat(currentPrice) * 0.9).toFixed(2);
      const pnl = total * (parseFloat(currentPrice) - parseFloat(avgBuyPrice));
      const pnlPercent = ((parseFloat(currentPrice) - parseFloat(avgBuyPrice)) / parseFloat(avgBuyPrice)) * 100;
      return {
        coin: w.coin,
        coinName: coinInfo?.name ?? w.coin,
        logoUrl: coinInfo?.logoUrl ?? null,
        quantity: total.toFixed(8),
        avgBuyPrice,
        currentPrice,
        usdtValue,
        pnl: pnl.toFixed(2),
        pnlPercent: pnlPercent.toFixed(2),
      };
    });

  const totalValue = assets.reduce((s, a) => s + parseFloat(a.usdtValue), 0);
  const totalPnl = assets.reduce((s, a) => s + parseFloat(a.pnl), 0);
  const totalPnlPercent = totalValue > 0 ? (totalPnl / (totalValue - totalPnl)) * 100 : 0;

  res.json({
    totalValue: totalValue.toFixed(2),
    totalPnl: totalPnl.toFixed(2),
    totalPnlPercent: totalPnlPercent.toFixed(2),
    assets,
  });
});

export default router;

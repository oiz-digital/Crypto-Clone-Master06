import { Router, Response } from "express";
import { db } from "@workspace/db";
import {
  usersTable, ordersTable, tradesTable, coinsTable, tradingPairsTable,
  tickersTable, exchangeSettingsTable, auditLogsTable, walletsTable,
} from "@workspace/db/schema";
import { eq, desc, sql, ilike, and, or } from "drizzle-orm";
import { AuthRequest, requireAdmin } from "../middlewares/auth.middleware";

const router = Router();
router.use(requireAdmin as any);

// GET /api/v1/admin/dashboard
router.get("/dashboard", async (_req: AuthRequest, res: Response): Promise<void> => {
  const [{ totalUsers }] = await db.select({ totalUsers: sql<number>`count(*)::int` }).from(usersTable);
  const [{ activeUsers }] = await db.select({ activeUsers: sql<number>`count(*)::int` }).from(usersTable).where(eq(usersTable.status, "active"));
  const [{ newUsersToday }] = await db.select({ newUsersToday: sql<number>`count(*)::int` })
    .from(usersTable).where(sql`created_at >= now() - interval '1 day'`);
  const [{ openOrders }] = await db.select({ openOrders: sql<number>`count(*)::int` }).from(ordersTable).where(eq(ordersTable.status, "open"));
  const [{ totalTrades }] = await db.select({ totalTrades: sql<number>`count(*)::int` }).from(tradesTable);
  const [{ totalPairs }] = await db.select({ totalPairs: sql<number>`count(*)::int` }).from(tradingPairsTable);
  const tickers = await db.select().from(tickersTable);
  const totalVolume24h = tickers.reduce((s, t) => s + parseFloat(t.quoteVolume ?? "0"), 0).toFixed(2);
  const totalRevenue24h = (parseFloat(totalVolume24h) * 0.001).toFixed(2);
  const recentActivity = await db.select().from(auditLogsTable).orderBy(desc(auditLogsTable.createdAt)).limit(10);
  res.json({
    totalUsers, activeUsers, newUsersToday, totalVolume24h, totalRevenue24h,
    openOrders, totalTrades, totalPairs,
    recentActivity: recentActivity.map(a => ({
      id: a.id, userId: a.userId, userEmail: null, action: a.action, entity: a.entity,
      entityId: a.entityId, meta: a.meta ? JSON.parse(a.meta) : null, ipAddress: a.ipAddress, createdAt: a.createdAt,
    })),
  });
});

// GET /api/v1/admin/users
router.get("/users", async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const offset = (page - 1) * limit;
  const search = req.query.search as string;
  const status = req.query.status as string;

  const where: any[] = [];
  if (search) {
    where.push(or(ilike(usersTable.email, `%${search}%`), ilike(usersTable.firstName, `%${search}%`), ilike(usersTable.lastName, `%${search}%`)));
  }
  if (status) where.push(eq(usersTable.status, status as any));

  const query = where.length > 0 ? and(...where) : undefined;
  const users = await db.select().from(usersTable).where(query).orderBy(desc(usersTable.createdAt)).limit(limit).offset(offset);
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(usersTable).where(query);

  res.json({
    data: users.map(u => ({
      id: u.id, email: u.email, firstName: u.firstName, lastName: u.lastName,
      role: u.role, status: u.status, kycStatus: u.kycStatus, totalVolume: "0", createdAt: u.createdAt,
    })),
    total: count,
  });
});

// GET /api/v1/admin/users/:userId
router.get("/users/:userId", async (req: AuthRequest, res: Response): Promise<void> => {
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, req.params.userId)).limit(1);
  if (!user) { res.status(404).json({ error: "Not found" }); return; }
  const [{ totalTrades }] = await db.select({ totalTrades: sql<number>`count(*)::int` }).from(ordersTable)
    .where(eq(ordersTable.userId, user.id));
  res.json({
    id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName,
    phone: user.phone, role: user.role, status: user.status, kycStatus: user.kycStatus,
    twoFactorEnabled: user.twoFactorEnabled, totalVolume: "0", totalTrades, createdAt: user.createdAt,
  });
});

// PATCH /api/v1/admin/users/:userId
router.patch("/users/:userId", async (req: AuthRequest, res: Response): Promise<void> => {
  const { status, role, kycStatus } = req.body;
  const updates: Record<string, any> = { updatedAt: new Date() };
  if (status) updates.status = status;
  if (role) updates.role = role;
  if (kycStatus) updates.kycStatus = kycStatus;
  const [updated] = await db.update(usersTable).set(updates).where(eq(usersTable.id, req.params.userId)).returning();
  if (!updated) { res.status(404).json({ error: "Not found" }); return; }
  res.json({
    id: updated.id, email: updated.email, firstName: updated.firstName, lastName: updated.lastName,
    phone: updated.phone, role: updated.role, status: updated.status, kycStatus: updated.kycStatus,
    twoFactorEnabled: updated.twoFactorEnabled, totalVolume: "0", totalTrades: 0, createdAt: updated.createdAt,
  });
});

// GET /api/v1/admin/orders
router.get("/orders", async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const offset = (page - 1) * limit;
  const where: any[] = [];
  if (req.query.symbol) where.push(eq(ordersTable.symbol, (req.query.symbol as string).toUpperCase()));
  if (req.query.status) where.push(eq(ordersTable.status, req.query.status as any));
  const query = where.length > 0 ? and(...where) : undefined;
  const orders = await db.select().from(ordersTable).where(query).orderBy(desc(ordersTable.createdAt)).limit(limit).offset(offset);
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(ordersTable).where(query);
  res.json({
    data: orders.map(o => ({
      id: o.id, symbol: o.symbol, side: o.side, type: o.type, status: o.status,
      quantity: o.quantity, price: o.price, stopPrice: o.stopPrice, executedQty: o.executedQty,
      avgPrice: o.avgPrice, timeInForce: o.timeInForce, fee: o.fee, createdAt: o.createdAt, updatedAt: o.updatedAt,
    })),
    total: count,
  });
});

// GET /api/v1/admin/trades
router.get("/trades", async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const offset = (page - 1) * limit;
  const where: any[] = [];
  if (req.query.symbol) where.push(eq(tradesTable.symbol, (req.query.symbol as string).toUpperCase()));
  const query = where.length > 0 ? and(...where) : undefined;
  const trades = await db.select().from(tradesTable).where(query).orderBy(desc(tradesTable.executedAt)).limit(limit).offset(offset);
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(tradesTable).where(query);
  res.json({
    data: trades.map(t => ({
      id: t.id, orderId: t.makerOrderId, symbol: t.symbol, side: "buy",
      price: t.price, quantity: t.quantity, fee: t.takerFee, feeCoin: t.feeCoin, executedAt: t.executedAt,
    })),
    total: count,
  });
});

// GET /api/v1/admin/coins
router.get("/coins", async (_req: AuthRequest, res: Response): Promise<void> => {
  const coins = await db.select().from(coinsTable).orderBy(coinsTable.symbol);
  res.json(coins);
});

// POST /api/v1/admin/coins
router.post("/coins", async (req: AuthRequest, res: Response): Promise<void> => {
  const { symbol, name, logoUrl, isBase, isQuote, minWithdrawal, withdrawalFee } = req.body;
  if (!symbol || !name) { res.status(400).json({ error: "Validation error", message: "symbol and name required" }); return; }
  const [coin] = await db.insert(coinsTable).values({
    symbol: symbol.toUpperCase(), name, logoUrl, isBase: isBase ?? true, isQuote: isQuote ?? false,
    minWithdrawal: minWithdrawal ?? "0.001", withdrawalFee: withdrawalFee ?? "0",
  }).returning();
  res.status(201).json(coin);
});

// GET /api/v1/admin/pairs
router.get("/pairs", async (_req: AuthRequest, res: Response): Promise<void> => {
  const pairs = await db.select().from(tradingPairsTable).orderBy(tradingPairsTable.symbol);
  res.json(pairs);
});

// POST /api/v1/admin/pairs
router.post("/pairs", async (req: AuthRequest, res: Response): Promise<void> => {
  const { baseCoin, quoteCoin, minOrderSize, maxOrderSize, tickSize, stepSize, takerFee, makerFee } = req.body;
  if (!baseCoin || !quoteCoin) { res.status(400).json({ error: "Validation error", message: "baseCoin and quoteCoin required" }); return; }
  const symbol = `${baseCoin.toUpperCase()}${quoteCoin.toUpperCase()}`;
  const [pair] = await db.insert(tradingPairsTable).values({
    symbol, baseCoin: baseCoin.toUpperCase(), quoteCoin: quoteCoin.toUpperCase(),
    minOrderSize: minOrderSize ?? "0.001", maxOrderSize: maxOrderSize ?? "1000000",
    tickSize: tickSize ?? "0.01", stepSize: stepSize ?? "0.001",
    takerFee: takerFee ?? "0.001", makerFee: makerFee ?? "0.001",
  }).returning();
  await db.insert(tickersTable).values({ symbol, lastPrice: "0", priceChange: "0", priceChangePercent: "0", highPrice: "0", lowPrice: "0", volume: "0", quoteVolume: "0", bidPrice: "0", askPrice: "0", openPrice: "0", closePrice: "0" }).onConflictDoNothing();
  res.status(201).json(pair);
});

// GET /api/v1/admin/analytics
router.get("/analytics", async (req: AuthRequest, res: Response): Promise<void> => {
  const days = 7;
  const revenueChart = [];
  const volumeChart = [];
  const userGrowth = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date();
    date.setDate(date.getDate() - i);
    const dateStr = date.toISOString().split("T")[0];
    const vol = (Math.random() * 5000000 + 1000000).toFixed(2);
    revenueChart.push({ date: dateStr, value: (parseFloat(vol) * 0.001).toFixed(2) });
    volumeChart.push({ date: dateStr, value: vol });
    userGrowth.push({ date: dateStr, value: Math.floor(Math.random() * 50 + 5).toString() });
  }
  const pairs = await db.select().from(tradingPairsTable).limit(5);
  const topPairs = pairs.map(p => ({
    symbol: p.symbol,
    volume: (Math.random() * 2000000).toFixed(2),
    trades: Math.floor(Math.random() * 5000),
    fees: (Math.random() * 2000).toFixed(2),
  }));
  res.json({ revenueChart, volumeChart, userGrowth, topPairs });
});

// GET /api/v1/admin/settings
router.get("/settings", async (_req: AuthRequest, res: Response): Promise<void> => {
  let [settings] = await db.select().from(exchangeSettingsTable).limit(1);
  if (!settings) {
    [settings] = await db.insert(exchangeSettingsTable).values({}).returning();
  }
  res.json({
    exchangeName: settings.exchangeName, logoUrl: settings.logoUrl,
    maintenanceMode: settings.maintenanceMode, registrationEnabled: settings.registrationEnabled,
    tradingEnabled: settings.tradingEnabled, defaultMakerFee: settings.defaultMakerFee,
    defaultTakerFee: settings.defaultTakerFee, supportEmail: settings.supportEmail,
    referralEnabled: settings.referralEnabled, referralRewardPercent: settings.referralRewardPercent,
  });
});

// PATCH /api/v1/admin/settings
router.patch("/settings", async (req: AuthRequest, res: Response): Promise<void> => {
  let [existing] = await db.select().from(exchangeSettingsTable).limit(1);
  const updates: Record<string, any> = { updatedAt: new Date() };
  const fields = ["exchangeName", "logoUrl", "maintenanceMode", "registrationEnabled", "tradingEnabled", "defaultMakerFee", "defaultTakerFee", "supportEmail", "referralEnabled", "referralRewardPercent"];
  for (const f of fields) if (req.body[f] !== undefined) updates[f.replace(/([A-Z])/g, "_$1").toLowerCase()] = req.body[f];
  if (!existing) {
    [existing] = await db.insert(exchangeSettingsTable).values({}).returning();
  }
  const [updated] = await db.update(exchangeSettingsTable).set(updates).where(eq(exchangeSettingsTable.id, existing.id)).returning();
  res.json({
    exchangeName: updated.exchangeName, logoUrl: updated.logoUrl,
    maintenanceMode: updated.maintenanceMode, registrationEnabled: updated.registrationEnabled,
    tradingEnabled: updated.tradingEnabled, defaultMakerFee: updated.defaultMakerFee,
    defaultTakerFee: updated.defaultTakerFee, supportEmail: updated.supportEmail,
    referralEnabled: updated.referralEnabled, referralRewardPercent: updated.referralRewardPercent,
  });
});

// GET /api/v1/admin/audit-logs
router.get("/audit-logs", async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 50;
  const offset = (page - 1) * limit;
  const where: any[] = [];
  if (req.query.action) where.push(eq(auditLogsTable.action, req.query.action as string));
  const query = where.length > 0 ? and(...where) : undefined;
  const logs = await db.select().from(auditLogsTable).where(query).orderBy(desc(auditLogsTable.createdAt)).limit(limit).offset(offset);
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(auditLogsTable).where(query);
  res.json({
    data: logs.map(l => ({
      id: l.id, userId: l.userId, userEmail: null, action: l.action, entity: l.entity,
      entityId: l.entityId, meta: l.meta ? JSON.parse(l.meta) : null, ipAddress: l.ipAddress, createdAt: l.createdAt,
    })),
    total: count,
  });
});

export default router;

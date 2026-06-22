import { Router, Response } from "express";
import { db } from "@workspace/db";
import {
  usersTable, ordersTable, tradesTable, coinsTable, tradingPairsTable,
  tickersTable, exchangeSettingsTable, auditLogsTable, walletsTable,
  sessionsTable, devicesTable, loginHistoryTable, securityEventsTable,
  refreshTokensTable,
} from "@workspace/db/schema";
import { eq, desc, sql, ilike, and, or, gte } from "drizzle-orm";
import { AuthRequest, requireAdmin } from "../middlewares/auth.middleware";
import { hashPassword, terminateAllSessions } from "../lib/auth";
import { invalidateSmtpCache } from "../lib/email";
import { invalidatePolicyCache } from "../lib/password-policy";

const router = Router();
router.use(requireAdmin as any);

async function logAudit(params: { userId?: string; action: string; entity: string; entityId?: string; meta?: object; ip?: string; ua?: string }) {
  try {
    await db.insert(auditLogsTable).values({
      userId: params.userId,
      action: params.action,
      entity: params.entity,
      entityId: params.entityId as any,
      meta: params.meta ? JSON.stringify(params.meta) : undefined,
      ipAddress: params.ip,
      userAgent: params.ua?.slice(0, 512),
      severity: "info",
    });
  } catch { /* non-critical */ }
}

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

  const [{ activeSessions }] = await db.select({ activeSessions: sql<number>`count(*)::int` }).from(sessionsTable).where(eq(sessionsTable.isActive, true));
  const [{ pendingKyc }] = await db.select({ pendingKyc: sql<number>`count(*)::int` }).from(usersTable).where(eq(usersTable.kycStatus, "pending"));

  res.json({
    totalUsers, activeUsers, newUsersToday, totalVolume24h, totalRevenue24h,
    openOrders, totalTrades, totalPairs, activeSessions, pendingKyc,
    recentActivity: recentActivity.map(a => ({
      id: a.id, userId: a.userId, action: a.action, entity: a.entity,
      entityId: a.entityId, meta: a.meta ? JSON.parse(a.meta) : null,
      ipAddress: a.ipAddress, severity: a.severity, createdAt: a.createdAt,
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
  const kycStatus = req.query.kycStatus as string;
  const role = req.query.role as string;

  const where: any[] = [];
  if (search) where.push(or(ilike(usersTable.email, `%${search}%`), ilike(usersTable.firstName, `%${search}%`), ilike(usersTable.lastName, `%${search}%`), ilike(usersTable.username, `%${search}%`)));
  if (status) where.push(eq(usersTable.status, status as any));
  if (kycStatus) where.push(eq(usersTable.kycStatus, kycStatus as any));
  if (role) where.push(eq(usersTable.role, role as any));

  const query = where.length > 0 ? and(...where) : undefined;
  const users = await db.select().from(usersTable).where(query).orderBy(desc(usersTable.createdAt)).limit(limit).offset(offset);
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(usersTable).where(query);

  res.json({
    data: users.map(u => ({
      id: u.id, email: u.email, firstName: u.firstName, lastName: u.lastName, username: u.username,
      phone: u.phone, role: u.role, status: u.status, kycStatus: u.kycStatus, kycLevel: u.kycLevel,
      emailVerified: u.emailVerified, phoneVerified: u.phoneVerified, twoFactorEnabled: u.twoFactorEnabled,
      lastLoginAt: u.lastLoginAt, createdAt: u.createdAt,
    })),
    total: count,
  });
});

// GET /api/v1/admin/users/:userId
router.get("/users/:userId", async (req: AuthRequest, res: Response): Promise<void> => {
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, req.params.userId)).limit(1);
  if (!user) { res.status(404).json({ error: "Not found" }); return; }
  const [{ totalOrders }] = await db.select({ totalOrders: sql<number>`count(*)::int` }).from(ordersTable).where(eq(ordersTable.userId, user.id));
  const [{ activeSessions }] = await db.select({ activeSessions: sql<number>`count(*)::int` }).from(sessionsTable).where(and(eq(sessionsTable.userId, user.id), eq(sessionsTable.isActive, true)));
  const wallets = await db.select().from(walletsTable).where(eq(walletsTable.userId, user.id));
  res.json({
    id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName,
    username: user.username, phone: user.phone, role: user.role, status: user.status,
    kycStatus: user.kycStatus, kycLevel: user.kycLevel,
    twoFactorEnabled: user.twoFactorEnabled, emailVerified: user.emailVerified, phoneVerified: user.phoneVerified,
    country: user.country, timezone: user.timezone, language: user.language,
    lastLoginAt: user.lastLoginAt, lastPasswordChangedAt: user.lastPasswordChangedAt,
    failedLoginAttempts: user.failedLoginAttempts, lockedUntil: user.lockedUntil,
    totalOrders, activeSessions,
    wallets: wallets.map(w => ({ coin: w.coin, available: w.available, locked: w.locked, walletType: w.walletType })),
    createdAt: user.createdAt,
  });
});

// PATCH /api/v1/admin/users/:userId
router.patch("/users/:userId", async (req: AuthRequest, res: Response): Promise<void> => {
  const { status, role, kycStatus, kycLevel } = req.body;
  const updates: Record<string, any> = { updatedAt: new Date() };
  if (status) updates.status = status;
  if (role) updates.role = role;
  if (kycStatus) updates.kycStatus = kycStatus;
  if (kycLevel) updates.kycLevel = kycLevel;
  const [updated] = await db.update(usersTable).set(updates).where(eq(usersTable.id, req.params.userId)).returning();
  if (!updated) { res.status(404).json({ error: "Not found" }); return; }
  await logAudit({ userId: req.userId, action: "user_update", entity: "user", entityId: req.params.userId, meta: { status, role, kycStatus }, ip: req.ip ?? undefined });
  res.json({ id: updated.id, email: updated.email, status: updated.status, role: updated.role, kycStatus: updated.kycStatus });
});

// POST /api/v1/admin/users/:userId/unlock
router.post("/users/:userId/unlock", async (req: AuthRequest, res: Response): Promise<void> => {
  await db.update(usersTable).set({
    failedLoginAttempts: 0, lockedUntil: null, updatedAt: new Date(),
  }).where(eq(usersTable.id, req.params.userId));
  await logAudit({ userId: req.userId, action: "user_unlock", entity: "user", entityId: req.params.userId, ip: req.ip ?? undefined });
  res.json({ message: "Account unlocked" });
});

// POST /api/v1/admin/users/:userId/reset-password
router.post("/users/:userId/reset-password", async (req: AuthRequest, res: Response): Promise<void> => {
  const { newPassword } = req.body;
  if (!newPassword || newPassword.length < 8) {
    res.status(400).json({ error: "Validation error", message: "newPassword must be at least 8 characters" }); return;
  }
  const passwordHash = await hashPassword(newPassword);
  await db.update(usersTable).set({
    passwordHash, lastPasswordChangedAt: new Date(),
    failedLoginAttempts: 0, lockedUntil: null, updatedAt: new Date(),
  }).where(eq(usersTable.id, req.params.userId));
  await terminateAllSessions(req.params.userId);
  await logAudit({ userId: req.userId, action: "admin_reset_password", entity: "user", entityId: req.params.userId, ip: req.ip ?? undefined });
  res.json({ message: "Password reset. All sessions terminated." });
});

// POST /api/v1/admin/users/:userId/terminate-sessions
router.post("/users/:userId/terminate-sessions", async (req: AuthRequest, res: Response): Promise<void> => {
  await terminateAllSessions(req.params.userId);
  await logAudit({ userId: req.userId, action: "admin_terminate_sessions", entity: "user", entityId: req.params.userId, ip: req.ip ?? undefined });
  res.json({ message: "All sessions terminated" });
});

// GET /api/v1/admin/users/:userId/sessions
router.get("/users/:userId/sessions", async (req: AuthRequest, res: Response): Promise<void> => {
  const sessions = await db.select().from(sessionsTable)
    .where(eq(sessionsTable.userId, req.params.userId))
    .orderBy(desc(sessionsTable.lastActivityAt));
  res.json(sessions.map(s => ({
    id: s.id, device: s.device, browser: s.browser, os: s.os,
    ipAddress: s.ipAddress, country: s.country, isActive: s.isActive,
    lastActivityAt: s.lastActivityAt, createdAt: s.createdAt,
  })));
});

// GET /api/v1/admin/users/:userId/devices
router.get("/users/:userId/devices", async (req: AuthRequest, res: Response): Promise<void> => {
  const devices = await db.select().from(devicesTable)
    .where(eq(devicesTable.userId, req.params.userId))
    .orderBy(desc(devicesTable.lastSeenAt));
  res.json(devices);
});

// GET /api/v1/admin/users/:userId/login-history
router.get("/users/:userId/login-history", async (req: AuthRequest, res: Response): Promise<void> => {
  const history = await db.select().from(loginHistoryTable)
    .where(eq(loginHistoryTable.userId, req.params.userId))
    .orderBy(desc(loginHistoryTable.createdAt)).limit(50);
  res.json(history);
});

// GET /api/v1/admin/users/:userId/security-events
router.get("/users/:userId/security-events", async (req: AuthRequest, res: Response): Promise<void> => {
  const events = await db.select().from(securityEventsTable)
    .where(eq(securityEventsTable.userId, req.params.userId))
    .orderBy(desc(securityEventsTable.createdAt)).limit(50);
  res.json(events);
});

// POST /api/v1/admin/users/:userId/reset-2fa
router.post("/users/:userId/reset-2fa", async (req: AuthRequest, res: Response): Promise<void> => {
  await db.update(usersTable).set({
    twoFactorEnabled: false, twoFactorSecret: null, twoFactorRecoveryCodes: null, updatedAt: new Date(),
  }).where(eq(usersTable.id, req.params.userId));
  await logAudit({ userId: req.userId, action: "admin_reset_2fa", entity: "user", entityId: req.params.userId, ip: req.ip ?? undefined });
  res.json({ message: "2FA reset" });
});

// GET /api/v1/admin/security/sessions
router.get("/security/sessions", async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const offset = (page - 1) * limit;
  const activeOnly = req.query.active === "true";

  const where = activeOnly ? eq(sessionsTable.isActive, true) : undefined;
  const sessions = await db.select({
    session: sessionsTable,
    userEmail: usersTable.email,
    userName: sql<string>`concat(${usersTable.firstName}, ' ', ${usersTable.lastName})`,
  }).from(sessionsTable)
    .leftJoin(usersTable, eq(sessionsTable.userId, usersTable.id))
    .where(where)
    .orderBy(desc(sessionsTable.lastActivityAt))
    .limit(limit).offset(offset);

  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(sessionsTable).where(where);

  res.json({
    data: sessions.map(s => ({
      id: s.session.id, userId: s.session.userId,
      email: s.userEmail, name: s.userName,
      device: s.session.device, browser: s.session.browser, os: s.session.os,
      ipAddress: s.session.ipAddress, country: s.session.country,
      isActive: s.session.isActive,
      lastActivityAt: s.session.lastActivityAt, createdAt: s.session.createdAt,
    })),
    total: count,
  });
});

// GET /api/v1/admin/security/login-history
router.get("/security/login-history", async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const offset = (page - 1) * limit;
  const suspicious = req.query.suspicious === "true";
  const failed = req.query.failed === "true";

  const where: any[] = [];
  if (suspicious) where.push(eq(loginHistoryTable.isSuspicious, true));
  if (failed) where.push(eq(loginHistoryTable.success, false));
  const query = where.length > 0 ? and(...where) : undefined;

  const history = await db.select({
    h: loginHistoryTable,
    userEmail: usersTable.email,
  }).from(loginHistoryTable)
    .leftJoin(usersTable, eq(loginHistoryTable.userId, usersTable.id))
    .where(query)
    .orderBy(desc(loginHistoryTable.createdAt)).limit(limit).offset(offset);

  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(loginHistoryTable).where(query);

  res.json({
    data: history.map(h => ({
      id: h.h.id, userId: h.h.userId, email: h.userEmail,
      eventType: h.h.eventType, success: h.h.success, failureReason: h.h.failureReason,
      device: h.h.device, browser: h.h.browser, os: h.h.os,
      ipAddress: h.h.ipAddress, country: h.h.country,
      riskScore: h.h.riskScore, isSuspicious: h.h.isSuspicious,
      isNewDevice: h.h.isNewDevice, isNewIp: h.h.isNewIp,
      createdAt: h.h.createdAt,
    })),
    total: count,
  });
});

// GET /api/v1/admin/security/events
router.get("/security/events", async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const offset = (page - 1) * limit;
  const severity = req.query.severity as string;
  const eventType = req.query.eventType as string;

  const where: any[] = [];
  if (severity) where.push(eq(securityEventsTable.severity, severity));
  if (eventType) where.push(eq(securityEventsTable.eventType, eventType));
  const query = where.length > 0 ? and(...where) : undefined;

  const events = await db.select({
    e: securityEventsTable,
    userEmail: usersTable.email,
  }).from(securityEventsTable)
    .leftJoin(usersTable, eq(securityEventsTable.userId, usersTable.id))
    .where(query)
    .orderBy(desc(securityEventsTable.createdAt)).limit(limit).offset(offset);

  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(securityEventsTable).where(query);

  res.json({
    data: events.map(e => ({
      id: e.e.id, userId: e.e.userId, email: e.userEmail,
      eventType: e.e.eventType, description: e.e.description,
      ipAddress: e.e.ipAddress, severity: e.e.severity,
      metadata: e.e.metadata, createdAt: e.e.createdAt,
    })),
    total: count,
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
      quantity: o.quantity, price: o.price, stopPrice: o.stopPrice,
      executedQty: o.executedQty, avgPrice: o.avgPrice, timeInForce: o.timeInForce,
      fee: o.fee, createdAt: o.createdAt, updatedAt: o.updatedAt,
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
  await db.insert(tickersTable).values({
    symbol, lastPrice: "0", priceChange: "0", priceChangePercent: "0",
    highPrice: "0", lowPrice: "0", volume: "0", quoteVolume: "0",
    bidPrice: "0", askPrice: "0", openPrice: "0", closePrice: "0",
  }).onConflictDoNothing();
  res.status(201).json(pair);
});

// GET /api/v1/admin/analytics
router.get("/analytics", async (_req: AuthRequest, res: Response): Promise<void> => {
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
  if (!settings) { [settings] = await db.insert(exchangeSettingsTable).values({}).returning(); }
  res.json({
    exchangeName: settings.exchangeName, logoUrl: settings.logoUrl,
    maintenanceMode: settings.maintenanceMode, registrationEnabled: settings.registrationEnabled,
    tradingEnabled: settings.tradingEnabled, kycEnabled: settings.kycEnabled,
    defaultMakerFee: settings.defaultMakerFee, defaultTakerFee: settings.defaultTakerFee,
    supportEmail: settings.supportEmail, referralEnabled: settings.referralEnabled,
    referralRewardPercent: settings.referralRewardPercent,
    smtpConfig: settings.smtpConfig ? {
      host: (settings.smtpConfig as any).host,
      port: (settings.smtpConfig as any).port,
      secure: (settings.smtpConfig as any).secure,
      user: (settings.smtpConfig as any).user,
      fromName: (settings.smtpConfig as any).fromName,
      fromEmail: (settings.smtpConfig as any).fromEmail,
    } : null,
    passwordPolicy: settings.passwordPolicy,
    otpConfig: settings.otpConfig ? {
      ...(settings.otpConfig as any),
      smsApiKey: undefined,
    } : null,
    rateLimitConfig: settings.rateLimitConfig,
    sessionConfig: settings.sessionConfig,
  });
});

// PATCH /api/v1/admin/settings
router.patch("/settings", async (req: AuthRequest, res: Response): Promise<void> => {
  let [existing] = await db.select().from(exchangeSettingsTable).limit(1);
  if (!existing) { [existing] = await db.insert(exchangeSettingsTable).values({}).returning(); }

  const updates: Record<string, any> = { updatedAt: new Date() };
  const simpleFields = ["exchangeName", "logoUrl", "maintenanceMode", "registrationEnabled", "tradingEnabled", "kycEnabled", "defaultMakerFee", "defaultTakerFee", "supportEmail", "referralEnabled", "referralRewardPercent"];

  for (const f of simpleFields) {
    if (req.body[f] !== undefined) {
      const dbField = f.replace(/([A-Z])/g, "_$1").toLowerCase();
      updates[dbField] = req.body[f];
    }
  }

  if (req.body.smtpConfig !== undefined) {
    updates.smtp_config = req.body.smtpConfig;
    invalidateSmtpCache();
  }
  if (req.body.passwordPolicy !== undefined) {
    updates.password_policy = { ...(existing.passwordPolicy as any), ...req.body.passwordPolicy };
    invalidatePolicyCache();
  }
  if (req.body.otpConfig !== undefined) {
    updates.otp_config = { ...(existing.otpConfig as any), ...req.body.otpConfig };
  }
  if (req.body.rateLimitConfig !== undefined) {
    updates.rate_limit_config = { ...(existing.rateLimitConfig as any), ...req.body.rateLimitConfig };
  }
  if (req.body.sessionConfig !== undefined) {
    updates.session_config = { ...(existing.sessionConfig as any), ...req.body.sessionConfig };
  }

  await db.update(exchangeSettingsTable).set(updates).where(eq(exchangeSettingsTable.id, existing.id));
  await logAudit({ userId: req.userId, action: "settings_update", entity: "exchange_settings", ip: req.ip ?? undefined });

  res.json({ message: "Settings updated" });
});

// GET /api/v1/admin/audit-logs
router.get("/audit-logs", async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 50;
  const offset = (page - 1) * limit;
  const where: any[] = [];
  if (req.query.action) where.push(eq(auditLogsTable.action, req.query.action as string));
  if (req.query.entity) where.push(eq(auditLogsTable.entity, req.query.entity as string));
  const query = where.length > 0 ? and(...where) : undefined;
  const logs = await db.select().from(auditLogsTable).where(query).orderBy(desc(auditLogsTable.createdAt)).limit(limit).offset(offset);
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(auditLogsTable).where(query);
  res.json({
    data: logs.map(l => ({
      id: l.id, userId: l.userId, userEmail: l.userEmail, action: l.action, entity: l.entity,
      entityId: l.entityId, meta: l.meta ? JSON.parse(l.meta) : null,
      ipAddress: l.ipAddress, severity: l.severity, createdAt: l.createdAt,
    })),
    total: count,
  });
});

export default router;

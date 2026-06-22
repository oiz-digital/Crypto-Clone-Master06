/**
 * Admin: Main Routes
 * Dashboard, user management, security, orders, trades, settings (all sections), audit logs.
 */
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
import { settingsCache } from "../lib/settings-cache";

const router = Router();
router.use(requireAdmin as any);

async function logAudit(params: {
  userId?: string; action: string; entity: string; entityId?: string;
  before?: object; after?: object; meta?: object; ip?: string; ua?: string;
}) {
  try {
    await db.insert(auditLogsTable).values({
      userId: params.userId,
      action: params.action, entity: params.entity,
      entityId: params.entityId as any,
      before: params.before as any, after: params.after as any,
      meta: params.meta ? JSON.stringify(params.meta) : undefined,
      ipAddress: params.ip, userAgent: params.ua?.slice(0, 512), severity: "info",
    });
  } catch { /* non-critical */ }
}

// ─── Dashboard ────────────────────────────────────────────────────────────────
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

// ─── Users ────────────────────────────────────────────────────────────────────
router.get("/users", async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const offset = (page - 1) * limit;
  const { search, status, kycStatus, role } = req.query as Record<string, string>;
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

router.patch("/users/:userId", async (req: AuthRequest, res: Response): Promise<void> => {
  const [existing] = await db.select().from(usersTable).where(eq(usersTable.id, req.params.userId)).limit(1);
  if (!existing) { res.status(404).json({ error: "Not found" }); return; }
  const { status, role, kycStatus, kycLevel } = req.body;
  const updates: Record<string, any> = { updatedAt: new Date() };
  if (status) updates.status = status;
  if (role) updates.role = role;
  if (kycStatus) updates.kycStatus = kycStatus;
  if (kycLevel) updates.kycLevel = kycLevel;
  const [updated] = await db.update(usersTable).set(updates).where(eq(usersTable.id, req.params.userId)).returning();
  await logAudit({ userId: req.userId, action: "user_update", entity: "user", entityId: req.params.userId, before: existing as any, after: updated as any, ip: req.ip ?? undefined });
  res.json({ id: updated!.id, email: updated!.email, status: updated!.status, role: updated!.role, kycStatus: updated!.kycStatus });
});

router.post("/users/:userId/unlock", async (req: AuthRequest, res: Response): Promise<void> => {
  await db.update(usersTable).set({ failedLoginAttempts: 0, lockedUntil: null, updatedAt: new Date() }).where(eq(usersTable.id, req.params.userId));
  await logAudit({ userId: req.userId, action: "user_unlock", entity: "user", entityId: req.params.userId, ip: req.ip ?? undefined });
  res.json({ message: "Account unlocked" });
});

router.post("/users/:userId/reset-password", async (req: AuthRequest, res: Response): Promise<void> => {
  const { newPassword } = req.body;
  if (!newPassword || newPassword.length < 8) { res.status(400).json({ error: "newPassword must be at least 8 characters" }); return; }
  const passwordHash = await hashPassword(newPassword);
  await db.update(usersTable).set({ passwordHash, lastPasswordChangedAt: new Date(), failedLoginAttempts: 0, lockedUntil: null, updatedAt: new Date() }).where(eq(usersTable.id, req.params.userId));
  await terminateAllSessions(req.params.userId);
  await logAudit({ userId: req.userId, action: "admin_reset_password", entity: "user", entityId: req.params.userId, ip: req.ip ?? undefined });
  res.json({ message: "Password reset. All sessions terminated." });
});

router.post("/users/:userId/terminate-sessions", async (req: AuthRequest, res: Response): Promise<void> => {
  await terminateAllSessions(req.params.userId);
  await logAudit({ userId: req.userId, action: "admin_terminate_sessions", entity: "user", entityId: req.params.userId, ip: req.ip ?? undefined });
  res.json({ message: "All sessions terminated" });
});

router.get("/users/:userId/sessions", async (req: AuthRequest, res: Response): Promise<void> => {
  const sessions = await db.select().from(sessionsTable).where(eq(sessionsTable.userId, req.params.userId)).orderBy(desc(sessionsTable.lastActivityAt));
  res.json(sessions.map(s => ({ id: s.id, device: s.device, browser: s.browser, os: s.os, ipAddress: s.ipAddress, country: s.country, isActive: s.isActive, lastActivityAt: s.lastActivityAt, createdAt: s.createdAt })));
});

router.get("/users/:userId/devices", async (req: AuthRequest, res: Response): Promise<void> => {
  const devices = await db.select().from(devicesTable).where(eq(devicesTable.userId, req.params.userId)).orderBy(desc(devicesTable.lastSeenAt));
  res.json(devices);
});

router.get("/users/:userId/login-history", async (req: AuthRequest, res: Response): Promise<void> => {
  const history = await db.select().from(loginHistoryTable).where(eq(loginHistoryTable.userId, req.params.userId)).orderBy(desc(loginHistoryTable.createdAt)).limit(50);
  res.json(history);
});

router.get("/users/:userId/security-events", async (req: AuthRequest, res: Response): Promise<void> => {
  const events = await db.select().from(securityEventsTable).where(eq(securityEventsTable.userId, req.params.userId)).orderBy(desc(securityEventsTable.createdAt)).limit(50);
  res.json(events);
});

router.post("/users/:userId/reset-2fa", async (req: AuthRequest, res: Response): Promise<void> => {
  await db.update(usersTable).set({ twoFactorEnabled: false, twoFactorSecret: null, twoFactorRecoveryCodes: null, updatedAt: new Date() }).where(eq(usersTable.id, req.params.userId));
  await logAudit({ userId: req.userId, action: "admin_reset_2fa", entity: "user", entityId: req.params.userId, ip: req.ip ?? undefined });
  res.json({ message: "2FA reset" });
});

// ─── Security ─────────────────────────────────────────────────────────────────
router.get("/security/sessions", async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const offset = (page - 1) * limit;
  const activeOnly = req.query.active === "true";
  const where = activeOnly ? eq(sessionsTable.isActive, true) : undefined;
  const sessions = await db.select({ session: sessionsTable, userEmail: usersTable.email, userName: sql<string>`concat(${usersTable.firstName}, ' ', ${usersTable.lastName})` })
    .from(sessionsTable).leftJoin(usersTable, eq(sessionsTable.userId, usersTable.id)).where(where).orderBy(desc(sessionsTable.lastActivityAt)).limit(limit).offset(offset);
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(sessionsTable).where(where);
  res.json({ data: sessions.map(s => ({ id: s.session.id, userId: s.session.userId, email: s.userEmail, name: s.userName, device: s.session.device, browser: s.session.browser, os: s.session.os, ipAddress: s.session.ipAddress, country: s.session.country, isActive: s.session.isActive, lastActivityAt: s.session.lastActivityAt, createdAt: s.session.createdAt })), total: count });
});

router.get("/security/login-history", async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const offset = (page - 1) * limit;
  const where: any[] = [];
  if (req.query.suspicious === "true") where.push(eq(loginHistoryTable.isSuspicious, true));
  if (req.query.failed === "true") where.push(eq(loginHistoryTable.success, false));
  const query = where.length > 0 ? and(...where) : undefined;
  const history = await db.select({ h: loginHistoryTable, userEmail: usersTable.email }).from(loginHistoryTable).leftJoin(usersTable, eq(loginHistoryTable.userId, usersTable.id)).where(query).orderBy(desc(loginHistoryTable.createdAt)).limit(limit).offset(offset);
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(loginHistoryTable).where(query);
  res.json({ data: history.map(h => ({ id: h.h.id, userId: h.h.userId, email: h.userEmail, eventType: h.h.eventType, success: h.h.success, failureReason: h.h.failureReason, device: h.h.device, browser: h.h.browser, os: h.h.os, ipAddress: h.h.ipAddress, country: h.h.country, riskScore: h.h.riskScore, isSuspicious: h.h.isSuspicious, isNewDevice: h.h.isNewDevice, isNewIp: h.h.isNewIp, createdAt: h.h.createdAt })), total: count });
});

router.get("/security/events", async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const offset = (page - 1) * limit;
  const where: any[] = [];
  if (req.query.severity) where.push(eq(securityEventsTable.severity, req.query.severity as string));
  if (req.query.eventType) where.push(eq(securityEventsTable.eventType, req.query.eventType as string));
  const query = where.length > 0 ? and(...where) : undefined;
  const events = await db.select({ e: securityEventsTable, userEmail: usersTable.email }).from(securityEventsTable).leftJoin(usersTable, eq(securityEventsTable.userId, usersTable.id)).where(query).orderBy(desc(securityEventsTable.createdAt)).limit(limit).offset(offset);
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(securityEventsTable).where(query);
  res.json({ data: events.map(e => ({ id: e.e.id, userId: e.e.userId, email: e.userEmail, eventType: e.e.eventType, description: e.e.description, ipAddress: e.e.ipAddress, severity: e.e.severity, metadata: e.e.metadata, createdAt: e.e.createdAt })), total: count });
});

// ─── Orders & Trades ──────────────────────────────────────────────────────────
router.get("/orders", async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const offset = (page - 1) * limit;
  const where: any[] = [];
  if (req.query.symbol) where.push(eq(ordersTable.symbol, (req.query.symbol as string).toUpperCase()));
  if (req.query.status) where.push(eq(ordersTable.status, req.query.status as any));
  if (req.query.userId) where.push(eq(ordersTable.userId, req.query.userId as string));
  const query = where.length > 0 ? and(...where) : undefined;
  const orders = await db.select().from(ordersTable).where(query).orderBy(desc(ordersTable.createdAt)).limit(limit).offset(offset);
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(ordersTable).where(query);
  res.json({ data: orders.map(o => ({ id: o.id, userId: o.userId, symbol: o.symbol, side: o.side, type: o.type, status: o.status, quantity: o.quantity, price: o.price, stopPrice: o.stopPrice, executedQty: o.executedQty, avgPrice: o.avgPrice, timeInForce: o.timeInForce, fee: o.fee, createdAt: o.createdAt, updatedAt: o.updatedAt })), total: count });
});

router.get("/trades", async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const offset = (page - 1) * limit;
  const where: any[] = [];
  if (req.query.symbol) where.push(eq(tradesTable.symbol, (req.query.symbol as string).toUpperCase()));
  const query = where.length > 0 ? and(...where) : undefined;
  const trades = await db.select().from(tradesTable).where(query).orderBy(desc(tradesTable.executedAt)).limit(limit).offset(offset);
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(tradesTable).where(query);
  res.json({ data: trades.map(t => ({ id: t.id, symbol: t.symbol, price: t.price, quantity: t.quantity, makerFee: t.makerFee, takerFee: t.takerFee, feeCoin: t.feeCoin, executedAt: t.executedAt })), total: count });
});

// ─── Coins & Pairs (lightweight list — full management in admin-market) ────────
router.get("/coins", async (_req, res: Response): Promise<void> => {
  res.json(await db.select().from(coinsTable).orderBy(coinsTable.symbol));
});

router.post("/coins", async (req: AuthRequest, res: Response): Promise<void> => {
  const { symbol, name, logoUrl, isBase = true, isQuote = false, minWithdrawal = "0.001", withdrawalFee = "0" } = req.body;
  if (!symbol || !name) { res.status(400).json({ error: "symbol and name required" }); return; }
  const [coin] = await db.insert(coinsTable).values({ symbol: symbol.toUpperCase(), name, logoUrl, isBase, isQuote, minWithdrawal, withdrawalFee }).returning();
  res.status(201).json(coin);
});

router.get("/pairs", async (_req, res: Response): Promise<void> => {
  res.json(await db.select().from(tradingPairsTable).orderBy(tradingPairsTable.symbol));
});

router.post("/pairs", async (req: AuthRequest, res: Response): Promise<void> => {
  const { baseCoin, quoteCoin, minOrderSize, maxOrderSize, tickSize, stepSize, takerFee, makerFee } = req.body;
  if (!baseCoin || !quoteCoin) { res.status(400).json({ error: "baseCoin and quoteCoin required" }); return; }
  const symbol = `${baseCoin.toUpperCase()}${quoteCoin.toUpperCase()}`;
  const [pair] = await db.insert(tradingPairsTable).values({ symbol, baseCoin: baseCoin.toUpperCase(), quoteCoin: quoteCoin.toUpperCase(), minOrderSize: minOrderSize ?? "0.001", maxOrderSize: maxOrderSize ?? "1000000", tickSize: tickSize ?? "0.01", stepSize: stepSize ?? "0.001", takerFee: takerFee ?? "0.001", makerFee: makerFee ?? "0.001" }).returning();
  await db.insert(tickersTable).values({ symbol, lastPrice: "0", priceChange: "0", priceChangePercent: "0", highPrice: "0", lowPrice: "0", volume: "0", quoteVolume: "0", bidPrice: "0", askPrice: "0", openPrice: "0", closePrice: "0" }).onConflictDoNothing();
  res.status(201).json(pair);
});

// ─── Analytics ────────────────────────────────────────────────────────────────
router.get("/analytics", async (_req, res: Response): Promise<void> => {
  const days = 7;
  const revenueChart: any[] = [], volumeChart: any[] = [], userGrowth: any[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(); date.setDate(date.getDate() - i);
    const dateStr = date.toISOString().split("T")[0];
    const dayStart = new Date(date); dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(date); dayEnd.setHours(23, 59, 59, 999);
    const [{ vol }] = await db.select({ vol: sql<string>`coalesce(sum(cast(quantity as numeric) * cast(price as numeric)), 0)::text` }).from(tradesTable).where(and(gte(tradesTable.executedAt, dayStart)));
    const [{ newUsers }] = await db.select({ newUsers: sql<number>`count(*)::int` }).from(usersTable).where(gte(usersTable.createdAt, dayStart));
    const volNum = parseFloat(vol ?? "0");
    revenueChart.push({ date: dateStr, value: (volNum * 0.001).toFixed(2) });
    volumeChart.push({ date: dateStr, value: volNum.toFixed(2) });
    userGrowth.push({ date: dateStr, value: String(newUsers) });
  }
  const pairs = await db.select().from(tradingPairsTable).limit(10);
  const topPairs = pairs.map(p => ({ symbol: p.symbol, volume: "0.00", trades: 0, fees: "0.00" }));
  res.json({ revenueChart, volumeChart, userGrowth, topPairs });
});

// ─── Settings (Full — all sections) ──────────────────────────────────────────

// GET /api/v1/admin/settings
router.get("/settings", async (_req: AuthRequest, res: Response): Promise<void> => {
  const settings = await settingsCache.get();
  res.json({
    // Branding
    exchangeName: settings.exchangeName,
    logoUrl: settings.logoUrl,
    faviconUrl: settings.faviconUrl,
    theme: settings.theme,
    supportEmail: settings.supportEmail,
    // Feature flags
    maintenanceMode: settings.maintenanceMode,
    registrationEnabled: settings.registrationEnabled,
    loginEnabled: settings.loginEnabled,
    tradingEnabled: settings.tradingEnabled,
    depositEnabled: settings.depositEnabled,
    withdrawalEnabled: settings.withdrawalEnabled,
    kycEnabled: settings.kycEnabled,
    referralEnabled: settings.referralEnabled,
    earnEnabled: settings.earnEnabled,
    aiTradingEnabled: settings.aiTradingEnabled,
    futuresEnabled: settings.futuresEnabled,
    marginEnabled: settings.marginEnabled,
    copyTradingEnabled: settings.copyTradingEnabled,
    // Config sections
    matchingConfig: settings.matchingConfig,
    feeConfig: settings.feeConfig,
    walletConfig: settings.walletConfig,
    riskConfig: settings.riskConfig,
    wsConfig: settings.wsConfig,
    apiConfig: settings.apiConfig,
    passwordPolicy: settings.passwordPolicy,
    otpConfig: settings.otpConfig ? { ...(settings.otpConfig as any), smsApiKey: undefined } : null,
    rateLimitConfig: settings.rateLimitConfig,
    sessionConfig: settings.sessionConfig,
    smsConfig: settings.smsConfig ? { ...(settings.smsConfig as any), apiKey: undefined } : null,
    smtpConfig: settings.smtpConfig ? {
      host: (settings.smtpConfig as any).host,
      port: (settings.smtpConfig as any).port,
      secure: (settings.smtpConfig as any).secure,
      user: (settings.smtpConfig as any).user,
      fromName: (settings.smtpConfig as any).fromName,
      fromEmail: (settings.smtpConfig as any).fromEmail,
    } : null,
    updatedAt: settings.updatedAt,
  });
});

// PATCH /api/v1/admin/settings — partial update of any section
router.patch("/settings", async (req: AuthRequest, res: Response): Promise<void> => {
  const existing = await settingsCache.get();
  const updates: Record<string, any> = { updatedAt: new Date() };

  // Scalar / boolean flags
  const directFields = [
    "exchangeName", "logoUrl", "faviconUrl", "theme", "supportEmail",
    "maintenanceMode", "registrationEnabled", "loginEnabled", "tradingEnabled",
    "depositEnabled", "withdrawalEnabled", "kycEnabled", "referralEnabled",
    "earnEnabled", "aiTradingEnabled", "futuresEnabled", "marginEnabled", "copyTradingEnabled",
    "defaultMakerFee", "defaultTakerFee", "referralRewardPercent",
  ] as const;

  for (const field of directFields) {
    if (req.body[field] !== undefined) updates[field] = req.body[field];
  }

  // JSON config sections — merge with existing
  const jsonSections: Array<[string, string, (() => void)?]> = [
    ["matchingConfig", "matchingConfig"],
    ["feeConfig", "feeConfig"],
    ["walletConfig", "walletConfig"],
    ["riskConfig", "riskConfig"],
    ["wsConfig", "wsConfig"],
    ["apiConfig", "apiConfig"],
    ["smsConfig", "smsConfig"],
    ["smtpConfig", "smtpConfig", () => invalidateSmtpCache()],
    ["passwordPolicy", "passwordPolicy", () => invalidatePolicyCache()],
    ["otpConfig", "otpConfig"],
    ["rateLimitConfig", "rateLimitConfig"],
    ["sessionConfig", "sessionConfig"],
  ];

  for (const [bodyKey, dbKey, sideEffect] of jsonSections) {
    if (req.body[bodyKey] !== undefined) {
      const current = (existing as any)[dbKey] ?? {};
      updates[dbKey] = typeof current === "object" && !Array.isArray(current)
        ? { ...current, ...req.body[bodyKey] }
        : req.body[bodyKey];
      sideEffect?.();
    }
  }

  await db.update(exchangeSettingsTable).set(updates).where(eq(exchangeSettingsTable.id, existing.id));
  settingsCache.invalidate();

  await logAudit({
    userId: req.userId, action: "settings_update", entity: "exchange_settings",
    meta: { sections: Object.keys(req.body) }, ip: req.ip ?? undefined,
  });

  res.json({ message: "Settings updated", sections: Object.keys(req.body) });
});

// POST /api/v1/admin/settings/test-smtp — send test email
router.post("/settings/test-smtp", async (req: AuthRequest, res: Response): Promise<void> => {
  const { to } = req.body;
  if (!to) { res.status(400).json({ error: "to email is required" }); return; }
  try {
    const { sendTestEmail } = await import("../lib/email");
    const result = await sendTestEmail({
      to,
      subject: "Zebvix Exchange — SMTP Test",
      html: `<h2>SMTP Test</h2><p>This is a test email sent from your Zebvix Exchange admin panel.</p><p><small>Sent at ${new Date().toISOString()}</small></p>`,
    });
    await logAudit({ userId: req.userId, action: "smtp_test", entity: "exchange_settings", meta: { to }, ip: req.ip ?? undefined });
    res.json({ message: "Test email sent", accepted: (result as any).accepted ?? [] });
  } catch (err) {
    res.status(500).json({ error: "SMTP test failed", message: (err as Error).message });
  }
});

// POST /api/v1/admin/settings/test-sms — send test SMS
router.post("/settings/test-sms", async (req: AuthRequest, res: Response): Promise<void> => {
  const { to } = req.body;
  if (!to) { res.status(400).json({ error: "to phone number is required" }); return; }
  const settings = await settingsCache.get();
  const smsConfig = settings.smsConfig as any;
  if (!smsConfig?.enabled || !smsConfig?.apiUrl) {
    res.status(400).json({ error: "SMS not configured or disabled" }); return;
  }
  try {
    const body = JSON.stringify({ to, message: "Zebvix Exchange SMS test", apiKey: smsConfig.apiKey, senderId: smsConfig.senderId });
    const response = await fetch(smsConfig.apiUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body });
    const data = await response.json();
    await logAudit({ userId: req.userId, action: "sms_test", entity: "exchange_settings", meta: { to }, ip: req.ip ?? undefined });
    res.json({ message: "SMS request sent", response: data });
  } catch (err) {
    res.status(500).json({ error: "SMS test failed", message: (err as Error).message });
  }
});

// ─── Audit Logs ───────────────────────────────────────────────────────────────
router.get("/audit-logs", async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = Math.min(parseInt(req.query.limit as string) || 50, 200);
  const offset = (page - 1) * limit;
  const where: any[] = [];
  if (req.query.action) where.push(eq(auditLogsTable.action, req.query.action as string));
  if (req.query.entity) where.push(eq(auditLogsTable.entity, req.query.entity as string));
  if (req.query.userId) where.push(eq(auditLogsTable.userId, req.query.userId as string));
  const query = where.length > 0 ? and(...where) : undefined;
  const logs = await db.select().from(auditLogsTable).where(query).orderBy(desc(auditLogsTable.createdAt)).limit(limit).offset(offset);
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(auditLogsTable).where(query);
  res.json({
    data: logs.map(l => ({
      id: l.id, userId: l.userId, userEmail: l.userEmail, action: l.action, entity: l.entity,
      entityId: l.entityId, before: l.before, after: l.after,
      meta: l.meta ? JSON.parse(l.meta) : null, ipAddress: l.ipAddress,
      severity: l.severity, createdAt: l.createdAt,
    })),
    total: count,
  });
});

export default router;

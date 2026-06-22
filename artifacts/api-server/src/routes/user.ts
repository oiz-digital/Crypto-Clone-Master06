import { Router, Response } from "express";
import { db } from "@workspace/db";
import {
  usersTable, apiKeysTable, notificationsTable, loginHistoryTable,
  sessionsTable, securityEventsTable, devicesTable, kycTable,
} from "@workspace/db/schema";
import { eq, and, isNull, desc, sql } from "drizzle-orm";
import { AuthRequest, requireAuth } from "../middlewares/auth.middleware";
import { hashPassword, verifyPassword, getUserById, computeSecurityScore, computeRiskScore } from "../lib/auth";
import { validatePassword, checkPasswordHistory, savePasswordHistory } from "../lib/password-policy";
import { sendSecurityAlert } from "../lib/email";
import crypto from "crypto";

const router = Router();
router.use(requireAuth as any);

function formatUser(user: typeof usersTable.$inferSelect) {
  return {
    id: user.id, email: user.email, username: user.username,
    firstName: user.firstName, lastName: user.lastName,
    phone: user.phone, role: user.role, status: user.status,
    kycStatus: user.kycStatus, kycLevel: user.kycLevel,
    twoFactorEnabled: user.twoFactorEnabled,
    referralCode: user.referralCode, avatarUrl: user.avatarUrl,
    emailVerified: user.emailVerified, phoneVerified: user.phoneVerified,
    country: user.country, timezone: user.timezone, language: user.language,
    currency: user.currency, dateFormat: user.dateFormat,
    loginAlerts: user.loginAlerts, withdrawalConfirmation: user.withdrawalConfirmation,
    lastLoginAt: user.lastLoginAt, lastPasswordChangedAt: user.lastPasswordChangedAt,
    createdAt: user.createdAt,
  };
}

// GET /api/v1/user/me
router.get("/me", async (req: AuthRequest, res: Response): Promise<void> => {
  const user = await getUserById(req.userId!);
  if (!user) { res.status(404).json({ error: "Not found" }); return; }
  res.json(formatUser(user));
});

// PATCH /api/v1/user/profile
router.patch("/profile", async (req: AuthRequest, res: Response): Promise<void> => {
  const { firstName, lastName, phone, avatarUrl, username, country, timezone, language, currency, dateFormat } = req.body;
  const updates: Partial<typeof usersTable.$inferInsert> = { updatedAt: new Date() };
  if (firstName !== undefined) updates.firstName = firstName;
  if (lastName !== undefined) updates.lastName = lastName;
  if (phone !== undefined) updates.phone = phone;
  if (avatarUrl !== undefined) updates.avatarUrl = avatarUrl;
  if (country !== undefined) updates.country = country;
  if (timezone !== undefined) updates.timezone = timezone;
  if (language !== undefined) updates.language = language;
  if (currency !== undefined) updates.currency = currency;
  if (dateFormat !== undefined) updates.dateFormat = dateFormat;

  if (username !== undefined) {
    const [existingUsername] = await db.select().from(usersTable)
      .where(and(eq(usersTable.username, username.toLowerCase()), ...([eq(usersTable.id, req.userId!)] as any))).limit(1);
    updates.username = username.toLowerCase();
  }

  const [updated] = await db.update(usersTable).set(updates).where(eq(usersTable.id, req.userId!)).returning();
  res.json(formatUser(updated));
});

// PATCH /api/v1/user/preferences
router.patch("/preferences", async (req: AuthRequest, res: Response): Promise<void> => {
  const { loginAlerts, withdrawalConfirmation, language, timezone, currency, dateFormat } = req.body;
  const updates: Partial<typeof usersTable.$inferInsert> = { updatedAt: new Date() };
  if (loginAlerts !== undefined) updates.loginAlerts = loginAlerts;
  if (withdrawalConfirmation !== undefined) updates.withdrawalConfirmation = withdrawalConfirmation;
  if (language !== undefined) updates.language = language;
  if (timezone !== undefined) updates.timezone = timezone;
  if (currency !== undefined) updates.currency = currency;
  if (dateFormat !== undefined) updates.dateFormat = dateFormat;
  const [updated] = await db.update(usersTable).set(updates).where(eq(usersTable.id, req.userId!)).returning();
  res.json({ message: "Preferences updated", preferences: {
    loginAlerts: updated.loginAlerts,
    withdrawalConfirmation: updated.withdrawalConfirmation,
    language: updated.language,
    timezone: updated.timezone,
    currency: updated.currency,
    dateFormat: updated.dateFormat,
  }});
});

// GET /api/v1/user/security
router.get("/security", async (req: AuthRequest, res: Response): Promise<void> => {
  const user = await getUserById(req.userId!);
  if (!user) { res.status(404).json({ error: "Not found" }); return; }
  const securityScore = computeSecurityScore(user);
  const riskScore = computeRiskScore({ failedAttempts: user.failedLoginAttempts ?? 0 });
  res.json({
    twoFactorEnabled: user.twoFactorEnabled,
    emailVerified: user.emailVerified,
    phoneVerified: user.phoneVerified,
    securityScore,
    riskScore,
    lastLoginAt: user.lastLoginAt,
    lastPasswordChangedAt: user.lastPasswordChangedAt,
    loginAlerts: user.loginAlerts,
    withdrawalConfirmation: user.withdrawalConfirmation,
  });
});

// GET /api/v1/user/security-center
router.get("/security-center", async (req: AuthRequest, res: Response): Promise<void> => {
  const user = await getUserById(req.userId!);
  if (!user) { res.status(404).json({ error: "Not found" }); return; }

  const securityScore = computeSecurityScore(user);
  const riskScore = computeRiskScore({ failedAttempts: user.failedLoginAttempts ?? 0 });

  const [sessionCount] = await db.select({ count: sql<number>`count(*)::int` })
    .from(sessionsTable)
    .where(and(eq(sessionsTable.userId, req.userId!), eq(sessionsTable.isActive, true)));

  const activeSessions = await db.select().from(sessionsTable)
    .where(and(eq(sessionsTable.userId, req.userId!), eq(sessionsTable.isActive, true)))
    .orderBy(desc(sessionsTable.lastActivityAt))
    .limit(5);

  const recentEvents = await db.select().from(securityEventsTable)
    .where(eq(securityEventsTable.userId, req.userId!))
    .orderBy(desc(securityEventsTable.createdAt))
    .limit(10);

  const [apiKeyCount] = await db.select({ count: sql<number>`count(*)::int` })
    .from(apiKeysTable)
    .where(and(eq(apiKeysTable.userId, req.userId!), isNull(apiKeysTable.deletedAt)));

  const [deviceCount] = await db.select({ count: sql<number>`count(*)::int` })
    .from(devicesTable)
    .where(eq(devicesTable.userId, req.userId!));

  const [kycRecord] = await db.select({ status: kycTable.status, level: kycTable.level }).from(kycTable)
    .where(eq(kycTable.userId, req.userId!)).limit(1);

  res.json({
    securityScore,
    riskScore,
    user: {
      emailVerified: user.emailVerified,
      phoneVerified: user.phoneVerified,
      twoFactorEnabled: user.twoFactorEnabled,
      loginAlerts: user.loginAlerts,
      withdrawalConfirmation: user.withdrawalConfirmation,
      lastLoginAt: user.lastLoginAt,
      lastPasswordChangedAt: user.lastPasswordChangedAt,
    },
    sessions: {
      active: sessionCount?.count ?? 0,
      recent: activeSessions.map(s => ({
        id: s.id, device: s.device, browser: s.browser, os: s.os,
        ipAddress: s.ipAddress, country: s.country, city: s.city,
        lastActivityAt: s.lastActivityAt, createdAt: s.createdAt,
        isCurrent: s.id === req.sessionId,
      })),
    },
    apiKeys: { count: apiKeyCount?.count ?? 0 },
    devices: { count: deviceCount?.count ?? 0 },
    kyc: kycRecord ?? { status: "none", level: "none" },
    recentActivity: recentEvents.map(e => ({
      id: e.id, eventType: e.eventType, description: e.description,
      ipAddress: e.ipAddress, severity: e.severity, createdAt: e.createdAt,
    })),
  });
});

// POST /api/v1/user/change-password
router.post("/change-password", async (req: AuthRequest, res: Response): Promise<void> => {
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword) {
    res.status(400).json({ error: "Validation error", message: "currentPassword and newPassword required" }); return;
  }

  const user = await getUserById(req.userId!);
  if (!user) { res.status(404).json({ error: "Not found" }); return; }

  const validCurrent = await verifyPassword(currentPassword, user.passwordHash);
  if (!validCurrent) {
    res.status(400).json({ error: "Validation error", message: "Current password is incorrect" }); return;
  }

  const { valid, errors } = await validatePassword(newPassword);
  if (!valid) { res.status(400).json({ error: "Validation error", message: errors[0], errors }); return; }

  const isReused = !(await checkPasswordHistory(user.id, "", newPassword));
  if (isReused) {
    res.status(400).json({ error: "Validation error", message: "Cannot reuse a recent password. Please choose a different password." }); return;
  }

  const passwordHash = await hashPassword(newPassword);
  await db.update(usersTable).set({
    passwordHash, lastPasswordChangedAt: new Date(), updatedAt: new Date(),
  }).where(eq(usersTable.id, req.userId!));

  await savePasswordHistory(user.id, passwordHash);

  try {
    await db.insert(securityEventsTable).values({
      userId: req.userId, eventType: "password_changed",
      description: "Password changed by user", severity: "warn",
      ipAddress: req.ip ?? null, userAgent: req.headers["user-agent"]?.slice(0, 512) ?? null,
    });
  } catch { /* ignore */ }

  sendSecurityAlert(user.email, user.firstName, "Password Changed", "Your Zebvix account password has been changed successfully. If you did not make this change, please contact support immediately.").catch(() => {});

  res.json({ message: "Password changed successfully" });
});

// GET /api/v1/user/sessions
router.get("/sessions", async (req: AuthRequest, res: Response): Promise<void> => {
  const sessions = await db.select().from(sessionsTable)
    .where(and(eq(sessionsTable.userId, req.userId!), eq(sessionsTable.isActive, true)))
    .orderBy(desc(sessionsTable.lastActivityAt));
  res.json(sessions.map(s => ({
    id: s.id, device: s.device, browser: s.browser, os: s.os, platform: s.platform,
    ipAddress: s.ipAddress, country: s.country, city: s.city, timezone: s.timezone,
    lastActivityAt: s.lastActivityAt, createdAt: s.createdAt, isCurrent: s.id === req.sessionId,
  })));
});

// DELETE /api/v1/user/sessions/:sessionId
router.delete("/sessions/:sessionId", async (req: AuthRequest, res: Response): Promise<void> => {
  await db.update(sessionsTable)
    .set({ isActive: false, loggedOutAt: new Date() })
    .where(and(eq(sessionsTable.id, req.params.sessionId), eq(sessionsTable.userId, req.userId!)));
  res.json({ message: "Session terminated" });
});

// DELETE /api/v1/user/sessions
router.delete("/sessions", async (req: AuthRequest, res: Response): Promise<void> => {
  await db.update(sessionsTable)
    .set({ isActive: false, loggedOutAt: new Date() })
    .where(and(eq(sessionsTable.userId, req.userId!), eq(sessionsTable.isActive, true)));
  res.json({ message: "All sessions terminated" });
});

// GET /api/v1/user/devices
router.get("/devices", async (req: AuthRequest, res: Response): Promise<void> => {
  const devices = await db.select().from(devicesTable)
    .where(eq(devicesTable.userId, req.userId!))
    .orderBy(desc(devicesTable.lastSeenAt));
  res.json(devices.map(d => ({
    id: d.id, name: d.name, browser: d.browser, os: d.os, platform: d.platform,
    ipAddress: d.ipAddress, country: d.country, city: d.city,
    isTrusted: d.isTrusted, isNew: d.isNew,
    lastSeenAt: d.lastSeenAt, firstSeenAt: d.firstSeenAt,
  })));
});

// PATCH /api/v1/user/devices/:deviceId/trust
router.patch("/devices/:deviceId/trust", async (req: AuthRequest, res: Response): Promise<void> => {
  const { trusted } = req.body;
  await db.update(devicesTable)
    .set({ isTrusted: trusted ?? true, isNew: false })
    .where(and(eq(devicesTable.id, req.params.deviceId), eq(devicesTable.userId, req.userId!)));
  res.json({ message: `Device ${trusted ? "trusted" : "untrusted"}` });
});

// DELETE /api/v1/user/devices/:deviceId
router.delete("/devices/:deviceId", async (req: AuthRequest, res: Response): Promise<void> => {
  await db.delete(devicesTable)
    .where(and(eq(devicesTable.id, req.params.deviceId), eq(devicesTable.userId, req.userId!)));

  await db.update(sessionsTable)
    .set({ isActive: false, loggedOutAt: new Date() })
    .where(and(eq(sessionsTable.deviceId, req.params.deviceId), eq(sessionsTable.userId, req.userId!)));

  res.json({ message: "Device removed and sessions terminated" });
});

// GET /api/v1/user/api-keys
router.get("/api-keys", async (req: AuthRequest, res: Response): Promise<void> => {
  const keys = await db.select().from(apiKeysTable)
    .where(and(eq(apiKeysTable.userId, req.userId!), isNull(apiKeysTable.deletedAt)))
    .orderBy(desc(apiKeysTable.createdAt));
  res.json(keys.map(k => ({
    id: k.id, name: k.name, keyPrefix: k.keyPrefix,
    permissions: k.permissions ?? [], ipWhitelist: k.ipWhitelist ?? [],
    isActive: k.isActive, requestCount: k.requestCount,
    lastUsedAt: k.lastUsedAt, createdAt: k.createdAt,
  })));
});

// POST /api/v1/user/api-keys
router.post("/api-keys", async (req: AuthRequest, res: Response): Promise<void> => {
  const { name, permissions, ipWhitelist } = req.body;
  if (!name) { res.status(400).json({ error: "Validation error", message: "name required" }); return; }

  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(apiKeysTable)
    .where(and(eq(apiKeysTable.userId, req.userId!), isNull(apiKeysTable.deletedAt)));
  if (count >= 10) { res.status(400).json({ error: "Limit reached", message: "Maximum 10 API keys allowed" }); return; }

  const rawKey = `zbx_${crypto.randomBytes(32).toString("hex")}`;
  const keyPrefix = rawKey.slice(0, 12);
  const keyHash = crypto.createHash("sha256").update(rawKey).digest("hex");

  const validPermissions = ["read", "trade", "withdrawal"];
  const perms = (permissions ?? ["read"]).filter((p: string) => validPermissions.includes(p));

  const [key] = await db.insert(apiKeysTable).values({
    userId: req.userId!, name, keyHash, keyPrefix,
    permissions: perms, ipWhitelist: ipWhitelist ?? [], isActive: true,
  }).returning();

  try {
    await db.insert(securityEventsTable).values({
      userId: req.userId, eventType: "api_key_created",
      description: `API key created: ${name}`, severity: "warn",
    });
  } catch { /* ignore */ }

  res.status(201).json({
    id: key.id, name: key.name, keyPrefix: key.keyPrefix,
    permissions: key.permissions ?? [], ipWhitelist: key.ipWhitelist ?? [],
    isActive: key.isActive, requestCount: 0,
    lastUsedAt: null, createdAt: key.createdAt, rawKey,
  });
});

// PATCH /api/v1/user/api-keys/:keyId
router.patch("/api-keys/:keyId", async (req: AuthRequest, res: Response): Promise<void> => {
  const { isActive, ipWhitelist, permissions, name } = req.body;
  const updates: Record<string, unknown> = {};
  if (isActive !== undefined) updates.isActive = isActive;
  if (ipWhitelist !== undefined) updates.ipWhitelist = ipWhitelist;
  if (permissions !== undefined) updates.permissions = permissions;
  if (name !== undefined) updates.name = name;
  await db.update(apiKeysTable).set(updates)
    .where(and(eq(apiKeysTable.id, req.params.keyId), eq(apiKeysTable.userId, req.userId!), isNull(apiKeysTable.deletedAt)));
  res.json({ message: "API key updated" });
});

// DELETE /api/v1/user/api-keys/:keyId
router.delete("/api-keys/:keyId", async (req: AuthRequest, res: Response): Promise<void> => {
  await db.update(apiKeysTable).set({ deletedAt: new Date() })
    .where(and(eq(apiKeysTable.id, req.params.keyId), eq(apiKeysTable.userId, req.userId!)));
  try {
    await db.insert(securityEventsTable).values({
      userId: req.userId, eventType: "api_key_deleted",
      description: "API key deleted", severity: "warn",
    });
  } catch { /* ignore */ }
  res.json({ message: "API key deleted" });
});

// GET /api/v1/user/notifications
router.get("/notifications", async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const offset = (page - 1) * limit;
  const where = eq(notificationsTable.userId, req.userId!);
  const notifications = await db.select().from(notificationsTable)
    .where(where).orderBy(desc(notificationsTable.createdAt)).limit(limit).offset(offset);
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(notificationsTable).where(where);
  const [{ unread }] = await db.select({ unread: sql<number>`count(*)::int` }).from(notificationsTable)
    .where(and(eq(notificationsTable.userId, req.userId!), eq(notificationsTable.read, false)));
  res.json({ data: notifications, total: count, unreadCount: unread });
});

// PATCH /api/v1/user/notifications/:notifId/read
router.patch("/notifications/:notifId/read", async (req: AuthRequest, res: Response): Promise<void> => {
  await db.update(notificationsTable).set({ read: true })
    .where(and(eq(notificationsTable.id, req.params.notifId), eq(notificationsTable.userId, req.userId!)));
  res.json({ message: "Marked as read" });
});

// PATCH /api/v1/user/notifications/read-all
router.patch("/notifications/read-all", async (req: AuthRequest, res: Response): Promise<void> => {
  await db.update(notificationsTable).set({ read: true })
    .where(and(eq(notificationsTable.userId, req.userId!), eq(notificationsTable.read, false)));
  res.json({ message: "All notifications marked as read" });
});

// GET /api/v1/user/referral
router.get("/referral", async (req: AuthRequest, res: Response): Promise<void> => {
  const user = await getUserById(req.userId!);
  if (!user) { res.status(404).json({ error: "Not found" }); return; }
  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(usersTable)
    .where(eq(usersTable.referredById, req.userId!));
  res.json({
    referralCode: user.referralCode,
    referralUrl: `https://zebvix.com/register?ref=${user.referralCode}`,
    totalReferrals: total, totalEarnings: "0.00",
  });
});

// GET /api/v1/user/login-history
router.get("/login-history", async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const offset = (page - 1) * limit;
  const history = await db.select().from(loginHistoryTable)
    .where(eq(loginHistoryTable.userId, req.userId!))
    .orderBy(desc(loginHistoryTable.createdAt)).limit(limit).offset(offset);
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(loginHistoryTable)
    .where(eq(loginHistoryTable.userId, req.userId!));
  res.json({
    data: history.map(h => ({
      id: h.id, eventType: h.eventType, ip: h.ipAddress ?? "Unknown",
      device: h.device, browser: h.browser, os: h.os,
      location: h.location, country: h.country,
      success: h.success, failureReason: h.failureReason,
      riskScore: h.riskScore, isSuspicious: h.isSuspicious,
      isNewDevice: h.isNewDevice, isNewIp: h.isNewIp,
      createdAt: h.createdAt,
    })),
    total: count,
  });
});

// GET /api/v1/user/security-events
router.get("/security-events", async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const offset = (page - 1) * limit;
  const events = await db.select().from(securityEventsTable)
    .where(eq(securityEventsTable.userId, req.userId!))
    .orderBy(desc(securityEventsTable.createdAt)).limit(limit).offset(offset);
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(securityEventsTable)
    .where(eq(securityEventsTable.userId, req.userId!));
  res.json({ data: events, total: count });
});

export default router;

import { Router, Response } from "express";
import { db } from "@workspace/db";
import {
  usersTable, apiKeysTable, notificationsTable, loginHistoryTable,
  sessionsTable, securityEventsTable,
} from "@workspace/db/schema";
import { eq, and, isNull, desc, sql } from "drizzle-orm";
import { AuthRequest, requireAuth } from "../middlewares/auth.middleware";
import { hashPassword, verifyPassword, getUserById, computeSecurityScore, computeRiskScore } from "../lib/auth";
import crypto from "crypto";

const router = Router();
router.use(requireAuth as any);

function formatUser(user: typeof usersTable.$inferSelect) {
  return {
    id: user.id, email: user.email, username: user.username,
    firstName: user.firstName, lastName: user.lastName,
    phone: user.phone, role: user.role, status: user.status,
    kycStatus: user.kycStatus, twoFactorEnabled: user.twoFactorEnabled,
    referralCode: user.referralCode, avatarUrl: user.avatarUrl,
    emailVerified: user.emailVerified, phoneVerified: user.phoneVerified,
    country: user.country, timezone: user.timezone, language: user.language,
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
  const { firstName, lastName, phone, avatarUrl, username, country, timezone, language } = req.body;
  const updates: Partial<typeof usersTable.$inferInsert> = { updatedAt: new Date() };
  if (firstName !== undefined) updates.firstName = firstName;
  if (lastName !== undefined) updates.lastName = lastName;
  if (phone !== undefined) updates.phone = phone;
  if (avatarUrl !== undefined) updates.avatarUrl = avatarUrl;
  if (username !== undefined) updates.username = username;
  if (country !== undefined) updates.country = country;
  if (timezone !== undefined) updates.timezone = timezone;
  if (language !== undefined) updates.language = language;
  const [updated] = await db.update(usersTable).set(updates).where(eq(usersTable.id, req.userId!)).returning();
  res.json(formatUser(updated));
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
    emailNotifications: true,
    withdrawalConfirmation: true,
    loginAlerts: true,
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

  const apiKeyCount = await db.select({ count: sql<number>`count(*)::int` })
    .from(apiKeysTable)
    .where(and(eq(apiKeysTable.userId, req.userId!), isNull(apiKeysTable.deletedAt)));

  res.json({
    securityScore,
    riskScore,
    user: {
      emailVerified: user.emailVerified,
      phoneVerified: user.phoneVerified,
      twoFactorEnabled: user.twoFactorEnabled,
      lastLoginAt: user.lastLoginAt,
      lastPasswordChangedAt: user.lastPasswordChangedAt,
    },
    sessions: {
      active: sessionCount?.count ?? 0,
      recent: activeSessions.map(s => ({
        id: s.id,
        device: s.device,
        browser: s.browser,
        os: s.os,
        ipAddress: s.ipAddress,
        country: s.country,
        city: s.city,
        lastActivityAt: s.lastActivityAt,
        createdAt: s.createdAt,
        isCurrent: s.id === req.sessionId,
      })),
    },
    apiKeys: { count: apiKeyCount[0]?.count ?? 0 },
    recentActivity: recentEvents.map(e => ({
      id: e.id,
      eventType: e.eventType,
      description: e.description,
      ipAddress: e.ipAddress,
      severity: e.severity,
      createdAt: e.createdAt,
    })),
  });
});

// POST /api/v1/user/change-password
router.post("/change-password", async (req: AuthRequest, res: Response): Promise<void> => {
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword) {
    res.status(400).json({ error: "Validation error", message: "currentPassword and newPassword required" });
    return;
  }
  if (newPassword.length < 8) {
    res.status(400).json({ error: "Validation error", message: "New password must be at least 8 characters" });
    return;
  }
  const user = await getUserById(req.userId!);
  if (!user) { res.status(404).json({ error: "Not found" }); return; }
  const valid = await verifyPassword(currentPassword, user.passwordHash);
  if (!valid) {
    res.status(400).json({ error: "Validation error", message: "Current password is incorrect" });
    return;
  }
  const passwordHash = await hashPassword(newPassword);
  await db.update(usersTable).set({
    passwordHash,
    lastPasswordChangedAt: new Date(),
    updatedAt: new Date(),
  }).where(eq(usersTable.id, req.userId!));

  // Log security event
  try {
    await db.insert(securityEventsTable).values({
      userId: req.userId,
      eventType: "password_changed",
      description: "Password changed by user",
      severity: "warn",
    });
  } catch { /* ignore */ }

  res.json({ message: "Password changed successfully" });
});

// GET /api/v1/user/sessions
router.get("/sessions", async (req: AuthRequest, res: Response): Promise<void> => {
  const sessions = await db.select().from(sessionsTable)
    .where(and(eq(sessionsTable.userId, req.userId!), eq(sessionsTable.isActive, true)))
    .orderBy(desc(sessionsTable.lastActivityAt));

  res.json(sessions.map(s => ({
    id: s.id,
    device: s.device,
    browser: s.browser,
    os: s.os,
    platform: s.platform,
    ipAddress: s.ipAddress,
    country: s.country,
    city: s.city,
    timezone: s.timezone,
    lastActivityAt: s.lastActivityAt,
    createdAt: s.createdAt,
    isCurrent: s.id === req.sessionId,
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
    .where(and(
      eq(sessionsTable.userId, req.userId!),
      eq(sessionsTable.isActive, true),
    ));
  res.json({ message: "All other sessions terminated" });
});

// GET /api/v1/user/api-keys
router.get("/api-keys", async (req: AuthRequest, res: Response): Promise<void> => {
  const keys = await db.select().from(apiKeysTable)
    .where(and(eq(apiKeysTable.userId, req.userId!), isNull(apiKeysTable.deletedAt)))
    .orderBy(desc(apiKeysTable.createdAt));
  res.json(keys.map(k => ({
    id: k.id, name: k.name, keyPrefix: k.keyPrefix, permissions: k.permissions ?? [],
    ipWhitelist: k.ipWhitelist ?? [], isActive: k.isActive,
    lastUsedAt: k.lastUsedAt, createdAt: k.createdAt,
  })));
});

// POST /api/v1/user/api-keys
router.post("/api-keys", async (req: AuthRequest, res: Response): Promise<void> => {
  const { name, permissions, ipWhitelist } = req.body;
  if (!name) { res.status(400).json({ error: "Validation error", message: "name required" }); return; }
  const rawKey = `zbx_${crypto.randomBytes(32).toString("hex")}`;
  const keyPrefix = rawKey.slice(0, 12);
  const keyHash = crypto.createHash("sha256").update(rawKey).digest("hex");
  const [key] = await db.insert(apiKeysTable).values({
    userId: req.userId!, name, keyHash, keyPrefix,
    permissions: permissions ?? ["read"],
    ipWhitelist: ipWhitelist ?? [],
    isActive: true,
  }).returning();
  res.status(201).json({
    id: key.id, name: key.name, keyPrefix: key.keyPrefix, permissions: key.permissions ?? [],
    ipWhitelist: key.ipWhitelist ?? [], isActive: key.isActive,
    lastUsedAt: null, createdAt: key.createdAt, rawKey,
  });
});

// PATCH /api/v1/user/api-keys/:keyId
router.patch("/api-keys/:keyId", async (req: AuthRequest, res: Response): Promise<void> => {
  const { isActive, ipWhitelist, permissions } = req.body;
  const updates: Record<string, unknown> = {};
  if (isActive !== undefined) updates.isActive = isActive;
  if (ipWhitelist !== undefined) updates.ipWhitelist = ipWhitelist;
  if (permissions !== undefined) updates.permissions = permissions;
  await db.update(apiKeysTable).set(updates).where(and(eq(apiKeysTable.id, req.params.keyId), eq(apiKeysTable.userId, req.userId!)));
  res.json({ message: "API key updated" });
});

// DELETE /api/v1/user/api-keys/:keyId
router.delete("/api-keys/:keyId", async (req: AuthRequest, res: Response): Promise<void> => {
  await db.update(apiKeysTable)
    .set({ deletedAt: new Date() })
    .where(and(eq(apiKeysTable.id, req.params.keyId), eq(apiKeysTable.userId, req.userId!)));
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
  await db.update(notificationsTable)
    .set({ read: true })
    .where(and(eq(notificationsTable.id, req.params.notifId), eq(notificationsTable.userId, req.userId!)));
  res.json({ message: "Marked as read" });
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
    totalReferrals: total,
    totalEarnings: "0.00",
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
      id: h.id,
      eventType: h.eventType,
      ip: h.ipAddress ?? "Unknown",
      device: h.device,
      browser: h.browser,
      os: h.os,
      location: h.location,
      country: h.country,
      success: h.success,
      failureReason: h.failureReason,
      riskScore: h.riskScore,
      isSuspicious: h.isSuspicious,
      createdAt: h.createdAt,
    })),
    total: count,
  });
});

export default router;

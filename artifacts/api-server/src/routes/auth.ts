import { Router, Request, Response } from "express";
import { db } from "@workspace/db";
import {
  usersTable, refreshTokensTable, loginHistoryTable, passwordResetTokensTable,
  emailVerificationTokensTable, securityEventsTable, sessionsTable, walletsTable,
} from "@workspace/db/schema";
import { eq, and, isNull, desc } from "drizzle-orm";
import {
  hashPassword, verifyPassword, generateAccessToken, generateRefreshToken, generateReferralCode,
  saveRefreshToken, validateRefreshToken, revokeRefreshToken, getUserById,
  parseUserAgent, createSession, terminateAllSessions, checkRateLimit, computeRiskScore,
  upsertDevice, createEmailOtp, verifyEmailOtp,
} from "../lib/auth";
import { validatePassword, checkPasswordHistory, savePasswordHistory } from "../lib/password-policy";
import { AuthRequest, requireAuth } from "../middlewares/auth.middleware";
import {
  sendEmailVerification, sendPasswordReset, sendWelcomeEmail,
  sendLoginAlert, sendEmailOtp, sendSecurityAlert,
} from "../lib/email";
import crypto from "crypto";

const router = Router();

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
    currency: user.currency,
    createdAt: user.createdAt,
  };
}

async function logSecurityEvent(params: {
  userId?: string;
  eventType: string;
  description: string;
  ip?: string;
  ua?: string;
  severity?: string;
  metadata?: Record<string, unknown>;
}) {
  try {
    await db.insert(securityEventsTable).values({
      userId: params.userId,
      eventType: params.eventType,
      description: params.description,
      ipAddress: params.ip ?? null,
      userAgent: params.ua?.slice(0, 512) ?? null,
      severity: params.severity ?? "info",
      metadata: params.metadata ?? null,
    });
  } catch { /* non-critical */ }
}

function getBaseUrl(req: Request): string {
  const proto = req.headers["x-forwarded-proto"] ?? req.protocol;
  const host = req.headers["x-forwarded-host"] ?? req.headers.host ?? "localhost";
  return `${proto}://${host}`;
}

// POST /api/v1/auth/register
router.post("/register", async (req: Request, res: Response): Promise<void> => {
  const ip = req.ip ?? "unknown";
  const rl = checkRateLimit(`register:${ip}`, 10, 60 * 60 * 1000);
  if (!rl.allowed) {
    res.status(429).json({ error: "Too many requests", message: "Too many registration attempts. Try again later." });
    return;
  }

  const { email, password, firstName, lastName, username, referralCode } = req.body;
  if (!email || !password || !firstName || !lastName) {
    res.status(400).json({ error: "Validation error", message: "email, password, firstName and lastName are required" });
    return;
  }

  const { valid, errors } = await validatePassword(password);
  if (!valid) {
    res.status(400).json({ error: "Validation error", message: errors[0], errors });
    return;
  }

  const [existing] = await db.select().from(usersTable).where(eq(usersTable.email, email.toLowerCase())).limit(1);
  if (existing) {
    res.status(400).json({ error: "Validation error", message: "Email already registered" });
    return;
  }

  if (username) {
    const [existingUsername] = await db.select().from(usersTable).where(eq(usersTable.username, username.toLowerCase())).limit(1);
    if (existingUsername) {
      res.status(400).json({ error: "Validation error", message: "Username already taken" });
      return;
    }
  }

  let referredById: string | undefined;
  if (referralCode) {
    const [referrer] = await db.select().from(usersTable).where(eq(usersTable.referralCode, referralCode)).limit(1);
    if (referrer) referredById = referrer.id;
  }

  const passwordHash = await hashPassword(password);
  const newReferralCode = generateReferralCode();
  const [user] = await db.insert(usersTable).values({
    email: email.toLowerCase(),
    username: username ? username.toLowerCase() : undefined,
    passwordHash,
    firstName,
    lastName,
    referralCode: newReferralCode,
    referredById,
  }).returning();

  await savePasswordHistory(user.id, passwordHash);

  try {
    await db.insert(walletsTable).values([
      { userId: user.id, coin: "USDT", walletType: "spot", available: "1000" },
      { userId: user.id, coin: "BTC", walletType: "spot", available: "0.05" },
      { userId: user.id, coin: "ETH", walletType: "spot", available: "0.5" },
    ]);
  } catch { /* ignore */ }

  await logSecurityEvent({ userId: user.id, eventType: "register", description: "New account registered", ip, ua: req.headers["user-agent"] ?? undefined });

  const ua = req.headers["user-agent"] ?? "Unknown";
  const { deviceId } = await upsertDevice({ userId: user.id, ua, ip });
  const sessionId = await createSession({ userId: user.id, ua, ip, deviceId });
  const accessToken = generateAccessToken(user.id, user.role, sessionId);
  const refreshToken = generateRefreshToken();
  await saveRefreshToken(user.id, refreshToken, sessionId);

  // Send welcome + verification emails in background
  const baseUrl = getBaseUrl(req);
  const verifyToken = crypto.randomBytes(32).toString("hex");
  await db.insert(emailVerificationTokensTable).values({
    userId: user.id,
    token: verifyToken,
    email: user.email,
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
  });
  sendWelcomeEmail(user.email, user.firstName).catch(() => {});
  sendEmailVerification(user.email, user.firstName, verifyToken, baseUrl).catch(() => {});

  res.status(201).json({ accessToken, refreshToken, user: formatUser(user) });
});

// POST /api/v1/auth/login
router.post("/login", async (req: Request, res: Response): Promise<void> => {
  const ip = req.ip ?? "unknown";
  const ua = req.headers["user-agent"] ?? "Unknown";
  const { browser, os, device } = parseUserAgent(ua);

  const ipRl = checkRateLimit(`login:${ip}`, 20, 15 * 60 * 1000);
  if (!ipRl.allowed) {
    res.status(429).json({ error: "Too many requests", message: "Too many login attempts. Try again in 15 minutes." });
    return;
  }

  const { email, password } = req.body;
  if (!email || !password) {
    res.status(400).json({ error: "Validation error", message: "email and password required" });
    return;
  }

  const [user] = await db.select().from(usersTable)
    .where(and(eq(usersTable.email, email.toLowerCase()), isNull(usersTable.deletedAt)))
    .limit(1);

  if (!user) {
    await logSecurityEvent({ eventType: "login_failed", description: `Failed login for ${email}`, ip, ua, severity: "warn" });
    res.status(401).json({ error: "Unauthorized", message: "Invalid credentials" });
    return;
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    const remaining = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
    res.status(423).json({ error: "Account locked", message: `Account locked. Try again in ${remaining} minutes.` });
    return;
  }

  if (user.status === "deactivated") {
    res.status(403).json({ error: "Account deactivated", message: "This account has been deactivated. Contact support to reactivate." });
    return;
  }

  const emailRl = checkRateLimit(`login_email:${email.toLowerCase()}`, 10, 15 * 60 * 1000);
  if (!emailRl.allowed) {
    res.status(429).json({ error: "Too many requests", message: "Too many attempts for this account." });
    return;
  }

  const valid = await verifyPassword(password, user.passwordHash);

  if (!valid) {
    const newFailedAttempts = user.failedLoginAttempts + 1;
    const lockout = newFailedAttempts >= 10 ? new Date(Date.now() + 30 * 60 * 1000) : undefined;
    await db.update(usersTable).set({
      failedLoginAttempts: newFailedAttempts,
      ...(lockout ? { lockedUntil: lockout } : {}),
    }).where(eq(usersTable.id, user.id));

    await db.insert(loginHistoryTable).values({
      userId: user.id, eventType: "login", success: false,
      failureReason: "invalid_password", device, browser, os,
      userAgent: ua.slice(0, 512), ipAddress: ip,
    });
    await logSecurityEvent({ userId: user.id, eventType: "login_failed", description: `Invalid password attempt #${newFailedAttempts}`, ip, ua, severity: "warn" });

    if (lockout) {
      sendSecurityAlert(user.email, user.firstName, "Account Locked", `Your account has been temporarily locked after ${newFailedAttempts} failed login attempts.`).catch(() => {});
    }

    res.status(401).json({ error: "Unauthorized", message: "Invalid credentials" });
    return;
  }

  if (user.status === "banned" || user.status === "suspended") {
    res.status(403).json({ error: "Forbidden", message: `Account is ${user.status}` });
    return;
  }

  await db.update(usersTable).set({
    failedLoginAttempts: 0,
    lockedUntil: null,
    lastLoginAt: new Date(),
  }).where(eq(usersTable.id, user.id));

  const { deviceId, isNew: isNewDevice } = await upsertDevice({ userId: user.id, ua, ip });
  const riskScore = computeRiskScore({ failedAttempts: user.failedLoginAttempts, isNewDevice });
  const sessionId = await createSession({ userId: user.id, ua, ip, deviceId });

  await db.insert(loginHistoryTable).values({
    userId: user.id, sessionId, deviceId,
    eventType: "login", success: true,
    device, browser, os, userAgent: ua.slice(0, 512), ipAddress: ip,
    riskScore, isSuspicious: riskScore >= 60,
    isNewDevice, isNewIp: false,
  });
  await logSecurityEvent({ userId: user.id, eventType: "login", description: "Successful login", ip, ua });

  if (isNewDevice && user.loginAlerts) {
    sendLoginAlert(user.email, user.firstName, ip, browser, os, "").catch(() => {});
  }

  const accessToken = generateAccessToken(user.id, user.role, sessionId);
  const refreshToken = generateRefreshToken();
  await saveRefreshToken(user.id, refreshToken, sessionId);

  res.json({ accessToken, refreshToken, user: formatUser(user) });
});

// POST /api/v1/auth/logout
router.post("/logout", requireAuth as any, async (req: AuthRequest, res: Response): Promise<void> => {
  const { refreshToken } = req.body;
  if (refreshToken) await revokeRefreshToken(refreshToken);
  if (req.sessionId) {
    try { await db.update(sessionsTable).set({ isActive: false, loggedOutAt: new Date() }).where(eq(sessionsTable.id, req.sessionId)); } catch { /* ignore */ }
  }
  await logSecurityEvent({ userId: req.userId, eventType: "logout", description: "User logged out", ip: req.ip ?? undefined, ua: req.headers["user-agent"] ?? undefined });
  res.json({ message: "Logged out successfully" });
});

// POST /api/v1/auth/logout-all
router.post("/logout-all", requireAuth as any, async (req: AuthRequest, res: Response): Promise<void> => {
  await terminateAllSessions(req.userId!);
  await logSecurityEvent({ userId: req.userId, eventType: "logout_all", description: "All sessions terminated", ip: req.ip ?? undefined, severity: "warn" });
  res.json({ message: "All sessions terminated" });
});

// POST /api/v1/auth/refresh
router.post("/refresh", async (req: Request, res: Response): Promise<void> => {
  const { refreshToken } = req.body;
  if (!refreshToken) { res.status(400).json({ error: "Validation error", message: "refreshToken required" }); return; }
  const userId = await validateRefreshToken(refreshToken);
  if (!userId) { res.status(401).json({ error: "Unauthorized", message: "Invalid or expired refresh token" }); return; }
  const user = await getUserById(userId);
  if (!user) { res.status(401).json({ error: "Unauthorized", message: "User not found" }); return; }
  await revokeRefreshToken(refreshToken);
  const ua = req.headers["user-agent"] ?? "Unknown";
  const ip = req.ip ?? "unknown";
  const { deviceId } = await upsertDevice({ userId: user.id, ua, ip });
  const sessionId = await createSession({ userId: user.id, ua, ip, deviceId });
  const newAccessToken = generateAccessToken(user.id, user.role, sessionId);
  const newRefreshToken = generateRefreshToken();
  await saveRefreshToken(user.id, newRefreshToken, sessionId);
  res.json({ accessToken: newAccessToken, refreshToken: newRefreshToken, user: formatUser(user) });
});

// POST /api/v1/auth/forgot-password
router.post("/forgot-password", async (req: Request, res: Response): Promise<void> => {
  const ip = req.ip ?? "unknown";
  const rl = checkRateLimit(`forgot:${ip}`, 5, 60 * 60 * 1000);
  if (!rl.allowed) { res.status(429).json({ error: "Too many requests", message: "Too many requests. Try again later." }); return; }

  const { email } = req.body;
  if (!email) { res.status(400).json({ error: "Validation error", message: "email required" }); return; }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.email, email.toLowerCase())).limit(1);
  if (user) {
    await db.update(passwordResetTokensTable).set({ usedAt: new Date() })
      .where(and(eq(passwordResetTokensTable.userId, user.id), isNull(passwordResetTokensTable.usedAt)));
    const token = crypto.randomBytes(32).toString("hex");
    await db.insert(passwordResetTokensTable).values({
      userId: user.id, token,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    });
    await logSecurityEvent({ userId: user.id, eventType: "password_reset_request", description: "Password reset requested", ip });
    sendPasswordReset(user.email, user.firstName, token, getBaseUrl(req)).catch(() => {});
  }
  res.json({ message: "If the email exists, a reset link has been sent" });
});

// POST /api/v1/auth/reset-password
router.post("/reset-password", async (req: Request, res: Response): Promise<void> => {
  const { token, password } = req.body;
  if (!token || !password) { res.status(400).json({ error: "Validation error", message: "token and password required" }); return; }

  const { valid, errors } = await validatePassword(password);
  if (!valid) { res.status(400).json({ error: "Validation error", message: errors[0], errors }); return; }

  const [reset] = await db.select().from(passwordResetTokensTable)
    .where(and(eq(passwordResetTokensTable.token, token), isNull(passwordResetTokensTable.usedAt))).limit(1);
  if (!reset || reset.expiresAt < new Date()) {
    res.status(400).json({ error: "Invalid token", message: "Token is invalid or expired" }); return;
  }

  const user = await getUserById(reset.userId);
  if (!user) { res.status(404).json({ error: "User not found" }); return; }

  const isReused = !(await checkPasswordHistory(user.id, "", password));
  if (isReused) {
    res.status(400).json({ error: "Validation error", message: "Cannot reuse a recent password. Please choose a different password." }); return;
  }

  const passwordHash = await hashPassword(password);
  await db.update(usersTable).set({
    passwordHash, lastPasswordChangedAt: new Date(),
    failedLoginAttempts: 0, lockedUntil: null, updatedAt: new Date(),
  }).where(eq(usersTable.id, reset.userId));
  await db.update(passwordResetTokensTable).set({ usedAt: new Date() }).where(eq(passwordResetTokensTable.id, reset.id));
  await savePasswordHistory(user.id, passwordHash);
  await terminateAllSessions(user.id);
  await logSecurityEvent({ userId: reset.userId, eventType: "password_reset", description: "Password was reset via token", severity: "warn" });
  sendSecurityAlert(user.email, user.firstName, "Password Reset", "Your Zebvix account password was successfully reset. All active sessions have been terminated.").catch(() => {});

  res.json({ message: "Password reset successfully. Please log in again." });
});

// GET /api/v1/auth/verify-reset-token
router.get("/verify-reset-token", async (req: Request, res: Response): Promise<void> => {
  const { token } = req.query as { token: string };
  if (!token) { res.status(400).json({ error: "Validation error", message: "token required" }); return; }
  const [reset] = await db.select().from(passwordResetTokensTable)
    .where(and(eq(passwordResetTokensTable.token, token), isNull(passwordResetTokensTable.usedAt))).limit(1);
  if (!reset || reset.expiresAt < new Date()) {
    res.status(400).json({ valid: false, message: "Token is invalid or expired" }); return;
  }
  res.json({ valid: true });
});

// POST /api/v1/auth/send-verification
router.post("/send-verification", requireAuth as any, async (req: AuthRequest, res: Response): Promise<void> => {
  const rl = checkRateLimit(`verify_email:${req.userId}`, 3, 60 * 60 * 1000);
  if (!rl.allowed) { res.status(429).json({ error: "Too many requests", message: "Please wait before requesting another verification email." }); return; }

  const user = await getUserById(req.userId!);
  if (!user) { res.status(404).json({ error: "Not found" }); return; }
  if (user.emailVerified) { res.status(400).json({ error: "Already verified", message: "Email is already verified" }); return; }

  await db.update(emailVerificationTokensTable).set({ usedAt: new Date() })
    .where(and(eq(emailVerificationTokensTable.userId, user.id), isNull(emailVerificationTokensTable.usedAt)));

  const token = crypto.randomBytes(32).toString("hex");
  await db.insert(emailVerificationTokensTable).values({
    userId: user.id, token, email: user.email,
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
  });
  sendEmailVerification(user.email, user.firstName, token, getBaseUrl(req)).catch(() => {});
  res.json({ message: "Verification email sent" });
});

// POST /api/v1/auth/verify-email
router.post("/verify-email", async (req: Request, res: Response): Promise<void> => {
  const { token } = req.body;
  if (!token) { res.status(400).json({ error: "Validation error", message: "token required" }); return; }

  const [verification] = await db.select().from(emailVerificationTokensTable)
    .where(and(eq(emailVerificationTokensTable.token, token), isNull(emailVerificationTokensTable.usedAt))).limit(1);

  if (!verification || verification.expiresAt < new Date()) {
    res.status(400).json({ error: "Invalid token", message: "Verification token is invalid or expired" }); return;
  }

  await db.update(usersTable).set({ emailVerified: true, updatedAt: new Date() }).where(eq(usersTable.id, verification.userId));
  await db.update(emailVerificationTokensTable).set({ usedAt: new Date() }).where(eq(emailVerificationTokensTable.id, verification.id));
  await logSecurityEvent({ userId: verification.userId, eventType: "email_verified", description: "Email address verified" });

  res.json({ message: "Email verified successfully" });
});

// POST /api/v1/auth/send-email-otp
router.post("/send-email-otp", requireAuth as any, async (req: AuthRequest, res: Response): Promise<void> => {
  const { purpose } = req.body;
  const validPurposes = ["verification", "login", "withdrawal", "security", "change_email"];
  if (!purpose || !validPurposes.includes(purpose)) {
    res.status(400).json({ error: "Validation error", message: `purpose must be one of: ${validPurposes.join(", ")}` }); return;
  }

  const rl = checkRateLimit(`email_otp:${req.userId}:${purpose}`, 5, 60 * 60 * 1000);
  if (!rl.allowed) { res.status(429).json({ error: "Too many requests", message: "Too many OTP requests. Try again later." }); return; }

  const user = await getUserById(req.userId!);
  if (!user) { res.status(404).json({ error: "Not found" }); return; }

  const { otp, expiryMinutes } = await createEmailOtp({ userId: user.id, email: user.email, purpose });
  sendEmailOtp(user.email, user.firstName, otp, purpose, expiryMinutes).catch(() => {});

  res.json({ message: "OTP sent to your email address", expiresInMinutes: expiryMinutes });
});

// POST /api/v1/auth/verify-email-otp
router.post("/verify-email-otp", requireAuth as any, async (req: AuthRequest, res: Response): Promise<void> => {
  const { otp, purpose } = req.body;
  if (!otp || !purpose) { res.status(400).json({ error: "Validation error", message: "otp and purpose required" }); return; }

  const user = await getUserById(req.userId!);
  if (!user) { res.status(404).json({ error: "Not found" }); return; }

  const result = await verifyEmailOtp(user.email, otp, purpose);
  if (!result.valid) {
    const messages: Record<string, string> = {
      expired: "OTP has expired. Please request a new one.",
      max_attempts: "Too many incorrect attempts. Please request a new OTP.",
      invalid_otp: "Invalid OTP. Please check and try again.",
      no_otp: "No active OTP found. Please request a new one.",
      already_used: "OTP already used. Please request a new one.",
    };
    res.status(400).json({ error: "Invalid OTP", message: messages[result.reason ?? ""] ?? "Invalid OTP" }); return;
  }

  res.json({ valid: true, message: "OTP verified successfully" });
});

// POST /api/v1/auth/change-email (request)
router.post("/change-email", requireAuth as any, async (req: AuthRequest, res: Response): Promise<void> => {
  const { newEmail, password } = req.body;
  if (!newEmail || !password) { res.status(400).json({ error: "Validation error", message: "newEmail and password required" }); return; }

  const user = await getUserById(req.userId!);
  if (!user) { res.status(404).json({ error: "Not found" }); return; }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) { res.status(400).json({ error: "Validation error", message: "Current password is incorrect" }); return; }

  const [existing] = await db.select().from(usersTable).where(eq(usersTable.email, newEmail.toLowerCase())).limit(1);
  if (existing) { res.status(400).json({ error: "Validation error", message: "Email address is already in use" }); return; }

  const { otp, expiryMinutes } = await createEmailOtp({ userId: user.id, email: user.email, purpose: "change_email" });
  sendEmailOtp(user.email, user.firstName, otp, "change_email", expiryMinutes).catch(() => {});

  await db.update(emailVerificationTokensTable).set({ usedAt: new Date() })
    .where(and(eq(emailVerificationTokensTable.userId, user.id), isNull(emailVerificationTokensTable.usedAt)));

  const token = crypto.randomBytes(32).toString("hex");
  await db.insert(emailVerificationTokensTable).values({
    userId: user.id, token, email: newEmail.toLowerCase(),
    expiresAt: new Date(Date.now() + 30 * 60 * 1000),
  });

  await logSecurityEvent({ userId: user.id, eventType: "email_change_requested", description: `Email change requested to ${newEmail}`, ip: req.ip ?? undefined, severity: "warn" });

  res.json({ message: "OTP sent to your current email. Verify to complete email change.", changeToken: token });
});

// POST /api/v1/auth/confirm-email-change
router.post("/confirm-email-change", requireAuth as any, async (req: AuthRequest, res: Response): Promise<void> => {
  const { otp, changeToken } = req.body;
  if (!otp || !changeToken) { res.status(400).json({ error: "Validation error", message: "otp and changeToken required" }); return; }

  const user = await getUserById(req.userId!);
  if (!user) { res.status(404).json({ error: "Not found" }); return; }

  const otpResult = await verifyEmailOtp(user.email, otp, "change_email");
  if (!otpResult.valid) { res.status(400).json({ error: "Invalid OTP", message: "OTP is invalid or expired" }); return; }

  const [pendingVerification] = await db.select().from(emailVerificationTokensTable)
    .where(and(eq(emailVerificationTokensTable.token, changeToken), isNull(emailVerificationTokensTable.usedAt)))
    .limit(1);

  if (!pendingVerification || pendingVerification.expiresAt < new Date() || pendingVerification.userId !== req.userId) {
    res.status(400).json({ error: "Invalid token", message: "Change token is invalid or expired" }); return;
  }

  const newEmail = pendingVerification.email;
  await db.update(usersTable).set({ email: newEmail, emailVerified: true, updatedAt: new Date() }).where(eq(usersTable.id, user.id));
  await db.update(emailVerificationTokensTable).set({ usedAt: new Date() }).where(eq(emailVerificationTokensTable.id, pendingVerification.id));

  await logSecurityEvent({ userId: user.id, eventType: "email_changed", description: `Email changed to ${newEmail}`, severity: "warn" });
  sendSecurityAlert(user.email, user.firstName, "Email Address Changed", `Your Zebvix account email has been changed to ${newEmail}.`).catch(() => {});

  res.json({ message: "Email address updated successfully" });
});

// POST /api/v1/auth/deactivate
router.post("/deactivate", requireAuth as any, async (req: AuthRequest, res: Response): Promise<void> => {
  const { password } = req.body;
  if (!password) { res.status(400).json({ error: "Validation error", message: "password required" }); return; }

  const user = await getUserById(req.userId!);
  if (!user) { res.status(404).json({ error: "Not found" }); return; }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) { res.status(400).json({ error: "Validation error", message: "Incorrect password" }); return; }

  await db.update(usersTable).set({
    status: "deactivated",
    deactivatedAt: new Date(),
    updatedAt: new Date(),
  }).where(eq(usersTable.id, user.id));

  await terminateAllSessions(user.id);
  await logSecurityEvent({ userId: user.id, eventType: "account_deactivated", description: "Account deactivated by user", severity: "warn" });
  sendSecurityAlert(user.email, user.firstName, "Account Deactivated", "Your Zebvix account has been deactivated. Contact support to reactivate.").catch(() => {});

  res.json({ message: "Account deactivated successfully" });
});

export default router;

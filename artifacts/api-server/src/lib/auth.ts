import crypto from "crypto";
import { db } from "@workspace/db";
import { usersTable, refreshTokensTable, sessionsTable, devicesTable, emailOtpTable, exchangeSettingsTable } from "@workspace/db/schema";
import { eq, and, lt } from "drizzle-orm";
import { logger } from "./logger";

const ACCESS_TOKEN_SECRET = process.env.SESSION_SECRET ?? "zebvix-secret-dev";
const ACCESS_TOKEN_EXPIRES_IN = 15 * 60 * 1000;
const REFRESH_TOKEN_EXPIRES_IN = 7 * 24 * 60 * 60 * 1000;

function base64url(str: string): string {
  return Buffer.from(str).toString("base64url");
}

function sign(payload: object): string {
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64url(JSON.stringify(payload));
  const sig = crypto.createHmac("sha256", ACCESS_TOKEN_SECRET).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${sig}`;
}

function verify(token: string): Record<string, unknown> | null {
  try {
    const [header, body, sig] = token.split(".");
    const expected = crypto.createHmac("sha256", ACCESS_TOKEN_SECRET).update(`${header}.${body}`).digest("base64url");
    if (sig !== expected) return null;
    const payload = JSON.parse(Buffer.from(body, "base64url").toString());
    if (payload.exp && Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

export function generateAccessToken(userId: string, role: string, sessionId?: string): string {
  return sign({ sub: userId, role, sid: sessionId, exp: Date.now() + ACCESS_TOKEN_EXPIRES_IN, iat: Date.now() });
}

export function generateRefreshToken(): string {
  return crypto.randomBytes(64).toString("hex");
}

export function verifyAccessToken(token: string): { sub: string; role: string; sid?: string } | null {
  const payload = verify(token);
  if (!payload || typeof payload.sub !== "string" || typeof payload.role !== "string") return null;
  return { sub: payload.sub, role: payload.role, sid: typeof payload.sid === "string" ? payload.sid : undefined };
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  try {
    const [salt, hash] = stored.split(":");
    if (!salt || !hash) return false;
    const derived = crypto.scryptSync(password, salt, 64).toString("hex");
    return crypto.timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(derived, "hex"));
  } catch {
    return false;
  }
}

export function generateReferralCode(): string {
  return crypto.randomBytes(4).toString("hex").toUpperCase();
}

export function generateOtp(length = 6): string {
  const digits = "0123456789";
  let otp = "";
  const bytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i++) {
    otp += digits[bytes[i] % 10];
  }
  return otp;
}

export async function saveRefreshToken(userId: string, token: string, sessionId?: string): Promise<void> {
  await db.insert(refreshTokensTable).values({
    userId,
    token,
    sessionId,
    expiresAt: new Date(Date.now() + REFRESH_TOKEN_EXPIRES_IN),
  });
}

export async function validateRefreshToken(token: string): Promise<string | null> {
  const [record] = await db.select().from(refreshTokensTable).where(eq(refreshTokensTable.token, token)).limit(1);
  if (!record) return null;
  if (record.expiresAt < new Date()) {
    await db.delete(refreshTokensTable).where(eq(refreshTokensTable.id, record.id));
    return null;
  }
  return record.userId;
}

export async function revokeRefreshToken(token: string): Promise<void> {
  await db.delete(refreshTokensTable).where(eq(refreshTokensTable.token, token));
}

export async function getUserById(userId: string) {
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
  return user ?? null;
}

export function extractBearerToken(authHeader?: string): string | null {
  if (!authHeader?.startsWith("Bearer ")) return null;
  return authHeader.slice(7);
}

export function parseUserAgent(ua: string): { browser: string; os: string; device: string; platform: string } {
  const s = ua ?? "";
  let browser = "Unknown";
  let os = "Unknown";
  let device = "Desktop";
  let platform = "Web";

  if (/Edg\//.test(s)) browser = "Edge";
  else if (/OPR\//.test(s)) browser = "Opera";
  else if (/Chrome\//.test(s)) browser = "Chrome";
  else if (/Firefox\//.test(s)) browser = "Firefox";
  else if (/Safari\//.test(s) && !/Chrome/.test(s)) browser = "Safari";
  else if (/MSIE|Trident/.test(s)) browser = "Internet Explorer";

  if (/Windows NT 10/.test(s)) os = "Windows 10";
  else if (/Windows NT 11/.test(s)) os = "Windows 11";
  else if (/Windows/.test(s)) os = "Windows";
  else if (/Macintosh|Mac OS X/.test(s)) os = "macOS";
  else if (/Linux/.test(s)) os = "Linux";
  else if (/Android/.test(s)) os = "Android";
  else if (/iPhone/.test(s)) os = "iOS (iPhone)";
  else if (/iPad/.test(s)) os = "iOS (iPad)";

  if (/Mobile|Android|iPhone/.test(s)) { device = "Mobile"; platform = "Mobile"; }
  else if (/iPad|Tablet/.test(s)) { device = "Tablet"; platform = "Tablet"; }

  return { browser, os, device, platform };
}

export async function createSession(params: {
  userId: string;
  ua: string;
  ip: string;
  deviceId?: string;
}): Promise<string> {
  const { browser, os, device, platform } = parseUserAgent(params.ua);
  const [session] = await db.insert(sessionsTable).values({
    userId: params.userId,
    deviceId: params.deviceId,
    device,
    browser,
    os,
    platform,
    userAgent: params.ua.slice(0, 512),
    ipAddress: params.ip ?? "Unknown",
    isActive: true,
    lastActivityAt: new Date(),
  }).returning();
  return session.id;
}

export async function upsertDevice(params: {
  userId: string;
  ua: string;
  ip: string;
}): Promise<{ deviceId: string; isNew: boolean }> {
  const { browser, os, device, platform } = parseUserAgent(params.ua);
  const fingerprint = crypto.createHash("sha256")
    .update(`${params.userId}:${browser}:${os}:${platform}`)
    .digest("hex");

  const [existing] = await db.select().from(devicesTable)
    .where(and(eq(devicesTable.userId, params.userId), eq(devicesTable.fingerprint, fingerprint)))
    .limit(1);

  if (existing) {
    await db.update(devicesTable).set({
      lastSeenAt: new Date(),
      ipAddress: params.ip,
      isNew: false,
    }).where(eq(devicesTable.id, existing.id));
    return { deviceId: existing.id, isNew: false };
  }

  const [newDevice] = await db.insert(devicesTable).values({
    userId: params.userId,
    name: `${device} — ${browser} on ${os}`,
    browser,
    os,
    platform,
    userAgent: params.ua.slice(0, 512),
    fingerprint,
    ipAddress: params.ip,
    isNew: true,
    isTrusted: false,
    firstSeenAt: new Date(),
    lastSeenAt: new Date(),
  }).returning();

  return { deviceId: newDevice.id, isNew: true };
}

export async function terminateSession(sessionId: string, userId: string): Promise<void> {
  await db.update(sessionsTable)
    .set({ isActive: false, loggedOutAt: new Date() })
    .where(and(eq(sessionsTable.id, sessionId), eq(sessionsTable.userId, userId)));
}

export async function terminateAllSessions(userId: string): Promise<void> {
  await db.update(sessionsTable)
    .set({ isActive: false, loggedOutAt: new Date() })
    .where(and(eq(sessionsTable.userId, userId), eq(sessionsTable.isActive, true)));
  await db.delete(refreshTokensTable).where(eq(refreshTokensTable.userId, userId));
}

export async function touchSession(sessionId: string): Promise<void> {
  try {
    await db.update(sessionsTable).set({ lastActivityAt: new Date() }).where(eq(sessionsTable.id, sessionId));
  } catch { /* non-critical */ }
}

// ─── Rate Limiting (in-memory) ────────────────────────────────────────────────

interface RateLimitRecord { count: number; resetAt: number }
const rateLimitMap = new Map<string, RateLimitRecord>();

export function checkRateLimit(key: string, maxAttempts: number, windowMs: number): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const record = rateLimitMap.get(key);
  if (!record || now > record.resetAt) {
    rateLimitMap.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: maxAttempts - 1, resetAt: now + windowMs };
  }
  record.count++;
  const remaining = Math.max(0, maxAttempts - record.count);
  return { allowed: record.count <= maxAttempts, remaining, resetAt: record.resetAt };
}

// ─── OTP Management ───────────────────────────────────────────────────────────

export async function getOtpConfig() {
  try {
    const [settings] = await db.select({ otpConfig: exchangeSettingsTable.otpConfig }).from(exchangeSettingsTable).limit(1);
    return settings?.otpConfig ?? null;
  } catch {
    return null;
  }
}

export async function createEmailOtp(params: {
  userId?: string;
  email: string;
  purpose: string;
}): Promise<{ otp: string; expiryMinutes: number }> {
  const config = await getOtpConfig();
  const otpLength = config?.emailOtpLength ?? 6;
  const expiryMinutes = config?.emailOtpExpiryMinutes ?? 10;
  const maxAttempts = config?.emailOtpMaxAttempts ?? 5;

  await db.update(emailOtpTable)
    .set({ usedAt: new Date() })
    .where(and(eq(emailOtpTable.email, params.email), eq(emailOtpTable.purpose, params.purpose)));

  const otp = generateOtp(otpLength);
  await db.insert(emailOtpTable).values({
    userId: params.userId,
    email: params.email,
    otp,
    purpose: params.purpose,
    maxAttempts,
    expiresAt: new Date(Date.now() + expiryMinutes * 60 * 1000),
  });
  return { otp, expiryMinutes };
}

export async function verifyEmailOtp(email: string, otp: string, purpose: string): Promise<{ valid: boolean; reason?: string }> {
  const [record] = await db.select().from(emailOtpTable)
    .where(and(eq(emailOtpTable.email, email), eq(emailOtpTable.purpose, purpose)))
    .orderBy(emailOtpTable.createdAt)
    .limit(1);

  if (!record) return { valid: false, reason: "no_otp" };
  if (record.usedAt) return { valid: false, reason: "already_used" };
  if (record.expiresAt < new Date()) {
    await db.update(emailOtpTable).set({ usedAt: new Date() }).where(eq(emailOtpTable.id, record.id));
    return { valid: false, reason: "expired" };
  }
  if (record.attempts >= record.maxAttempts) {
    return { valid: false, reason: "max_attempts" };
  }

  await db.update(emailOtpTable).set({ attempts: record.attempts + 1 }).where(eq(emailOtpTable.id, record.id));

  if (record.otp !== otp) return { valid: false, reason: "invalid_otp" };

  await db.update(emailOtpTable).set({ usedAt: new Date() }).where(eq(emailOtpTable.id, record.id));
  return { valid: true };
}

// ─── Risk Engine ─────────────────────────────────────────────────────────────

export function computeRiskScore(params: {
  failedAttempts: number;
  isNewIp?: boolean;
  isNewDevice?: boolean;
  isSuspiciousAgent?: boolean;
  multipleFailedRecent?: boolean;
}): number {
  let score = 0;
  score += Math.min(params.failedAttempts * 10, 40);
  if (params.isNewIp) score += 15;
  if (params.isNewDevice) score += 20;
  if (params.isSuspiciousAgent) score += 15;
  if (params.multipleFailedRecent) score += 20;
  return Math.min(score, 100);
}

export function computeSecurityScore(user: {
  emailVerified: boolean;
  phoneVerified?: boolean | null;
  twoFactorEnabled: boolean;
  lastPasswordChangedAt?: Date | null;
}): number {
  let score = 30;
  if (user.emailVerified) score += 25;
  if (user.phoneVerified) score += 15;
  if (user.twoFactorEnabled) score += 30;
  if (user.lastPasswordChangedAt) {
    const days = (Date.now() - user.lastPasswordChangedAt.getTime()) / (1000 * 60 * 60 * 24);
    if (days > 90) score -= 10;
    if (days <= 30) score += 5;
  }
  return Math.max(0, Math.min(100, score));
}

// ─── Audit Logging ────────────────────────────────────────────────────────────

export async function createAuditLog(params: {
  userId?: string;
  userEmail?: string;
  action: string;
  entity: string;
  entityId?: string;
  meta?: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
  severity?: string;
}): Promise<void> {
  try {
    const { auditLogsTable } = await import("@workspace/db/schema");
    await db.insert(auditLogsTable).values({
      userId: params.userId,
      userEmail: params.userEmail,
      action: params.action,
      entity: params.entity,
      entityId: params.entityId as any,
      meta: params.meta ? JSON.stringify(params.meta) : undefined,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent?.slice(0, 512),
      severity: params.severity ?? "info",
    });
  } catch { /* non-critical */ }
}

import { pgTable, text, boolean, timestamp, pgEnum, uuid, integer, jsonb, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const userRoleEnum = pgEnum("user_role", ["user", "admin", "superadmin"]);
export const userStatusEnum = pgEnum("user_status", ["active", "suspended", "banned", "deactivated"]);
export const kycStatusEnum = pgEnum("kyc_status", ["none", "pending", "approved", "rejected"]);
export const kycLevelEnum = pgEnum("kyc_level", ["none", "basic", "advanced", "full"]);

export const usersTable = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  username: text("username").unique(),
  passwordHash: text("password_hash").notNull(),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  phone: text("phone"),
  role: userRoleEnum("role").notNull().default("user"),
  status: userStatusEnum("status").notNull().default("active"),
  kycStatus: kycStatusEnum("kyc_status").notNull().default("none"),
  kycLevel: kycLevelEnum("kyc_level").notNull().default("none"),
  twoFactorEnabled: boolean("two_factor_enabled").notNull().default(false),
  twoFactorSecret: text("two_factor_secret"),
  twoFactorRecoveryCodes: text("two_factor_recovery_codes").array(),
  referralCode: text("referral_code").notNull().unique(),
  referredById: uuid("referred_by_id"),
  avatarUrl: text("avatar_url"),
  // Verification
  emailVerified: boolean("email_verified").notNull().default(false),
  phoneVerified: boolean("phone_verified").notNull().default(false),
  // Profile
  country: text("country"),
  timezone: text("timezone").notNull().default("UTC"),
  language: text("language").notNull().default("en"),
  currency: text("currency").notNull().default("USD"),
  dateFormat: text("date_format").notNull().default("YYYY-MM-DD"),
  // Security
  failedLoginAttempts: integer("failed_login_attempts").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  lastPasswordChangedAt: timestamp("last_password_changed_at", { withTimezone: true }),
  loginAlerts: boolean("login_alerts").notNull().default(true),
  withdrawalConfirmation: boolean("withdrawal_confirmation").notNull().default(true),
  // Metadata
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  deactivatedAt: timestamp("deactivated_at", { withTimezone: true }),
});

export const refreshTokensTable = pgTable("refresh_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  sessionId: uuid("session_id"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessionsTable = pgTable("sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  refreshTokenId: uuid("refresh_token_id"),
  deviceId: uuid("device_id"),
  // Device info
  device: text("device").notNull().default("Unknown"),
  browser: text("browser"),
  os: text("os"),
  platform: text("platform"),
  userAgent: text("user_agent"),
  // Network
  ipAddress: text("ip_address"),
  country: text("country"),
  city: text("city"),
  timezone: text("timezone"),
  // Status
  isActive: boolean("is_active").notNull().default(true),
  lastActivityAt: timestamp("last_activity_at", { withTimezone: true }).notNull().defaultNow(),
  loggedOutAt: timestamp("logged_out_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("sessions_user_id_idx").on(t.userId)]);

export const devicesTable = pgTable("devices", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  name: text("name").notNull().default("Unknown Device"),
  browser: text("browser"),
  os: text("os"),
  platform: text("platform"),
  userAgent: text("user_agent"),
  fingerprint: text("fingerprint"),
  ipAddress: text("ip_address"),
  country: text("country"),
  city: text("city"),
  isTrusted: boolean("is_trusted").notNull().default(false),
  isNew: boolean("is_new").notNull().default(true),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("devices_user_id_idx").on(t.userId)]);

export const passwordResetTokensTable = pgTable("password_reset_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const emailVerificationTokensTable = pgTable("email_verification_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  email: text("email").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const emailOtpTable = pgTable("email_otp", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => usersTable.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  otp: text("otp").notNull(),
  purpose: text("purpose").notNull().default("verification"), // verification | login | withdrawal | security
  attempts: integer("attempts").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(5),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("email_otp_email_idx").on(t.email)]);

export const mobileOtpTable = pgTable("mobile_otp", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => usersTable.id, { onDelete: "cascade" }),
  phone: text("phone").notNull(),
  otp: text("otp").notNull(),
  purpose: text("purpose").notNull().default("verification"), // verification | login | withdrawal
  attempts: integer("attempts").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(5),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("mobile_otp_phone_idx").on(t.phone)]);

export const passwordHistoryTable = pgTable("password_history", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("password_history_user_id_idx").on(t.userId)]);

export const loginHistoryTable = pgTable("login_history", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => usersTable.id, { onDelete: "cascade" }),
  sessionId: uuid("session_id"),
  deviceId: uuid("device_id"),
  // Event
  eventType: text("event_type").notNull().default("login"),
  success: boolean("success").notNull().default(true),
  failureReason: text("failure_reason"),
  // Device
  device: text("device").notNull().default("Unknown"),
  browser: text("browser"),
  os: text("os"),
  userAgent: text("user_agent"),
  // Network
  ipAddress: text("ip_address"),
  country: text("country"),
  city: text("city"),
  location: text("location"),
  // Risk
  riskScore: integer("risk_score").notNull().default(0),
  isSuspicious: boolean("is_suspicious").notNull().default(false),
  isNewDevice: boolean("is_new_device").notNull().default(false),
  isNewIp: boolean("is_new_ip").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("login_history_user_id_idx").on(t.userId)]);

export const securityEventsTable = pgTable("security_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => usersTable.id, { onDelete: "cascade" }),
  eventType: text("event_type").notNull(),
  description: text("description").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  metadata: jsonb("metadata"),
  severity: text("severity").notNull().default("info"), // info | warn | error | critical
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("security_events_user_id_idx").on(t.userId)]);

export const kycTable = pgTable("kyc", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }).unique(),
  // Personal info
  firstName: text("first_name"),
  lastName: text("last_name"),
  dateOfBirth: text("date_of_birth"),
  nationality: text("nationality"),
  gender: text("gender"),
  // Address
  addressLine1: text("address_line1"),
  addressLine2: text("address_line2"),
  city: text("city"),
  state: text("state"),
  postalCode: text("postal_code"),
  country: text("country"),
  // Documents
  documentType: text("document_type"), // passport | national_id | driving_license | pan | aadhaar
  documentNumber: text("document_number"),
  documentFrontUrl: text("document_front_url"),
  documentBackUrl: text("document_back_url"),
  selfieUrl: text("selfie_url"),
  // Status
  status: kycStatusEnum("status").notNull().default("none"),
  level: kycLevelEnum("level").notNull().default("none"),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewedById: uuid("reviewed_by_id").references(() => usersTable.id, { onDelete: "set null" }),
  rejectionReason: text("rejection_reason"),
  adminNotes: text("admin_notes"),
  // Metadata
  metadata: jsonb("metadata"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const apiKeysTable = pgTable("api_keys", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  keyHash: text("key_hash").notNull().unique(),
  keyPrefix: text("key_prefix").notNull(),
  key: text("key"),
  permissions: text("permissions").array().notNull().default([]),
  ipWhitelist: text("ip_whitelist").array().notNull().default([]),
  isActive: boolean("is_active").notNull().default(true),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  requestCount: integer("request_count").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const notificationsTable = pgTable("notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  message: text("message").notNull(),
  type: text("type").notNull().default("system"),
  read: boolean("read").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("notifications_user_id_idx").on(t.userId)]);

export const insertUserSchema = createInsertSchema(usersTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof usersTable.$inferSelect;
export type RefreshToken = typeof refreshTokensTable.$inferSelect;
export type Session = typeof sessionsTable.$inferSelect;
export type Device = typeof devicesTable.$inferSelect;
export type LoginHistory = typeof loginHistoryTable.$inferSelect;
export type ApiKey = typeof apiKeysTable.$inferSelect;
export type Notification = typeof notificationsTable.$inferSelect;
export type SecurityEvent = typeof securityEventsTable.$inferSelect;
export type EmailVerificationToken = typeof emailVerificationTokensTable.$inferSelect;
export type EmailOtp = typeof emailOtpTable.$inferSelect;
export type MobileOtp = typeof mobileOtpTable.$inferSelect;
export type PasswordHistory = typeof passwordHistoryTable.$inferSelect;
export type Kyc = typeof kycTable.$inferSelect;

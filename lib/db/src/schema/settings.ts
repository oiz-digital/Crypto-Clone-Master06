import { pgTable, text, boolean, timestamp, uuid, decimal, integer, jsonb } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

export const exchangeSettingsTable = pgTable("exchange_settings", {
  id: uuid("id").primaryKey().defaultRandom(),
  // General
  exchangeName: text("exchange_name").notNull().default("Zebvix Exchange"),
  logoUrl: text("logo_url"),
  supportEmail: text("support_email"),
  // Feature flags
  maintenanceMode: boolean("maintenance_mode").notNull().default(false),
  registrationEnabled: boolean("registration_enabled").notNull().default(true),
  tradingEnabled: boolean("trading_enabled").notNull().default(true),
  kycEnabled: boolean("kyc_enabled").notNull().default(true),
  referralEnabled: boolean("referral_enabled").notNull().default(true),
  // Fees
  defaultMakerFee: decimal("default_maker_fee", { precision: 10, scale: 6 }).notNull().default("0.001"),
  defaultTakerFee: decimal("default_taker_fee", { precision: 10, scale: 6 }).notNull().default("0.001"),
  referralRewardPercent: decimal("referral_reward_percent", { precision: 10, scale: 4 }).notNull().default("10"),
  // SMTP config (stored as JSON for flexibility)
  smtpConfig: jsonb("smtp_config").$type<{
    host: string;
    port: number;
    secure: boolean;
    user: string;
    password: string;
    fromName: string;
    fromEmail: string;
  } | null>().default(null),
  // Password policy
  passwordPolicy: jsonb("password_policy").$type<{
    minLength: number;
    maxLength: number;
    requireUppercase: boolean;
    requireLowercase: boolean;
    requireNumber: boolean;
    requireSpecialChar: boolean;
    passwordExpiryDays: number;
    preventPasswordReuse: number; // how many previous passwords to check
    preventCommonPasswords: boolean;
  }>().default({
    minLength: 8,
    maxLength: 128,
    requireUppercase: true,
    requireLowercase: true,
    requireNumber: true,
    requireSpecialChar: false,
    passwordExpiryDays: 0,
    preventPasswordReuse: 5,
    preventCommonPasswords: true,
  }),
  // OTP config
  otpConfig: jsonb("otp_config").$type<{
    emailOtpLength: number;
    emailOtpExpiryMinutes: number;
    emailOtpMaxAttempts: number;
    emailOtpResendSeconds: number;
    smsOtpLength: number;
    smsOtpExpiryMinutes: number;
    smsOtpMaxAttempts: number;
    smsProviderUrl: string | null;
    smsApiKey: string | null;
    smsSenderId: string | null;
  }>().default({
    emailOtpLength: 6,
    emailOtpExpiryMinutes: 10,
    emailOtpMaxAttempts: 5,
    emailOtpResendSeconds: 60,
    smsOtpLength: 6,
    smsOtpExpiryMinutes: 5,
    smsOtpMaxAttempts: 5,
    smsProviderUrl: null,
    smsApiKey: null,
    smsSenderId: null,
  }),
  // Rate limiting config
  rateLimitConfig: jsonb("rate_limit_config").$type<{
    loginMaxAttempts: number;
    loginWindowMinutes: number;
    registerMaxAttempts: number;
    forgotPasswordMaxAttempts: number;
    otpMaxAttempts: number;
    apiRateLimitPerMinute: number;
  }>().default({
    loginMaxAttempts: 20,
    loginWindowMinutes: 15,
    registerMaxAttempts: 10,
    forgotPasswordMaxAttempts: 5,
    otpMaxAttempts: 5,
    apiRateLimitPerMinute: 60,
  }),
  // Session config
  sessionConfig: jsonb("session_config").$type<{
    accessTokenExpiryMinutes: number;
    refreshTokenExpiryDays: number;
    maxActiveSessions: number;
    sessionTimeoutMinutes: number;
  }>().default({
    accessTokenExpiryMinutes: 15,
    refreshTokenExpiryDays: 7,
    maxActiveSessions: 10,
    sessionTimeoutMinutes: 0,
  }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const auditLogsTable = pgTable("audit_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => usersTable.id, { onDelete: "set null" }),
  userEmail: text("user_email"),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: uuid("entity_id"),
  meta: text("meta"),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  severity: text("severity").notNull().default("info"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ExchangeSettings = typeof exchangeSettingsTable.$inferSelect;
export type AuditLog = typeof auditLogsTable.$inferSelect;

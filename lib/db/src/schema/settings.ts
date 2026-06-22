import { pgTable, text, boolean, timestamp, uuid, decimal, integer, jsonb, index } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

// ─── Exchange Settings (single-row config table) ─────────────────────────────
export const exchangeSettingsTable = pgTable("exchange_settings", {
  id: uuid("id").primaryKey().defaultRandom(),

  // Branding
  exchangeName: text("exchange_name").notNull().default("Zebvix Exchange"),
  logoUrl: text("logo_url"),
  faviconUrl: text("favicon_url"),
  theme: text("theme").notNull().default("dark"),
  supportEmail: text("support_email"),

  // Feature flags
  maintenanceMode: boolean("maintenance_mode").notNull().default(false),
  registrationEnabled: boolean("registration_enabled").notNull().default(true),
  loginEnabled: boolean("login_enabled").notNull().default(true),
  tradingEnabled: boolean("trading_enabled").notNull().default(true),
  depositEnabled: boolean("deposit_enabled").notNull().default(true),
  withdrawalEnabled: boolean("withdrawal_enabled").notNull().default(true),
  kycEnabled: boolean("kyc_enabled").notNull().default(true),
  referralEnabled: boolean("referral_enabled").notNull().default(true),
  earnEnabled: boolean("earn_enabled").notNull().default(false),
  aiTradingEnabled: boolean("ai_trading_enabled").notNull().default(false),
  futuresEnabled: boolean("futures_enabled").notNull().default(false),
  marginEnabled: boolean("margin_enabled").notNull().default(false),
  copyTradingEnabled: boolean("copy_trading_enabled").notNull().default(false),

  // Legacy fee columns (kept for backward compat — feeConfig supersedes)
  defaultMakerFee: decimal("default_maker_fee", { precision: 10, scale: 6 }).notNull().default("0.001"),
  defaultTakerFee: decimal("default_taker_fee", { precision: 10, scale: 6 }).notNull().default("0.001"),
  referralRewardPercent: decimal("referral_reward_percent", { precision: 10, scale: 4 }).notNull().default("10"),

  // SMTP config
  smtpConfig: jsonb("smtp_config").$type<{
    host: string; port: number; secure: boolean;
    user: string; password: string; fromName: string; fromEmail: string;
  } | null>().default(null),

  // SMS config
  smsConfig: jsonb("sms_config").$type<{
    provider: string; apiUrl: string | null; apiKey: string | null;
    senderId: string | null; otpLength: number; maxRetries: number; enabled: boolean;
  }>().default({
    provider: "custom", apiUrl: null, apiKey: null, senderId: null,
    otpLength: 6, maxRetries: 3, enabled: false,
  }),

  // Matching engine config
  matchingConfig: jsonb("matching_config").$type<{
    enabled: boolean; heartbeatIntervalMs: number; snapshotIntervalMs: number;
    orderBookDepth: number; maxOpenOrdersPerUser: number; maxOrdersPerSecond: number;
    maxTradesPerSecond: number; circuitBreakerPercent: number; priceProtectionPercent: number;
    slippageProtectionEnabled: boolean; selfTradePreventionEnabled: boolean;
    fatFingerProtectionEnabled: boolean; marketProtectionEnabled: boolean;
  }>().default({
    enabled: true, heartbeatIntervalMs: 30000, snapshotIntervalMs: 300000,
    orderBookDepth: 100, maxOpenOrdersPerUser: 200, maxOrdersPerSecond: 100,
    maxTradesPerSecond: 1000, circuitBreakerPercent: 25, priceProtectionPercent: 10,
    slippageProtectionEnabled: true, selfTradePreventionEnabled: true,
    fatFingerProtectionEnabled: true, marketProtectionEnabled: true,
  }),

  // Fee config
  feeConfig: jsonb("fee_config").$type<{
    defaultMakerFee: string; defaultTakerFee: string; referralDiscount: string;
    depositFee: string; withdrawalFeePercent: string; internalTransferFee: string;
    zeroFeeEnabled: boolean; zeroFeeUntil: string | null;
    vipTiers: Array<{ tierId: number; name: string; makerFee: string; takerFee: string; minVolume: string }>;
  }>().default({
    defaultMakerFee: "0.001", defaultTakerFee: "0.001", referralDiscount: "0.1",
    depositFee: "0", withdrawalFeePercent: "0", internalTransferFee: "0",
    zeroFeeEnabled: false, zeroFeeUntil: null,
    vipTiers: [
      { tierId: 0, name: "Standard", makerFee: "0.001", takerFee: "0.001", minVolume: "0" },
      { tierId: 1, name: "VIP 1", makerFee: "0.0009", takerFee: "0.0009", minVolume: "50000" },
      { tierId: 2, name: "VIP 2", makerFee: "0.0008", takerFee: "0.0008", minVolume: "100000" },
      { tierId: 3, name: "VIP 3", makerFee: "0.0007", takerFee: "0.0007", minVolume: "500000" },
    ],
  }),

  // Wallet config
  walletConfig: jsonb("wallet_config").$type<{
    depositEnabled: boolean; withdrawalEnabled: boolean; minDepositConfirmations: number;
    treasuryAddress: string | null; hotWalletPercent: number;
    kycRequiredForWithdrawal: boolean; kycRequiredForDeposit: boolean;
  }>().default({
    depositEnabled: true, withdrawalEnabled: true, minDepositConfirmations: 1,
    treasuryAddress: null, hotWalletPercent: 20,
    kycRequiredForWithdrawal: true, kycRequiredForDeposit: false,
  }),

  // Risk config
  riskConfig: jsonb("risk_config").$type<{
    maxDailyOrdersPerUser: number; maxOrderValueUsdt: string;
    maxWithdrawalDailyUsdt: string; riskScoreThreshold: number;
    autoFreezeEnabled: boolean; autoBanEnabled: boolean;
    suspiciousActivityRules: {
      maxLoginAttempts: number; maxFailedOrdersPerHour: number; flagNewDeviceLogin: boolean;
    };
  }>().default({
    maxDailyOrdersPerUser: 1000, maxOrderValueUsdt: "100000",
    maxWithdrawalDailyUsdt: "50000", riskScoreThreshold: 80,
    autoFreezeEnabled: false, autoBanEnabled: false,
    suspiciousActivityRules: {
      maxLoginAttempts: 10, maxFailedOrdersPerHour: 50, flagNewDeviceLogin: true,
    },
  }),

  // Password policy
  passwordPolicy: jsonb("password_policy").$type<{
    minLength: number; maxLength: number; requireUppercase: boolean;
    requireLowercase: boolean; requireNumber: boolean; requireSpecialChar: boolean;
    passwordExpiryDays: number; preventPasswordReuse: number; preventCommonPasswords: boolean;
  }>().default({
    minLength: 8, maxLength: 128, requireUppercase: true, requireLowercase: true,
    requireNumber: true, requireSpecialChar: false, passwordExpiryDays: 0,
    preventPasswordReuse: 5, preventCommonPasswords: true,
  }),

  // OTP config
  otpConfig: jsonb("otp_config").$type<{
    emailOtpLength: number; emailOtpExpiryMinutes: number; emailOtpMaxAttempts: number;
    emailOtpResendSeconds: number; smsOtpLength: number; smsOtpExpiryMinutes: number;
    smsOtpMaxAttempts: number; smsProviderUrl: string | null; smsApiKey: string | null; smsSenderId: string | null;
  }>().default({
    emailOtpLength: 6, emailOtpExpiryMinutes: 10, emailOtpMaxAttempts: 5,
    emailOtpResendSeconds: 60, smsOtpLength: 6, smsOtpExpiryMinutes: 5,
    smsOtpMaxAttempts: 5, smsProviderUrl: null, smsApiKey: null, smsSenderId: null,
  }),

  // Rate limiting
  rateLimitConfig: jsonb("rate_limit_config").$type<{
    loginMaxAttempts: number; loginWindowMinutes: number; registerMaxAttempts: number;
    forgotPasswordMaxAttempts: number; otpMaxAttempts: number; apiRateLimitPerMinute: number;
  }>().default({
    loginMaxAttempts: 20, loginWindowMinutes: 15, registerMaxAttempts: 10,
    forgotPasswordMaxAttempts: 5, otpMaxAttempts: 5, apiRateLimitPerMinute: 60,
  }),

  // Session config
  sessionConfig: jsonb("session_config").$type<{
    accessTokenExpiryMinutes: number; refreshTokenExpiryDays: number;
    maxActiveSessions: number; sessionTimeoutMinutes: number;
  }>().default({
    accessTokenExpiryMinutes: 15, refreshTokenExpiryDays: 7,
    maxActiveSessions: 10, sessionTimeoutMinutes: 0,
  }),

  // WebSocket config
  wsConfig: jsonb("ws_config").$type<{
    heartbeatIntervalMs: number; compressionEnabled: boolean; pingTimeoutMs: number;
    reconnectTimeoutMs: number; maxConnections: number; maxSubscriptionsPerClient: number;
  }>().default({
    heartbeatIntervalMs: 30000, compressionEnabled: false, pingTimeoutMs: 60000,
    reconnectTimeoutMs: 5000, maxConnections: 10000, maxSubscriptionsPerClient: 50,
  }),

  // API config
  apiConfig: jsonb("api_config").$type<{
    rateLimitPerMinute: number; ipWhitelist: string[]; allowedOrigins: string[];
    apiVersion: string; accessTokenExpiryMinutes: number; refreshTokenExpiryDays: number;
  }>().default({
    rateLimitPerMinute: 60, ipWhitelist: [], allowedOrigins: [],
    apiVersion: "1", accessTokenExpiryMinutes: 15, refreshTokenExpiryDays: 7,
  }),

  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ─── CMS Content Table ────────────────────────────────────────────────────────
export const cmsContentTable = pgTable("cms_content", {
  id: uuid("id").primaryKey().defaultRandom(),
  type: text("type").notNull(),
  key: text("key").notNull().unique(),
  title: text("title"),
  content: jsonb("content").$type<unknown>(),
  locale: text("locale").notNull().default("en"),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  createdBy: uuid("created_by").references(() => usersTable.id, { onDelete: "set null" }),
  updatedBy: uuid("updated_by").references(() => usersTable.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("cms_type_idx").on(t.type),
  index("cms_type_active_idx").on(t.type, t.isActive),
]);

// ─── Audit Logs Table ─────────────────────────────────────────────────────────
export const auditLogsTable = pgTable("audit_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => usersTable.id, { onDelete: "set null" }),
  userEmail: text("user_email"),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: uuid("entity_id"),
  before: jsonb("before"),
  after: jsonb("after"),
  meta: text("meta"),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  severity: text("severity").notNull().default("info"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("al_action_idx").on(t.action),
  index("al_entity_idx").on(t.entity),
  index("al_user_id_idx").on(t.userId),
  index("al_created_at_idx").on(t.createdAt),
]);

// ─── User Fee Config ──────────────────────────────────────────────────────────
export const userFeeOverridesTable = pgTable("user_fee_overrides", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }).unique(),
  makerFee: decimal("maker_fee", { precision: 10, scale: 6 }),
  takerFee: decimal("taker_fee", { precision: 10, scale: 6 }),
  feeTier: integer("fee_tier").notNull().default(0),
  referralDiscount: decimal("referral_discount", { precision: 5, scale: 4 }).notNull().default("0"),
  isVip: boolean("is_vip").notNull().default(false),
  zeroFeeEnabled: boolean("zero_fee_enabled").notNull().default(false),
  notes: text("notes"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("ufo_user_id_idx").on(t.userId),
]);

// ─── Trading Schedules ────────────────────────────────────────────────────────
export const tradingSchedulesTable = pgTable("trading_schedules", {
  id: uuid("id").primaryKey().defaultRandom(),
  symbol: text("symbol").notNull(),
  status: text("status").notNull().default("scheduled"), // scheduled | active | cancelled
  scheduledStatus: text("scheduled_status").notNull(), // trading | halted | maintenance
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  reason: text("reason"),
  createdBy: uuid("created_by").references(() => usersTable.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("ts_symbol_status_idx").on(t.symbol, t.status),
]);

export type ExchangeSettings = typeof exchangeSettingsTable.$inferSelect;
export type AuditLog = typeof auditLogsTable.$inferSelect;
export type CmsContent = typeof cmsContentTable.$inferSelect;
export type UserFeeOverride = typeof userFeeOverridesTable.$inferSelect;

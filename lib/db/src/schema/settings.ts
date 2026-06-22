import { pgTable, text, boolean, timestamp, uuid, decimal } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

export const exchangeSettingsTable = pgTable("exchange_settings", {
  id: uuid("id").primaryKey().defaultRandom(),
  exchangeName: text("exchange_name").notNull().default("Zebvix Exchange"),
  logoUrl: text("logo_url"),
  maintenanceMode: boolean("maintenance_mode").notNull().default(false),
  registrationEnabled: boolean("registration_enabled").notNull().default(true),
  tradingEnabled: boolean("trading_enabled").notNull().default(true),
  defaultMakerFee: decimal("default_maker_fee", { precision: 10, scale: 6 }).notNull().default("0.001"),
  defaultTakerFee: decimal("default_taker_fee", { precision: 10, scale: 6 }).notNull().default("0.001"),
  supportEmail: text("support_email"),
  referralEnabled: boolean("referral_enabled").notNull().default(true),
  referralRewardPercent: decimal("referral_reward_percent", { precision: 10, scale: 4 }).notNull().default("10"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const auditLogsTable = pgTable("audit_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => usersTable.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: uuid("entity_id"),
  meta: text("meta"),
  ipAddress: text("ip_address"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ExchangeSettings = typeof exchangeSettingsTable.$inferSelect;
export type AuditLog = typeof auditLogsTable.$inferSelect;

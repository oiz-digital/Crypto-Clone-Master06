import {
  pgTable, text, timestamp, uuid, decimal, integer, boolean, bigint, pgEnum, jsonb, index,
} from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { ordersTable, tradesTable } from "./orders";

export const orderEventTypeEnum = pgEnum("order_event_type", [
  "created", "accepted", "rejected", "partially_filled", "filled", "cancelled", "expired", "modified",
]);

export const orderEventsTable = pgTable("order_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  orderId: uuid("order_id").notNull().references(() => ordersTable.id),
  userId: uuid("user_id").notNull().references(() => usersTable.id),
  symbol: text("symbol").notNull(),
  eventType: orderEventTypeEnum("event_type").notNull(),
  sequenceId: bigint("sequence_id", { mode: "number" }).notNull(),
  data: jsonb("data"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("oe_order_id_idx").on(t.orderId),
  index("oe_symbol_seq_idx").on(t.symbol, t.sequenceId),
]);

export const tradeExecutionsTable = pgTable("trade_executions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tradeId: uuid("trade_id").notNull().references(() => tradesTable.id),
  symbol: text("symbol").notNull(),
  executionId: text("execution_id").notNull().unique(),
  tradeSequence: bigint("trade_sequence", { mode: "number" }).notNull(),
  makerOrderId: uuid("maker_order_id").references(() => ordersTable.id),
  takerOrderId: uuid("taker_order_id").references(() => ordersTable.id),
  price: decimal("price", { precision: 36, scale: 18 }).notNull(),
  quantity: decimal("quantity", { precision: 36, scale: 18 }).notNull(),
  makerFee: decimal("maker_fee", { precision: 36, scale: 18 }).notNull().default("0"),
  takerFee: decimal("taker_fee", { precision: 36, scale: 18 }).notNull().default("0"),
  feeCoin: text("fee_coin").notNull(),
  tradeStatus: text("trade_status").notNull().default("completed"),
  executedAt: timestamp("executed_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("te_symbol_seq_idx").on(t.symbol, t.tradeSequence),
  index("te_trade_id_idx").on(t.tradeId),
]);

export const marketStatisticsTable = pgTable("market_statistics", {
  id: uuid("id").primaryKey().defaultRandom(),
  symbol: text("symbol").notNull(),
  openPrice: decimal("open_price", { precision: 36, scale: 18 }).notNull().default("0"),
  highPrice: decimal("high_price", { precision: 36, scale: 18 }).notNull().default("0"),
  lowPrice: decimal("low_price", { precision: 36, scale: 18 }).notNull().default("0"),
  closePrice: decimal("close_price", { precision: 36, scale: 18 }).notNull().default("0"),
  lastPrice: decimal("last_price", { precision: 36, scale: 18 }).notNull().default("0"),
  volume: decimal("volume", { precision: 36, scale: 18 }).notNull().default("0"),
  quoteVolume: decimal("quote_volume", { precision: 36, scale: 18 }).notNull().default("0"),
  vwap: decimal("vwap", { precision: 36, scale: 18 }).notNull().default("0"),
  tradeCount: integer("trade_count").notNull().default(0),
  priceChange: decimal("price_change", { precision: 36, scale: 18 }).notNull().default("0"),
  priceChangePercent: decimal("price_change_percent", { precision: 10, scale: 4 }).notNull().default("0"),
  periodStart: timestamp("period_start", { withTimezone: true }).notNull(),
  periodEnd: timestamp("period_end", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const feeTiersTable = pgTable("fee_tiers", {
  id: uuid("id").primaryKey().defaultRandom(),
  tierId: integer("tier_id").notNull().unique(),
  tierName: text("tier_name").notNull(),
  makerFee: decimal("maker_fee", { precision: 10, scale: 6 }).notNull().default("0.001"),
  takerFee: decimal("taker_fee", { precision: 10, scale: 6 }).notNull().default("0.001"),
  minVolume30d: decimal("min_volume_30d", { precision: 36, scale: 18 }).notNull().default("0"),
  maxVolume30d: decimal("max_volume_30d", { precision: 36, scale: 18 }),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const userFeeConfigTable = pgTable("user_fee_config", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => usersTable.id).unique(),
  makerFeeOverride: decimal("maker_fee_override", { precision: 10, scale: 6 }),
  takerFeeOverride: decimal("taker_fee_override", { precision: 10, scale: 6 }),
  feeTier: integer("fee_tier"),
  referralDiscount: decimal("referral_discount", { precision: 5, scale: 4 }).notNull().default("0"),
  isVip: boolean("is_vip").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const matchingLogsTable = pgTable("matching_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  symbol: text("symbol").notNull(),
  orderId: uuid("order_id"),
  eventType: text("event_type").notNull(),
  sequenceId: bigint("sequence_id", { mode: "number" }).notNull(),
  processingTimeUs: integer("processing_time_us"),
  details: jsonb("details"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("ml_symbol_idx").on(t.symbol),
  index("ml_created_at_idx").on(t.createdAt),
]);

export const riskLogsTable = pgTable("risk_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => usersTable.id),
  orderId: uuid("order_id"),
  symbol: text("symbol"),
  checkType: text("check_type").notNull(),
  result: text("result").notNull(),
  reason: text("reason"),
  details: jsonb("details"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("rl_user_id_idx").on(t.userId),
  index("rl_created_at_idx").on(t.createdAt),
]);

export const orderBookSnapshotsTable = pgTable("order_book_snapshots", {
  id: uuid("id").primaryKey().defaultRandom(),
  symbol: text("symbol").notNull(),
  sequenceId: bigint("sequence_id", { mode: "number" }).notNull(),
  bids: jsonb("bids").notNull().$type<Array<[string, string]>>(),
  asks: jsonb("asks").notNull().$type<Array<[string, string]>>(),
  checksum: text("checksum").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("obs_symbol_idx").on(t.symbol),
]);

export const orderBookDeltasTable = pgTable("order_book_deltas", {
  id: uuid("id").primaryKey().defaultRandom(),
  symbol: text("symbol").notNull(),
  sequenceId: bigint("sequence_id", { mode: "number" }).notNull(),
  side: text("side").notNull(),
  price: decimal("price", { precision: 36, scale: 18 }).notNull(),
  quantity: decimal("quantity", { precision: 36, scale: 18 }).notNull(),
  eventType: text("event_type").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("obd_symbol_seq_idx").on(t.symbol, t.sequenceId),
]);

export type OrderEvent = typeof orderEventsTable.$inferSelect;
export type TradeExecution = typeof tradeExecutionsTable.$inferSelect;
export type MarketStatistics = typeof marketStatisticsTable.$inferSelect;
export type FeeTier = typeof feeTiersTable.$inferSelect;

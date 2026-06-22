import { pgTable, text, timestamp, uuid, decimal, boolean, bigint, pgEnum, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";

export const orderSideEnum = pgEnum("order_side", ["buy", "sell"]);
export const orderTypeEnum = pgEnum("order_type", ["limit", "market", "stop_limit", "stop_market"]);
export const orderStatusEnum = pgEnum("order_status", ["open", "partially_filled", "filled", "cancelled", "rejected", "expired"]);
export const timeInForceEnum = pgEnum("time_in_force", ["GTC", "IOC", "FOK", "GTD", "POST_ONLY"]);

export const ordersTable = pgTable("orders", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  symbol: text("symbol").notNull(),
  side: orderSideEnum("side").notNull(),
  type: orderTypeEnum("type").notNull(),
  status: orderStatusEnum("status").notNull().default("open"),
  quantity: decimal("quantity", { precision: 36, scale: 18 }).notNull(),
  price: decimal("price", { precision: 36, scale: 18 }),
  stopPrice: decimal("stop_price", { precision: 36, scale: 18 }),
  executedQty: decimal("executed_qty", { precision: 36, scale: 18 }).notNull().default("0"),
  avgPrice: decimal("avg_price", { precision: 36, scale: 18 }),
  timeInForce: timeInForceEnum("time_in_force").notNull().default("GTC"),
  fee: decimal("fee", { precision: 36, scale: 18 }).notNull().default("0"),
  feeCoin: text("fee_coin").notNull().default("USDT"),
  clientOrderId: text("client_order_id"),
  postOnly: boolean("post_only").notNull().default(false),
  reduceOnly: boolean("reduce_only").notNull().default(false),
  icebergQty: decimal("iceberg_qty", { precision: 36, scale: 18 }),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  sequenceId: bigint("sequence_id", { mode: "number" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
}, (t) => [
  index("orders_user_id_idx").on(t.userId),
  index("orders_symbol_status_idx").on(t.symbol, t.status),
  index("orders_created_at_idx").on(t.createdAt),
]);

export const tradesTable = pgTable("trades", {
  id: uuid("id").primaryKey().defaultRandom(),
  symbol: text("symbol").notNull(),
  makerOrderId: uuid("maker_order_id").references(() => ordersTable.id),
  takerOrderId: uuid("taker_order_id").references(() => ordersTable.id),
  makerUserId: uuid("maker_user_id").references(() => usersTable.id),
  takerUserId: uuid("taker_user_id").references(() => usersTable.id),
  price: decimal("price", { precision: 36, scale: 18 }).notNull(),
  quantity: decimal("quantity", { precision: 36, scale: 18 }).notNull(),
  makerFee: decimal("maker_fee", { precision: 36, scale: 18 }).notNull().default("0"),
  takerFee: decimal("taker_fee", { precision: 36, scale: 18 }).notNull().default("0"),
  feeCoin: text("fee_coin").notNull().default("USDT"),
  takerSide: text("taker_side"),
  executedAt: timestamp("executed_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("trades_symbol_idx").on(t.symbol),
  index("trades_executed_at_idx").on(t.executedAt),
]);

export const insertOrderSchema = createInsertSchema(ordersTable).omit({
  id: true, executedQty: true, fee: true, sequenceId: true,
  createdAt: true, updatedAt: true, deletedAt: true,
});

export type Order = typeof ordersTable.$inferSelect;
export type InsertOrder = z.infer<typeof insertOrderSchema>;
export type Trade = typeof tradesTable.$inferSelect;

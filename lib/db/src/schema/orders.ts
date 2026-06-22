import { pgTable, text, timestamp, uuid, decimal, pgEnum } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";

export const orderSideEnum = pgEnum("order_side", ["buy", "sell"]);
export const orderTypeEnum = pgEnum("order_type", ["limit", "market", "stop_limit"]);
export const orderStatusEnum = pgEnum("order_status", ["open", "partially_filled", "filled", "cancelled", "rejected"]);
export const timeInForceEnum = pgEnum("time_in_force", ["GTC", "IOC", "FOK"]);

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
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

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
  executedAt: timestamp("executed_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertOrderSchema = createInsertSchema(ordersTable).omit({
  id: true,
  executedQty: true,
  fee: true,
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
});

export type Order = typeof ordersTable.$inferSelect;
export type InsertOrder = z.infer<typeof insertOrderSchema>;
export type Trade = typeof tradesTable.$inferSelect;

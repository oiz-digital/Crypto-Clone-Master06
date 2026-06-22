import { pgTable, text, boolean, timestamp, uuid, decimal, integer, uniqueIndex, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const coinsTable = pgTable("coins", {
  id: uuid("id").primaryKey().defaultRandom(),
  symbol: text("symbol").notNull().unique(),
  name: text("name").notNull(),
  logoUrl: text("logo_url"),
  isActive: boolean("is_active").notNull().default(true),
  isBase: boolean("is_base").notNull().default(true),
  isQuote: boolean("is_quote").notNull().default(false),
  minWithdrawal: decimal("min_withdrawal", { precision: 36, scale: 18 }).notNull().default("0.001"),
  withdrawalFee: decimal("withdrawal_fee", { precision: 36, scale: 18 }).notNull().default("0"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const tradingPairsTable = pgTable("trading_pairs", {
  id: uuid("id").primaryKey().defaultRandom(),
  symbol: text("symbol").notNull().unique(),
  baseCoin: text("base_coin").notNull(),
  quoteCoin: text("quote_coin").notNull(),
  minOrderSize: decimal("min_order_size", { precision: 36, scale: 18 }).notNull().default("0.001"),
  maxOrderSize: decimal("max_order_size", { precision: 36, scale: 18 }).notNull().default("1000000"),
  tickSize: decimal("tick_size", { precision: 36, scale: 18 }).notNull().default("0.01"),
  stepSize: decimal("step_size", { precision: 36, scale: 18 }).notNull().default("0.001"),
  takerFee: decimal("taker_fee", { precision: 10, scale: 6 }).notNull().default("0.001"),
  makerFee: decimal("maker_fee", { precision: 10, scale: 6 }).notNull().default("0.001"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const tickersTable = pgTable("tickers", {
  id: uuid("id").primaryKey().defaultRandom(),
  symbol: text("symbol").notNull().unique(),
  lastPrice: decimal("last_price", { precision: 36, scale: 18 }).notNull().default("0"),
  priceChange: decimal("price_change", { precision: 36, scale: 18 }).notNull().default("0"),
  priceChangePercent: decimal("price_change_percent", { precision: 10, scale: 4 }).notNull().default("0"),
  highPrice: decimal("high_price", { precision: 36, scale: 18 }).notNull().default("0"),
  lowPrice: decimal("low_price", { precision: 36, scale: 18 }).notNull().default("0"),
  volume: decimal("volume", { precision: 36, scale: 18 }).notNull().default("0"),
  quoteVolume: decimal("quote_volume", { precision: 36, scale: 18 }).notNull().default("0"),
  bidPrice: decimal("bid_price", { precision: 36, scale: 18 }).notNull().default("0"),
  askPrice: decimal("ask_price", { precision: 36, scale: 18 }).notNull().default("0"),
  openPrice: decimal("open_price", { precision: 36, scale: 18 }).notNull().default("0"),
  closePrice: decimal("close_price", { precision: 36, scale: 18 }).notNull().default("0"),
  lastUpdateId: integer("last_update_id").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const publicTradesTable = pgTable("public_trades", {
  id: uuid("id").primaryKey().defaultRandom(),
  symbol: text("symbol").notNull(),
  price: decimal("price", { precision: 36, scale: 18 }).notNull(),
  quantity: decimal("quantity", { precision: 36, scale: 18 }).notNull(),
  side: text("side").notNull(),
  executedAt: timestamp("executed_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("pt_symbol_executed_at_idx").on(t.symbol, t.executedAt),
]);

export const candlesTable = pgTable("candles", {
  id: uuid("id").primaryKey().defaultRandom(),
  symbol: text("symbol").notNull(),
  interval: text("interval").notNull(),
  openTime: timestamp("open_time", { withTimezone: true }).notNull(),
  open: decimal("open", { precision: 36, scale: 18 }).notNull(),
  high: decimal("high", { precision: 36, scale: 18 }).notNull(),
  low: decimal("low", { precision: 36, scale: 18 }).notNull(),
  close: decimal("close", { precision: 36, scale: 18 }).notNull(),
  volume: decimal("volume", { precision: 36, scale: 18 }).notNull().default("0"),
  closeTime: timestamp("close_time", { withTimezone: true }).notNull(),
}, (t) => [
  uniqueIndex("candles_symbol_interval_open_time_idx").on(t.symbol, t.interval, t.openTime),
  index("candles_symbol_interval_idx").on(t.symbol, t.interval),
]);

export const insertCoinSchema = createInsertSchema(coinsTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertTradingPairSchema = createInsertSchema(tradingPairsTable).omit({ id: true, createdAt: true, updatedAt: true });

export type Coin = typeof coinsTable.$inferSelect;
export type InsertCoin = z.infer<typeof insertCoinSchema>;
export type TradingPair = typeof tradingPairsTable.$inferSelect;
export type Ticker = typeof tickersTable.$inferSelect;
export type PublicTrade = typeof publicTradesTable.$inferSelect;
export type Candle = typeof candlesTable.$inferSelect;

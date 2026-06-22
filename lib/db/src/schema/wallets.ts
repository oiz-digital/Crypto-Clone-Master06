import { pgTable, text, timestamp, uuid, decimal, pgEnum, uniqueIndex, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";

export const walletTypeEnum = pgEnum("wallet_type", ["spot", "funding"]);
export const txTypeEnum = pgEnum("tx_type", ["deposit", "withdrawal", "transfer", "fee", "trade"]);
export const txStatusEnum = pgEnum("tx_status", ["pending", "completed", "failed", "cancelled"]);

export const walletsTable = pgTable("wallets", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  coin: text("coin").notNull(),
  walletType: walletTypeEnum("wallet_type").notNull().default("spot"),
  available: decimal("available", { precision: 36, scale: 18 }).notNull().default("0"),
  locked: decimal("locked", { precision: 36, scale: 18 }).notNull().default("0"),
  frozen: decimal("frozen", { precision: 36, scale: 18 }).notNull().default("0"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("wallets_user_coin_type_idx").on(t.userId, t.coin, t.walletType),
  index("wallets_user_id_idx").on(t.userId),
]);

export const ledgerTable = pgTable("ledger", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  walletId: uuid("wallet_id").references(() => walletsTable.id),
  coin: text("coin").notNull(),
  walletType: walletTypeEnum("wallet_type").notNull().default("spot"),
  type: txTypeEnum("type").notNull(),
  amount: decimal("amount", { precision: 36, scale: 18 }).notNull(),
  balanceBefore: decimal("balance_before", { precision: 36, scale: 18 }).notNull(),
  balanceAfter: decimal("balance_after", { precision: 36, scale: 18 }).notNull(),
  referenceId: uuid("reference_id"),
  referenceType: text("reference_type"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("ledger_user_id_idx").on(t.userId),
  index("ledger_created_at_idx").on(t.createdAt),
]);

export const walletTransactionsTable = pgTable("wallet_transactions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  coin: text("coin").notNull(),
  type: txTypeEnum("type").notNull(),
  amount: decimal("amount", { precision: 36, scale: 18 }).notNull(),
  fee: decimal("fee", { precision: 36, scale: 18 }).notNull().default("0"),
  status: txStatusEnum("status").notNull().default("pending"),
  txHash: text("tx_hash"),
  address: text("address"),
  walletType: walletTypeEnum("wallet_type").notNull().default("spot"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Wallet = typeof walletsTable.$inferSelect;
export type LedgerEntry = typeof ledgerTable.$inferSelect;
export type WalletTransaction = typeof walletTransactionsTable.$inferSelect;
export const insertWalletSchema = createInsertSchema(walletsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertWallet = z.infer<typeof insertWalletSchema>;
